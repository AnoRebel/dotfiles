import { test, expect } from 'bun:test';
import { agentDir, loadLocal, sdk, tui } from './preload.ts';
async function fixture() {
  const { default: helpers }: any = await loadLocal.import(`${agentDir}/extensions/pringled/helpers.ts`);
  const handlers = new Map<string, Function[]>(), commands = new Map<string, any>(), widgets = new Map<string, any>();
  const requests: any[] = [], notices: string[] = []; let draft = '', leaf = 'a', approval = false;
  const events = sdk.createEventBus(); events.on('local-permissions:prompt-state', (q: any) => { q.active = approval; });
  const pi: any = { events, on: (n: string, f: Function) => handlers.set(n, [...handlers.get(n) ?? [], f]),
    registerCommand: (n: string, v: any) => commands.set(n, v), getThinkingLevel: () => 'off',
    registerShortcut() { throw Error('No new shortcuts'); }, registerTool() { throw Error('No new tools'); } };
  const reply: any = { role: 'assistant', content: [{ type: 'text', text: 'Done.' }], stopReason: 'stop', timestamp: 1 };
  const ctx: any = { mode: 'tui', hasUI: true, isIdle: () => true, hasPendingMessages: () => false,
    model: { id: 'fake', reasoning: false },
    sessionManager: { getSessionId: () => 's', getLeafId: () => leaf,
      getBranch: () => [1,2,3].map(() => ({ type: 'message', message: { role: 'user' } })),
      buildSessionProjection: () => ({ messages: [reply] }) },
    modelRegistry: { streamSimple: (_m: any, _c: any, opts: any) => {
      let resolve!: (v: any) => void; const result = new Promise(r => { resolve = r; }); requests.push({ opts, resolve }); return { result: () => result };
    } },
    ui: { setWidget: (k: string, f: any) => widgets.set(k, f), getEditorText: () => draft, setEditorText: (v: string) => { draft = v; },
      notify: (s: string) => notices.push(s), setEditorComponent() { throw Error('Must keep Atelier editor'); },
      setWorkingMessage() { throw Error('Must keep Atelier activity'); } } };
  helpers(pi);
  const emit = async (n: string, e: any = {}) => { for (const f of handlers.get(n) ?? []) await f(e, ctx); };
  await emit('session_start');
  const command = (n: string, args = '') => commands.get(n).handler(args, ctx);
  const settle = async () => { await emit('before_agent_start', { messageType: 'user' }); await emit('agent_start'); await emit('agent_end', { messages: [...Array(3).fill({ role: 'toolResult' }), reply] }); await emit('agent_settled'); };
  const answer = async (text: string, index = requests.length - 1) => { requests[index].resolve({ stopReason: 'stop', content: [{ type: 'text', text }] }); for (let i=0;i<8;i++) await Promise.resolve(); };
  return { emit, command, settle, requests, widgets, answer, notices, events,
    draft: (v?: string) => v === undefined ? draft : (draft = v), leaf: (v: string) => { leaf = v; }, approval: (v: boolean) => { approval = v; } };
}

test('Pringled helpers make zero model requests by default, and opt-in resets on reload', async () => {
  const f = await fixture();
  try {
    await f.settle(); expect(f.requests).toHaveLength(0);
    await f.command('helpers', 'next on'); await f.settle(); expect(f.requests).toHaveLength(1); await f.answer('Run the tests');
    await f.emit('session_start'); await f.settle(); expect(f.requests).toHaveLength(1);
  } finally { await f.emit('session_shutdown'); }
});

test('Pringled helpers accept suggestions only explicitly into empty drafts, never during approval', async () => {
  const f = await fixture();
  try {
    const pending = f.command('next'); expect(f.requests).toHaveLength(1); await f.answer('Review the changes'); await pending;
    f.draft('my draft'); await f.command('next', 'accept'); expect(f.draft()).toBe('my draft');
    f.draft(''); f.approval(true); await f.command('next', 'accept'); expect(f.draft()).toBe('');
    f.approval(false); await f.command('next', 'accept'); expect(f.draft()).toBe('Review the changes');
    expect(f.widgets.get('pringled-next')).toBeUndefined();
  } finally { await f.emit('session_shutdown'); }
});

test('Pringled helpers abort requests and reject late publication after input, tree changes and shutdown', async () => {
  for (const event of ['input', 'session_tree', 'session_shutdown']) {
    const f = await fixture(); const pending = f.command('recap');
    await f.emit(event); expect(f.requests[0].opts.signal.aborted).toBe(true);
    await f.answer('stale recap'); await pending; expect(f.widgets.get('pringled-recap')).toBeUndefined();
    await f.emit('session_shutdown');
  }
});

