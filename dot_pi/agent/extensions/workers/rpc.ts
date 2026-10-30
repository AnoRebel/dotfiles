import { randomUUID } from 'node:crypto';

export interface WorkerOwner { sessionId: string; sessionFile: string | null }
export interface WorkerEvents {
  on(name: string, handler: (value: unknown) => void): (() => void) | void;
  emit(name: string, value: unknown): void;
}
export class WorkerRpcError extends Error {
  constructor(message: string, readonly uncertain = false) { super(message); }
}
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const methods = new Set(['ping', 'status', 'steer', 'resume']);

/** One request, one reply; a missing mutation receipt is never a retry instruction. */
export function createWorkerRpc(events: WorkerEvents, owner: WorkerOwner, lifetime: AbortSignal) {
  const closed = new AbortController();
  const signal = AbortSignal.any([lifetime, closed.signal]);
  async function request(method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    if (signal.aborted) throw new WorkerRpcError('Worker session closed');
    const mutation = method === 'steer' || method === 'resume';
    return new Promise((resolve, reject) => {
      const requestId = randomUUID();
      let sent = false, finished = false;
      let off: (() => void) | void;
      const finish = (error?: Error, data?: unknown) => {
        if (finished) return;
        finished = true; clearTimeout(timer); signal.removeEventListener('abort', abort); off?.();
        if (error) reject(error); else resolve(data as Record<string, unknown>);
      };
      const abort = () => finish(new WorkerRpcError('Worker request cancelled', sent && mutation));
      const timer = setTimeout(() => finish(new WorkerRpcError('Native worker RPC timed out; inspect before retrying', sent && mutation)), 15_000);
      off = events.on('subagents:rpc:v1:reply:' + requestId, reply => {
        if (!record(reply) || reply.version !== 1 || reply.requestId !== requestId || (reply.method && reply.method !== method)) return;
        if (reply.success === true && record(reply.data)) finish(undefined, reply.data);
        else if (reply.success === false && record(reply.error) && typeof reply.error.message === 'string') finish(new WorkerRpcError(reply.error.message));
      });
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) { abort(); return; }
      try {
        sent = true;
        events.emit('subagents:rpc:v1:request', { version: 1, requestId, method, params, source: { extension: 'local-workers' } });
      } catch (error) { finish(new WorkerRpcError(String(error), mutation)); }
    });
  }
  return {
    async call(method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
      if (!methods.has(method)) throw new WorkerRpcError('Unsupported worker method');
      if (method === 'ping') return request('ping');
      const ping = await request('ping');
      const session = record(ping.session) ? ping.session : {};
      const capabilities = record(ping.capabilities) ? ping.capabilities : {};
      if (session.sessionId !== owner.sessionId || (session.sessionFile ?? null) !== owner.sessionFile)
        throw new WorkerRpcError('Native worker session identity changed');
      if (!Array.isArray(ping.methods) || !ping.methods.includes(method)) throw new WorkerRpcError('Native worker capability unavailable');
      if (method === 'status') return request(method, typeof params.id === 'string' ? { id: params.id } : {});
      if (!capabilities[method] || (method === 'steer' && capabilities.nonRecoveringSteer !== true))
        throw new WorkerRpcError('Native worker safety capability unavailable');
      if (typeof params.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$/.test(params.id) || typeof params.message !== 'string' || !params.message.trim())
        throw new WorkerRpcError('Exact worker id and nonempty message required');
      return request(method, { id: params.id, message: params.message.trim(),
        ...(method === 'resume' && typeof params.output === 'string' ? { output: params.output, outputMode: 'file-only' } : {}),
        ...(method === 'steer' ? { mode: ['steer', 'follow_up', 'auto'].includes(String(params.mode)) ? params.mode : 'auto' } : {}),
      });
    },
    dispose() { closed.abort(); },
  };
}
