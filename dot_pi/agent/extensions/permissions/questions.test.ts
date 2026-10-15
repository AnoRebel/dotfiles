import { test, expect } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as relay from './bridge.ts';

test('cancellation closes the exact human overlay and reaches native RPC dialogs', async () => {
  const { withAbortUI } = await import('./questions.ts').catch(() => ({ withAbortUI: undefined }));
  const controller = new AbortController();
  let completed = false, finish: ((value: any) => void) | undefined;
  const ui: any = {
    custom: (factory: any) => new Promise(resolve => {
      finish = value => { completed = true; resolve(value); };
      factory({}, {}, {}, finish);
    }),
    select: async (_title: string, _items: string[], options: any) => options?.signal,
    input: async (_title: string, _initial: string, options: any) => options?.signal,
  };
  const adapted = withAbortUI ? withAbortUI(ui, controller.signal) : ui;
  const pending = adapted.custom(() => ({ render: () => [] }));
  try {
    controller.abort();
    expect(completed).toBe(true);
    expect(await pending).toBeUndefined();
    expect(await adapted.select('Title', ['Option'])).toBe(controller.signal);
    expect(await adapted.input('Title', '')).toBe(controller.signal);
  } finally { finish?.(undefined); }
});

const request = { tool: 'ask_user_question', cwd: '/tmp', input: { questions: [{ question: 'Which port?', header: 'Port', options: [{ label: '8080', description: 'Development' }, { label: '3000', description: 'Alternative' }] }] } };
const reply = { content: [{ type: 'text', text: 'User chose 8080 with a note' }], details: { answers: [{ questionIndex: 0, question: 'Which port?', kind: 'option', answer: '8080', notes: 'x'.repeat(5000) }], cancelled: false, globalNote: 'Keep it private' } };

test('question replies preserve long notes and cannot be confused with permission grants', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'question-relay-'));
  const route = { socket: path.join(dir, 'p.sock'), token: 'question-secret' };
  let permissionCalls = 0, questionCalls = 0;
  const server = await (relay.serve as any)(route, async () => { permissionCalls++; return false; }, async () => { questionCalls++; return reply; });
  const forwardQuestion = (relay as any).forwardQuestion;
  try {
    expect(await forwardQuestion?.(route, request)).toEqual(reply);
    expect(await forwardQuestion?.({ ...route, token: 'wrong' }, request)).toBeUndefined();
    expect(await forwardQuestion?.(route, { ...request, tool: 'bash' })).toBeUndefined();
    expect(questionCalls).toBe(1);
    expect(permissionCalls).toBe(0);
    expect(await relay.forward(route, { tool: 'bash', cwd: '/tmp', input: { command: 'rm x' } })).toBe(false);
    expect(permissionCalls).toBe(1);
  } finally { await server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  expect(await forwardQuestion?.(route, request)).toBeUndefined();
});

test('question relay cancellation aborts the root request instead of inventing an answer', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'question-cancel-'));
  const route = { socket: path.join(dir, 'p.sock'), token: 'cancel-secret' };
  let entered!: () => void, aborted!: () => void;
  const started = new Promise<void>(resolve => { entered = resolve; });
  const cancelled = new Promise<void>(resolve => { aborted = resolve; });
  const server = await (relay.serve as any)(route, async () => false, async (_request: any, signal: AbortSignal) => {
    entered();
    await new Promise<void>(resolve => signal.addEventListener('abort', () => { aborted(); resolve(); }, { once: true }));
    return { content: [{ type: 'text', text: 'Cancelled' }], details: { answers: [], cancelled: true } };
  });
  try {
    const forwardQuestion = (relay as any).forwardQuestion;
    expect(typeof forwardQuestion).toBe('function');
    const controller = new AbortController();
    const pending = forwardQuestion(route, request, controller.signal);
    await started;
    controller.abort();
    expect(await pending).toBeUndefined();
    await cancelled;
  } finally { await server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
}, 5000);