test('Pringled helpers reject late results when leaf identity changed without an event', async () => {
  const f = await fixture(); const pending = f.command('heads-up'); f.leaf('b'); await f.answer('stale warning'); await pending;
  expect(f.widgets.get('pringled-heads-up')).toBeUndefined(); await f.emit('session_shutdown');
});

test('Pringled helpers bound widgets on narrow screens and do not render NONE notes', async () => {
  const f = await fixture();
  try {
    let pending = f.command('recap'); await f.answer('A long recap '.repeat(30)); await pending;
    const factory = f.widgets.get('pringled-recap'); expect(factory).toBeFunction();
    const view = factory({}, { fg: (_c: string, s: string) => s });
    for (const width of [1, 5, 20, 80]) for (const row of view.render(width)) expect(tui.visibleWidth(row)).toBeLessThanOrEqual(width);
    pending = f.command('heads-up'); await f.answer('NONE'); await pending; expect(f.widgets.get('pringled-heads-up')).toBeUndefined();
  } finally { await f.emit('session_shutdown'); }
});

test('Pringled helpers skip default/background completion and active UI leases', async () => {
  const f = await fixture();
  try {
    await f.command('helpers', 'next on');
    await f.emit('before_agent_start', { messageType: 'custom' }); await f.emit('agent_end', { messages: [{ role: 'assistant', stopReason: 'stop' }] }); await f.emit('agent_settled');
    expect(f.requests).toHaveLength(0);
    f.events.emit('local-permissions:ui-lease', { id: 'some-dialog', active: true });
    await f.command('recap'); expect(f.requests).toHaveLength(0);
  } finally { await f.emit('session_shutdown'); }
});

test('settings hub owners helper bridge stays live across request cancellation and shares manual command flags', async () => {
  const f = await fixture();
  const query = (extra: any = {}) => { const data: any = { version: 1, sessionId: 's', ...extra }; f.events.emit('local-settings-hub:helpers:v1', data); return data.result; };
  try {
    const owner = query(); expect(owner).toBeDefined();
    const { discoverSettingsOwners }: any = await loadLocal.import(`${agentDir}/extensions/settings-hub/providers.ts`);
    expect(discoverSettingsOwners(f.events, 's').helpers).toBe(owner);
    expect(discoverSettingsOwners(f.events, 'foreign').helpers).toBeUndefined();
    expect(owner.read()).toEqual({ recap: false, 'heads-up': false, next: false });
    f.events.emit('local-permissions:ui-lease', { id: 'settings-hub', active: true });
    expect(owner.isCurrent()).toBe(true);
    owner.apply({ recap: true, 'heads-up': false, next: true });
    await f.command('helpers', 'heads-up on');
    expect(owner.read()).toEqual({ recap: true, 'heads-up': true, next: true });
    await f.command('helpers'); expect(f.notices.at(-1)).toContain('next automatic'); expect(f.requests).toHaveLength(0);
    const before = owner.read();
    for (const invalid of [{ next: true }, { recap: true, 'heads-up': false, next: 'yes' }, { ...before, unknown: true }]) {
      expect(() => owner.apply(invalid)).toThrow(); expect(owner.read()).toEqual(before);
    }
    expect(query({ version: 2 })).toBeUndefined(); expect(query({ sessionId: 'other' })).toBeUndefined();
    const malformed: any = []; malformed.version = 1; malformed.sessionId = 's';
    f.events.emit('local-settings-hub:helpers:v1', malformed); expect(malformed.result).toBeUndefined();
    const sentinel = {}; expect(query({ result: sentinel })).toBe(sentinel);
    await f.emit('session_start'); expect(owner.isCurrent()).toBe(false);
    expect(() => owner.apply(before)).toThrow(); expect(query().read()).toEqual({ recap: false, 'heads-up': false, next: false });
    await f.emit('session_shutdown'); expect(query()).toBeUndefined();
  } finally { await f.emit('session_shutdown'); }
});

test('settings hub owners helper off cancels optional work without scheduling new provider requests', async () => {
  const f = await fixture();
  try {
    const data: any = { version: 1, sessionId: 's' }; f.events.emit('local-settings-hub:helpers:v1', data);
    expect(data.result).toBeDefined();
    data.result.apply({ recap: false, 'heads-up': false, next: true });
    expect(f.requests).toHaveLength(0); await f.settle(); expect(f.requests).toHaveLength(1);
    data.result.apply({ recap: false, 'heads-up': false, next: false });
    expect(f.requests[0].opts.signal.aborted).toBe(true);
    await f.answer('late optional suggestion'); expect(f.widgets.get('pringled-next')).toBeUndefined();
    await f.command('helpers'); expect(f.notices.at(-1)).toContain('next manual'); expect(f.requests).toHaveLength(1);
  } finally { await f.emit('session_shutdown'); }
});
