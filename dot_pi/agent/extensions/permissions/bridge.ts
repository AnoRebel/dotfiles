import net from 'node:net';
import fs from 'node:fs';
import type { Request } from './policy.ts';

export interface Route { socket: string; token: string }
export interface PermissionDecision { allow: boolean; note?: string }
export function isPermissionDecision(value: any): value is PermissionDecision {
  return value && typeof value.allow === 'boolean' &&
    (value.note === undefined || (typeof value.note === 'string' && value.note.length <= 8192));
}
export interface QuestionAnswer {
  questionIndex: number; question: string; kind: 'option' | 'custom' | 'multi'; answer: string | null;
  selected?: string[]; notes?: string; preview?: string;
}
export interface QuestionReply {
  content: { type: 'text'; text: string }[];
  details: { answers: QuestionAnswer[]; cancelled: boolean; globalNote?: string; error?: string; native?: Record<string, unknown> };
}
interface WireReply { allow?: boolean; note?: string; result?: QuestionReply }
const MAX_BYTES = 256 * 1024;
const TIMEOUT = 15 * 60 * 1000;
function validRequest(value: any): value is Request {
  return value && typeof value.tool === 'string' && value.tool.length <= 256 &&
    typeof value.cwd === 'string' && value.cwd.startsWith('/') && value.cwd.length <= 4096 &&
    value.input && typeof value.input === 'object' && !Array.isArray(value.input) &&
    (value.label === undefined || (typeof value.label === 'string' && value.label.length <= 512));
}
export function isQuestionReply(value: any): value is QuestionReply {
  return value && Array.isArray(value.content) && value.content.every((c: any) => c?.type === 'text' && typeof c.text === 'string') &&
    value.details && typeof value.details.cancelled === 'boolean' && Array.isArray(value.details.answers) &&
    [value.details.globalNote, value.details.error].every(v => v === undefined || typeof v === 'string') &&
    value.details.answers.every((a: any) => a && Number.isInteger(a.questionIndex) && typeof a.question === 'string' &&
      ['option', 'custom', 'multi'].includes(a.kind) && (a.answer === null || typeof a.answer === 'string') &&
      [a.notes, a.preview].every(v => v === undefined || typeof v === 'string') &&
      (a.selected === undefined || (Array.isArray(a.selected) && a.selected.every((v: any) => typeof v === 'string'))));
}

// One private socket per interactive root. Questions use the same authenticated
// route and UI queue as permissions, never a model-mediated answer or grant.
export async function serve(route: Route, ask: (request: Request, signal: AbortSignal) => Promise<boolean | PermissionDecision>,
  question?: (request: Request, signal: AbortSignal) => Promise<QuestionReply>) {
  const sockets = new Set<net.Socket>();
  const server = net.createServer(socket => {
    if (sockets.size >= 64) { socket.destroy(); return; }
    sockets.add(socket);
    const abort = new AbortController();
    let buffer = Buffer.alloc(0), handled = false;
    socket.setTimeout(TIMEOUT, () => socket.destroy());
    socket.on('error', () => socket.destroy());
    socket.on('close', () => { abort.abort(); sockets.delete(socket); });
    const send = (reply: WireReply) => {
      if (socket.destroyed) return;
      const data = JSON.stringify(reply) + '\n';
      if (Buffer.byteLength(data) > MAX_BYTES) { socket.destroy(); return; }
      socket.end(data);
    };
    socket.on('data', data => {
      if (handled) return;
      buffer = Buffer.concat([buffer, typeof data === 'string' ? Buffer.from(data) : data]);
      if (buffer.length > MAX_BYTES) { socket.destroy(); return; }
      const end = buffer.indexOf(10);
      if (end < 0) return;
      handled = true;
      let envelope;
      try { envelope = JSON.parse(buffer.subarray(0, end).toString('utf8')); }
      catch { send({ allow: false }); return; }
      if (envelope.token !== route.token || !validRequest(envelope.request)) { send({ allow: false }); return; }
      if (envelope.kind === 'question') {
        if (!question || envelope.request.tool !== 'ask_user_question') { send({ allow: false }); return; }
        question(envelope.request, abort.signal).then(result => send(isQuestionReply(result) ? { result } : {}), () => send({}));
      } else if (envelope.kind === undefined || envelope.kind === 'permission') {
        ask(envelope.request, abort.signal).then(result => {
          const decision = typeof result === 'boolean' ? { allow: result } : result;
          send(!abort.signal.aborted && isPermissionDecision(decision) ? { allow: decision.allow, ...(decision.note ? { note: decision.note } : {}) } : { allow: false });
        }, () => send({ allow: false }));
      } else send({ allow: false });
    });
  });
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(route.socket, () => { server.off('error', reject); resolve(); }); });
  fs.chmodSync(route.socket, 0o600);
  return {
    async close() {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>(resolve => server.close(() => resolve()));
      try { fs.unlinkSync(route.socket); } catch {}
    },
  };
}

async function exchange(route: Route, request: Request, kind: 'permission' | 'question', signal?: AbortSignal): Promise<WireReply> {
  const data = JSON.stringify({ token: route.token, request, kind }) + '\n';
  if (Buffer.byteLength(data) > MAX_BYTES || signal?.aborted || !validRequest(request)) return {};
  return new Promise(resolve => {
    const socket = net.createConnection(route.socket);
    let buffer = Buffer.alloc(0), settled = false;
    const finish = (reply: WireReply) => {
      if (settled) return;
      settled = true; signal?.removeEventListener('abort', cancel); socket.destroy(); resolve(reply);
    };
    const cancel = () => finish({});
    signal?.addEventListener('abort', cancel, { once: true });
    socket.setTimeout(TIMEOUT, cancel);
    socket.on('connect', () => socket.write(data));
    socket.on('error', cancel); socket.on('end', cancel); socket.on('close', cancel);
    socket.on('data', data => {
      buffer = Buffer.concat([buffer, typeof data === 'string' ? Buffer.from(data) : data]);
      if (buffer.length > MAX_BYTES) { cancel(); return; }
      const end = buffer.indexOf(10);
      if (end < 0) return;
      try {
        const value = JSON.parse(buffer.subarray(0, end).toString('utf8'));
        finish(kind === 'permission' ? isPermissionDecision(value) ? { allow: value.allow, ...(value.note ? { note: value.note } : {}) } : {} : isQuestionReply(value?.result) ? { result: value.result } : {});
      } catch { cancel(); }
    });
  });
}
export async function forwardDecision(route: Route, request: Request, signal?: AbortSignal): Promise<PermissionDecision> {
  const reply = await exchange(route, request, 'permission', signal);
  return isPermissionDecision(reply) ? { allow: reply.allow, ...(reply.note ? { note: reply.note } : {}) } : { allow: false };
}
export async function forward(route: Route, request: Request, signal?: AbortSignal): Promise<boolean> {
  return (await forwardDecision(route, request, signal)).allow;
}
export async function forwardQuestion(route: Route, request: Request, signal?: AbortSignal): Promise<QuestionReply | undefined> {
  return (await exchange(route, request, 'question', signal)).result;
}
