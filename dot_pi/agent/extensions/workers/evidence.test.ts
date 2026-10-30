import { test, expect } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const api = await import('./evidence.ts').catch(() => ({} as any));
const owner = { sessionId: 'parent', sessionFile: '/tmp/parent.jsonl' };
const worker = { name: 'Ada', runId: 'run-a', agent: 'worker', sessionId: 'parent', source: 'branch' };
const status = { runId: 'run-a', sessionId: owner.sessionFile, mode: 'single', state: 'running', steps: [{ agent: 'worker', status: 'running' }] };
const ask = { type: 'subagent.supervisor.request', id: 'question-a', runId: 'run-a', agent: 'worker', childIndex: 0,
  orchestratorSessionId: owner.sessionFile, reason: 'need_decision', expectsReply: true, createdAt: 100, expiresAt: 200, present: true };
const project = (s: any = status, requests: any[] = [], replies: any[] = []) => {
  expect(api.projectWorkerEvidence).toBeFunction();
  return api.projectWorkerEvidence(worker, owner, s, requests, replies, 150);
};

test('expiry refresh ignores old worker generations and clamps distant deadlines', () => {
  expect(api.workerExpiryDelay).toBeFunction();
  const empty = { state: 'running', answered: [], deliveries: [] };
  const facts = new Map([['old-run', { ...empty, deadline: 1 }], ['run-a', { ...empty, deadline: 200 }]]);
  expect(api.workerExpiryDelay([{ runId: 'new-run' }], facts, 150)).toBeUndefined();
  expect(api.workerExpiryDelay([{ runId: 'run-a' }], facts, 150)).toBe(51);
  facts.set('run-a', { ...empty, deadline: 1e15 });
  expect(api.workerExpiryDelay([{ runId: 'run-a' }], facts, 150)).toBe(2147483647);
});

test('delivery stays native and request-correlated; activity is never an answer', () => {
  const data = project({ ...status, currentTool: 'bash', lastActivityAt: 149,
    steering: { recent: [{ id: 'steer-1', targets: [{ index: 0, state: 'queued' }] }, { id: 'steer-2', targets: [{ index: 0, state: 'delivered' }] }] } });
  expect(data.deliveries).toEqual([{ requestId: 'steer-1', index: 0, state: 'queued' }, { requestId: 'steer-2', index: 0, state: 'delivered' }]);
  expect(data.answered).toEqual([]);
  expect(project({ ...status, runId: 'foreign' }).state).toBe('unknown');
  expect(project({ ...status, sessionId: 'foreign' }).deliveries).toEqual([]);
});

test('only a current owned blocking native request means Waiting for owner', () => {
  expect(project(status, [ask]).wait).toBe('owner');
  for (const change of [{ present: false }, { expiresAt: 149 }, { expectsReply: false }, { reason: 'progress_update' },
    { orchestratorSessionId: 'foreign' }, { childIndex: 1 }, { runId: 'foreign' }, { agent: 'other' }])
    expect(project(status, [{ ...ask, ...change }]).wait).not.toBe('owner');
  expect(project({ ...status, state: 'complete' }, [ask]).wait).not.toBe('owner');
  expect(project({ ...status, activityState: 'idle', lastActivityAt: 1 }).wait).not.toBe('owner');
});

test('answered requires a correlated native reply, not an unrelated receipt', () => {
  const reply = { requestId: 'question-a', runId: 'run-a', agent: 'worker', childIndex: 0 };
  expect(project(status, [ask], [reply]).answered).toEqual(['question-a']);
  expect(project(status, [ask], [reply]).wait).not.toBe('owner');
  for (const change of [{ requestId: 'wrong' }, { runId: 'foreign' }, { childIndex: 1 }, { agent: 'other' }])
    expect(project(status, [ask], [{ ...reply, ...change }]).answered).toEqual([]);
});

test('live mailbox evidence takes priority over bounded history and disappears on withdrawal', async () => {
  expect(api.readWorkerEvidence).toBeFunction();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'worker-mailbox-'));
  const mailbox = path.join(dir, 'mailbox');
  fs.mkdirSync(path.join(mailbox, 'requests'), { recursive: true });
  fs.mkdirSync(path.join(mailbox, 'replies'));
  fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify(status));
  const requestFile = path.join(mailbox, 'requests', 'question-a.json');
  const history = Array.from({ length: 32 }, (_, i) => ({ ...ask, id: 'old-' + i, present: false }));
  const options = { supervisorDirectory: () => mailbox, now: 150, requests: history };
  try {
    fs.writeFileSync(requestFile, JSON.stringify(ask));
    expect((await api.readWorkerEvidence({ ...worker, asyncDir: dir }, owner, options)).wait).toBe('owner');
    fs.unlinkSync(requestFile);
    expect((await api.readWorkerEvidence({ ...worker, asyncDir: dir }, owner, options)).wait).not.toBe('owner');
    fs.writeFileSync(requestFile, JSON.stringify(ask));
    fs.writeFileSync(path.join(mailbox, 'replies', 'question-a.json'), JSON.stringify({ type: 'subagent.supervisor.reply', requestId: 'question-a', message: 'Use localhost' }));
    const answered = await api.readWorkerEvidence({ ...worker, asyncDir: dir }, owner, options);
    expect(answered.wait).not.toBe('owner'); expect(answered.answered).toEqual(['question-a']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('owned native status reads are bounded and reject symlink/substituted ownership', async () => {
  expect(api.readWorkerEvidence).toBeFunction();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'worker-evidence-'));
  const file = path.join(dir, 'status.json');
  try {
    fs.writeFileSync(file, JSON.stringify(status));
    expect((await api.readWorkerEvidence({ ...worker, asyncDir: dir }, owner)).state).toBe('running');
    fs.writeFileSync(file, JSON.stringify({ ...status, sessionId: 'foreign' }));
    expect((await api.readWorkerEvidence({ ...worker, asyncDir: dir }, owner)).state).toBe('unknown');
    fs.unlinkSync(file); fs.writeFileSync(path.join(dir, 'other.json'), JSON.stringify(status)); fs.symlinkSync(path.join(dir, 'other.json'), file);
    expect((await api.readWorkerEvidence({ ...worker, asyncDir: dir }, owner)).state).toBe('unknown');
    fs.unlinkSync(file); fs.writeFileSync(file, 'x'.repeat(2 * 1024 * 1024 + 1));
    expect((await api.readWorkerEvidence({ ...worker, asyncDir: dir }, owner)).state).toBe('unknown');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
