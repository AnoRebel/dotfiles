import { test, expect } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { loadLocal, agentDir } from '../../tests/preload.ts';
const module: any = await loadLocal.import(path.join(import.meta.dir, 'index.ts')).catch(() => ({}));
const { createSidebarPanelRegistry }: any = await loadLocal.import(path.join(agentDir, 'extensions/atelier/src/sidebar-panels.ts'));
function fixture() {
  expect(module.default).toBeFunction();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'worker-menu-'));
  const bus = new EventEmitter(); const handlers = new Map<string, Function[]>(); const commands = new Map<string, any>();
  const entries: any[] = [], notices: string[] = [], calls: any[] = [], inputs: string[] = [], answers: (string | ((options: string[]) => string))[] = [];
  const events = { on: (name: string, fn: any) => { bus.on(name, fn); return () => bus.off(name, fn); }, emit: (name: string, data: any) => { bus.emit(name, data); } };
  const pi: any = { events, on: (name: string, fn: Function) => handlers.set(name, [...(handlers.get(name) ?? []), fn]),
    registerCommand: (name: string, value: any) => commands.set(name, value),
    registerTool: () => { throw new Error('No new model tools'); }, registerShortcut: () => { throw new Error('No new shortcuts'); },
    appendEntry: (customType: string, data: any) => entries.push({ type: 'custom', customType, data }),
  };
  let draft = 'unsubmitted human draft';
  const ctx: any = { mode: 'tui', hasUI: true, cwd: '/tmp', sessionManager: {
    getSessionId: () => 'host-parent', getSessionFile: () => '/tmp/host-parent.jsonl', getBranch: () => entries,
  }, ui: {
    select: async (_title: string, options: string[]) => { const next = answers.shift(); return typeof next === 'function' ? next(options) : next; },
    input: async () => inputs.shift(), notify: (message: string) => notices.push(message),
    getEditorText: () => draft, setEditorText: (value: string) => { draft = value; },
  } };
  events.on('subagents:rpc:v1:request', (request: any) => {
    let data: any;
    if (request.method === 'ping') data = { session: { sessionId: 'host-parent', sessionFile: '/tmp/host-parent.jsonl' }, methods: ['status', 'steer', 'resume'], capabilities: { status: true, steer: true, resume: true, nonRecoveringSteer: true } };
    else if (request.method === 'status') data = { details: { runId: request.params.id, results: [] }, asyncSnapshot: { kind: 'pi-subagents.async-status-snapshot', version: 1, runs: [] } };
    else { calls.push(request); data = { details: request.method === 'steer' ? { steering: { requestId: 'guidance-1', sourceRunId: request.params.id, state: 'scheduled', deliveryStatus: 'queued', targets: [{ index: 0, state: 'scheduled' }] } } : { asyncId: 'run-b', asyncDir: path.join(dir, 'run-b') } }; }
    events.emit('subagents:rpc:v1:reply:' + request.requestId, { version: 1, requestId: request.requestId, success: true, data });
  });
  module.default(pi);
  const emit = async (name: string) => { for (const fn of handlers.get(name) ?? []) await fn({}, ctx); };
  const startRun = (runId = 'run-a', sessionId = '/tmp/host-parent.jsonl') => {
    const asyncDir = path.join(dir, runId); fs.mkdirSync(asyncDir, { recursive: true });
    fs.writeFileSync(path.join(asyncDir, 'status.json'), JSON.stringify({ runId, sessionId, mode: 'single', state: 'running', steps: [{ agent: 'worker', status: 'running' }], ...(runId === 'run-b' ? { revivedFrom: 'run-a' } : {}) }));
    entries.push({ type: 'message', message: { role: 'toolResult', toolName: 'subagent', details: { asyncId: runId, asyncDir, mode: 'single', results: [{ agent: 'worker' }] } } });
    events.emit('subagent:async-started', { id: runId, sessionId, mode: 'single', agent: 'worker', asyncDir });
    return asyncDir;
  };
  const menu = () => commands.get('workers').handler('', ctx);
  const bind = async () => { answers.push('Name existing owned worker', 'run-a'); inputs.push('Ada'); await menu(); };
  return { dir, pi, ctx, events, entries, notices, calls, answers, inputs, commands, emit, startRun, menu, bind,
    get draft() { return draft; }, close: async () => { await emit('session_shutdown'); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test('one human command and bounded panel discover in either load order, with no launcher', async () => {
  const f = fixture(); const registry = createSidebarPanelRegistry({ events: f.events });
  try {
    expect([...f.commands.keys()]).toEqual(['workers']); await f.emit('session_start');
    f.startRun('foreign', 'foreign-parent'); f.startRun(); await f.bind();
    expect(registry.get('workers:owned').rows.map((row: any) => row.text).join('\n')).toContain('Ada');
    expect(registry.get('workers:owned').rows.length).toBeLessThanOrEqual(24);
    const later = createSidebarPanelRegistry({ events: f.events });
    expect(later.get('workers:owned').title).toBe('Workers'); later.dispose();
    expect(f.calls).toEqual([]); expect(f.draft).toBe('unsubmitted human draft');
    await f.emit('session_shutdown'); expect(registry.get('workers:owned')).toBeUndefined();
    f.startRun('run-late'); expect(registry.get('workers:owned')).toBeUndefined();
  } finally { registry.dispose(); await f.close(); }
});

test('human wait is session-qualified, distinct from owner wait and does not steal the draft', async () => {
  const f = fixture(); const registry = createSidebarPanelRegistry({ events: f.events });
  const rows = () => registry.get('workers:owned').rows.map((row: any) => row.text).join('\n');
  try {
    await f.emit('session_start'); f.startRun(); await f.bind();
    f.events.emit('local-permissions:human-wait:v1', { version: 1, sessionId: 'foreign', waitId: 'wrong', kind: 'permission', active: true });
    expect(rows()).not.toContain('Waiting for human');
    f.events.emit('local-permissions:human-wait:v1', { version: 1, sessionId: 'host-parent', waitId: 'ask-1', kind: 'question', active: true });
    expect(rows()).toContain('Waiting for human'); expect(rows()).not.toContain('Waiting for owner');
    f.events.emit('local-permissions:human-wait:v1', { version: 1, sessionId: 'host-parent', waitId: 'ask-1', kind: 'question', active: false });
    expect(rows()).not.toContain('Waiting for human');
    f.answers.push('Native Fleet'); await f.menu();
    expect(f.draft).toBe('unsubmitted human draft'); expect(f.notices.join('\n')).toContain('/subagents-fleet');
  } finally { registry.dispose(); await f.close(); }
});

test('named continuation uses exact native identity and a unique file-only output', async () => {
  const f = fixture();
  try {
    await f.emit('session_start'); f.startRun(); f.startRun('run-b'); await f.bind();
    f.answers.push('Ada', 'Continue'); f.inputs.push('Continue the same task'); await f.menu();
    expect(f.calls).toHaveLength(1); expect(f.calls[0].method).toBe('resume');
    expect(f.calls[0].params).toMatchObject({ id: 'run-a', message: 'Continue the same task', outputMode: 'file-only' });
    expect(Object.keys(f.calls[0].params).sort()).toEqual(['id', 'message', 'output', 'outputMode']);
    expect(f.calls[0].params.output).toStartWith(path.join(f.dir, 'run-a') + '/');
    const latest = f.entries.filter(entry => entry.customType === 'local-workers:state:v1').at(-1);
    expect(latest.data.workers[0].runId).toBe('run-b');
    f.answers.push('Ada', 'Send guidance'); f.inputs.push('Only inspect'); await f.menu();
    expect(f.calls[1].params.id).toBe('run-b');
  } finally { await f.close(); }
});

test('a delayed lineage proof can be reconciled without a second continuation', async () => {
  const f = fixture();
  try {
    await f.emit('session_start'); f.startRun(); const next = f.startRun('run-b'); await f.bind();
    const file = path.join(next, 'status.json'); const status = JSON.parse(fs.readFileSync(file, 'utf8'));
    delete status.revivedFrom; fs.writeFileSync(file, JSON.stringify(status));
    f.answers.push('Ada', 'Continue'); f.inputs.push('Continue'); await f.menu();
    let latest = f.entries.filter(entry => entry.customType === 'local-workers:state:v1').at(-1);
    expect(latest.data.workers[0].operation.state).toBe('uncertain');
    status.revivedFrom = 'run-a'; fs.writeFileSync(file, JSON.stringify(status));
    f.answers.push('Ada', 'Reconcile continuation'); await f.menu();
    latest = f.entries.filter(entry => entry.customType === 'local-workers:state:v1').at(-1);
    expect(latest.data.workers[0].runId).toBe('run-b'); expect(latest.data.workers[0].operation).toBeUndefined();
    expect(f.calls).toHaveLength(1);
  } finally { await f.close(); }
});

test('native completion evidence opens a bounded read-only viewer without sending its contents', async () => {
  const f = fixture();
  try {
    await f.emit('session_start'); const directory = f.startRun(); await f.bind();
    const file = path.join(directory, 'output.md'); fs.writeFileSync(file, 'FULL_NATIVE_REPORT\n' + 'details\n'.repeat(50));
    f.entries.push({ type: 'custom_message', customType: 'subagent-notify', details: { runs: [{ runId: 'run-a', asyncDir: directory, childOutputs: [{ outputArtifactPath: file }] }] } });
    let shown = false;
    f.ctx.ui.custom = async (factory: any, options: any) => {
      expect(options.overlay).toBe(true); let done = false;
      const view = factory({ terminal: { rows: 24, columns: 80 }, requestRender() {} }, { fg: (_role: string, text: string) => text }, {}, () => { done = true; });
      expect(view.render(80).join('\n')).toContain('FULL_NATIVE_REPORT');
      for (const width of [1, 20, 80]) expect(view.render(width).length).toBeLessThanOrEqual(20);
      view.handleInput('\u001b'); expect(done).toBe(true); shown = true;
    };
    f.answers.push('Ada', 'Evidence / handoff', 'Ada/report#1'); await f.menu();
    expect(shown).toBe(true); expect(f.calls).toEqual([]); expect(f.draft).toBe('unsubmitted human draft');
    fs.writeFileSync(file, 'x'.repeat(70 * 1024)); let preview = '';
    f.ctx.ui.custom = async (factory: any) => {
      const view = factory({ terminal: { rows: 24, columns: 80 }, requestRender() {} }, { fg: (_role: string, text: string) => text }, {}, () => {});
      view.render(80); view.handleInput('\u001b[F');
      preview = view.render(80).join('\n'); view.handleInput('\u001b');
    };
    f.answers.push('Ada', 'Evidence / handoff', 'Ada/report#1'); await f.menu();
    expect(preview).toContain('Preview capped');
  } finally { await f.close(); }
});

test('an active approval excludes the workers menu; cancelled stale input cannot mutate', async () => {
  const f = fixture(); let block = true;
  const stop = f.events.on('local-permissions:prompt-state', (query: any) => { query.active = block; });
  try {
    await f.emit('session_start'); f.answers.push('Native Fleet'); await f.menu();
    expect(f.answers).toHaveLength(1); expect(f.notices.join('\n')).toContain('approval'); f.answers.length = 0;
    block = false; f.startRun(); await f.bind();
    let resolveInput!: (value: string) => void, opened!: () => void;
    const visible = new Promise<void>(resolve => { opened = resolve; });
    f.ctx.ui.input = () => new Promise(resolve => { resolveInput = resolve; opened(); });
    f.answers.push('Ada', 'Continue'); const pending = f.menu(); await visible;
    await f.emit('session_shutdown'); resolveInput('late instruction'); await pending;
    expect(f.calls).toEqual([]);
  } finally { stop(); await f.close(); }
});
