import { test, expect, afterAll } from 'bun:test';
import { EventEmitter } from 'node:events';
const { default: activate } = await import('../queue-status.ts').catch(() => ({ default: (_pi: any) => {} }));
const mirror = '__tmustierPiQueueSteerState';
const previous = Reflect.get(globalThis, mirror);
afterAll(() => { if (previous === undefined) Reflect.deleteProperty(globalThis, mirror); else Reflect.set(globalThis, mirror, previous); });

function session(hasUI: boolean) {
  const events = new EventEmitter(), hooks = new Map<string, Function>(), statuses = new Map<string, string>();
  const pi: any = { events: { on: (name: string, fn: any) => events.on(name, fn) }, on: (name: string, fn: Function) => hooks.set(name, fn) };
  const ctx: any = { hasUI, ui: { setStatus: (key: string, text: string | undefined) => { if (text === undefined) statuses.delete(key); else statuses.set(key, text); } } };
  activate(pi);
  return { statuses, state: (value: any) => events.emit('queue-steer:state', value), start: () => hooks.get('session_start')?.({}, ctx), stop: () => hooks.get('session_shutdown')?.({}, ctx) };
}

test('Factory footer status is conditional, validates input and isolates live session events', () => {
  Reflect.deleteProperty(globalThis, mirror);
  const first = session(true), second = session(true), headless = session(false);
  first.start(); second.start(); headless.start();
  first.state({ pending: 2, paused: false, blocked: false });
  expect(first.statuses.get('queue-steer')).toBe('2');
  expect(second.statuses.has('queue-steer')).toBe(false);
  first.state({ pending: 2, paused: true, blocked: false });
  expect(first.statuses.get('queue-steer')).toBe('2 · paused');
  first.state({ pending: -1, paused: false, blocked: false });
  first.state({ pending: 'forged terminal text', paused: false, blocked: false });
  expect(first.statuses.get('queue-steer')).toBe('2 · paused');
  second.state({ pending: 1, paused: false, blocked: true });
  expect(second.statuses.get('queue-steer')).toBe('1 · control');
  first.state({ pending: 0, paused: false, blocked: false });
  expect(first.statuses.has('queue-steer')).toBe(false);
  headless.state({ pending: 8, paused: false, blocked: false });
  expect(headless.statuses.size).toBe(0);
  second.stop(); second.state({ pending: 99, paused: false, blocked: false });
  expect(second.statuses.has('queue-steer')).toBe(false);
});

test('Factory documented startup snapshot is shown before the next queue change', () => {
  Reflect.set(globalThis, mirror, { pending: 3, paused: true, blocked: false });
  const root = session(true);
  root.start();
  expect(root.statuses.get('queue-steer')).toBe('3 · paused');
  root.stop();
});
