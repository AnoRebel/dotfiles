import { test, expect } from 'bun:test';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { agentDir, loadLocal } from '../../tests/preload.ts';
const rpcModule = await import('./rpc.ts').catch(() => ({} as any));
const stateModule = await import('./state.ts').catch(() => ({} as any));
const identity = { sessionId: 'parent-a', sessionFile: '/tmp/parent-a.jsonl' };
const run = { runId: 'native-run-1', agent: 'worker', sessionId: identity.sessionId, asyncDir: '/tmp/native-run-1', source: 'native-event' as const };
function registry(records: unknown[] = []) {
  expect(stateModule.WorkerRegistry).toBeFunction();
  const journal: any[] = [];
  return { state: new stateModule.WorkerRegistry(identity, records, (data: any) => journal.push(data)), journal };
}
function bus() {
  const emitter = new EventEmitter();
  return { emitter, events: { on: (name: string, fn: any) => { emitter.on(name, fn); return () => emitter.off(name, fn); }, emit: (name: string, data: any) => { emitter.emit(name, data); } } };
}

test('names bind only proven exact owned runs and never silently rebind', () => {
  const { state } = registry();
  expect(() => state.bind('Ada', run.runId)).toThrow();
  state.observe({ ...run, sessionId: 'foreign' });
  expect(() => state.bind('Ada', run.runId)).toThrow();
  state.observe(run); state.bind('Ada', run.runId);
  expect(state.list()[0]).toMatchObject({ name: 'Ada', runId: 'native-run-1', sessionId: 'parent-a' });
  state.observe({ ...run, runId: 'native-run-2' });
  expect(() => state.bind('Ada', 'native-run-2')).toThrow();
  expect(() => state.bind('../Ada', run.runId)).toThrow();
  expect(() => state.bind('Other', 'native-run')).toThrow();
  const snapshot = state.list(); snapshot[0].runId = 'tampered';
  expect(state.list()[0].runId).toBe('native-run-1');
});

test('repeated continuation and replay keep the owned-run cache bounded', () => {
  const { state, journal } = registry(); state.observe(run); state.bind('Ada', run.runId);
  for (let i = 0; i < 80; i++) {
    const source = state.get('Ada').runId;
    const operation = state.begin('Ada', 'resume');
    state.settle('Ada', operation, { ...run, runId: 'generation-' + i, revivedFrom: source });
  }
  expect(state.runs().length).toBeLessThanOrEqual(64);
  const restored = registry(journal).state;
  expect(restored.runs().length).toBeLessThanOrEqual(64);
  expect(restored.get('Ada').runId).toBe('generation-79');
});

test('lost continuation receipts survive reload and block duplicate continuation', () => {
  const { state, journal } = registry(); state.observe(run); state.bind('Ada', run.runId);
  const operation = state.begin('Ada', 'resume');
  state.fail('Ada', operation, true);
  expect(() => state.begin('Ada', 'resume')).toThrow('uncertain');
  const restored = registry(journal).state;
  expect(restored.list()[0].operation.state).toBe('uncertain');
  expect(() => restored.begin('Ada', 'resume')).toThrow('uncertain');
  expect(registry(journal.map(entry => ({ ...entry, sessionId: 'foreign' }))).state.list()).toEqual([]);
});

test('only a correlated continuation with verified lineage advances a worker', () => {
  const { state } = registry(); state.observe(run); state.bind('Ada', run.runId);
  const operation = state.begin('Ada', 'resume');
  const replacement = { ...run, runId: 'native-run-2', revivedFrom: run.runId };
  expect(() => state.settle('Ada', 'wrong-request', replacement)).toThrow();
  expect(() => state.settle('Ada', operation, { ...replacement, revivedFrom: 'foreign' })).toThrow();
  expect(state.list()[0].runId).toBe(run.runId);
  state.settle('Ada', operation, replacement);
  expect(state.list()[0].runId).toBe('native-run-2');
  expect(state.list()[0].operation).toBeUndefined();
});

test('RPC uses installed native bridge, preserves resume loadout and disables steer recovery', async () => {
  expect(rpcModule.createWorkerRpc).toBeFunction();
  const { registerSubagentRpcBridge }: any = await loadLocal.import(path.join(agentDir, 'npm/node_modules/pi-subagents/src/extension/rpc.js'));
  const { events } = bus(); const calls: any[] = [];
  const ctx: any = { cwd: '/tmp', sessionManager: { getSessionId: () => identity.sessionId, getSessionFile: () => identity.sessionFile } };
  const bridge = registerSubagentRpcBridge({ events, getContext: () => ctx,
    execute: async (_id: string, params: any) => { calls.push(params); return { content: [{ type: 'text', text: 'native receipt' }], details: { mode: 'management', results: [], asyncId: 'native-run-2' } }; } });
  const controller = new AbortController();
  const client = rpcModule.createWorkerRpc(events, identity, controller.signal);
  try {
    await client.call('resume', { id: run.runId, message: 'Continue safely', output: '/tmp/report.md', model: 'wrong', tools: ['bash'], usageBudget: false });
    expect(calls[0]).toEqual({ action: 'resume', id: 'native-run-1', message: 'Continue safely', output: '/tmp/report.md', outputMode: 'file-only' });
    await client.call('steer', { id: run.runId, message: 'Only inspect', mode: 'auto', steeringRecovery: true });
    expect(calls[1]).toEqual({ action: 'steer', id: 'native-run-1', message: 'Only inspect', mode: 'auto', steeringRecovery: false });
    await expect(client.call('spawn', { agent: 'worker' })).rejects.toThrow();
    controller.abort(); await expect(client.call('resume', { id: run.runId, message: 'No' })).rejects.toThrow();
    expect(calls).toHaveLength(2);
  } finally { client.dispose(); bridge.dispose(); }
});

test('invalid native capabilities and rejected contracts never become successful receipts', async () => {
  expect(rpcModule.createWorkerRpc).toBeFunction();
  const { events } = bus(); let mutations = 0; let capable = false;
  events.on('subagents:rpc:v1:request', (req: any) => {
    if (req.method === 'ping') events.emit('subagents:rpc:v1:reply:' + req.requestId, { version: 1, requestId: req.requestId, success: true,
      data: { session: identity, methods: ['resume', 'steer'], capabilities: { resume: capable, steer: true, nonRecoveringSteer: false } } });
    else { mutations++; events.emit('subagents:rpc:v1:reply:' + req.requestId, { version: 1, requestId: req.requestId, success: false,
      error: { code: 'execution_failed', message: 'Native contract/route missing; continuation refused' } }); }
  });
  const client = rpcModule.createWorkerRpc(events, identity, new AbortController().signal);
  try {
    await expect(client.call('resume', { id: run.runId, message: 'Continue' })).rejects.toThrow('capability');
    await expect(client.call('steer', { id: run.runId, message: 'Continue' })).rejects.toThrow('safety');
    capable = true;
    await expect(client.call('resume', { id: run.runId, message: ' ' })).rejects.toThrow('nonempty');
    expect(mutations).toBe(0);
    await expect(client.call('resume', { id: run.runId, message: 'Continue' })).rejects.toThrow('contract/route missing');
    expect(mutations).toBe(1);
  } finally { client.dispose(); }
});

test('stale parent identity fails before native mutation', async () => {
  expect(rpcModule.createWorkerRpc).toBeFunction();
  const { events } = bus(); let mutations = 0;
  events.on('subagents:rpc:v1:request', (req: any) => {
    if (req.method !== 'ping') mutations++;
    events.emit('subagents:rpc:v1:reply:' + req.requestId, { version: 1, requestId: req.requestId, success: true,
      data: { session: { sessionId: 'other', sessionFile: '/tmp/other' }, methods: ['resume'], capabilities: { resume: true } } });
  });
  const client = rpcModule.createWorkerRpc(events, identity, new AbortController().signal);
  try { await expect(client.call('resume', { id: run.runId, message: 'Continue' })).rejects.toThrow('session'); expect(mutations).toBe(0); }
  finally { client.dispose(); }
});

test('lost native mutation reply is uncertain, late reply cannot authorize a retry', async () => {
  expect(rpcModule.createWorkerRpc).toBeFunction();
  const { events, emitter } = bus(); const controller = new AbortController(); let mutations = 0;
  events.on('subagents:rpc:v1:request', (req: any) => {
    if (req.method === 'ping') events.emit('subagents:rpc:v1:reply:' + req.requestId, { version: 1, requestId: req.requestId, success: true,
      data: { session: identity, methods: ['resume'], capabilities: { resume: true } } });
    else { mutations++; controller.abort(); }
  });
  const client = rpcModule.createWorkerRpc(events, identity, controller.signal);
  try {
    let error: any; try { await client.call('resume', { id: run.runId, message: 'Continue' }); } catch (caught) { error = caught; }
    expect(error?.uncertain).toBe(true);
    await expect(client.call('resume', { id: run.runId, message: 'Retry' })).rejects.toThrow();
    expect(mutations).toBe(1);
    expect(emitter.eventNames().filter(name => String(name).startsWith('subagents:rpc:v1:reply:'))).toEqual([]);
  } finally { client.dispose(); }
});
