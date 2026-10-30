import { test, expect } from 'bun:test';
import { agentDir, loadLocal, sdk, tui } from './preload.ts';
async function fixture() {
  const { default: hub }: any = await loadLocal.import(`${agentDir}/extensions/settings-hub/index.ts`);
  const { default: helpers }: any = await loadLocal.import(`${agentDir}/extensions/pringled/helpers.ts`);
  const { createGeneralBackend }: any = await loadLocal.import(`${agentDir}/extensions/settings-hub/providers.ts`);
  const { AtelierRuntime }: any = await loadLocal.import(`${agentDir}/extensions/atelier/src/state.ts`);
  const { resolveConfig }: any = await loadLocal.import(`${agentDir}/extensions/atelier/src/config.ts`);
  const { createAtelierSettingsOwner }: any = await loadLocal.import(`${agentDir}/extensions/atelier/src/settings-hub-owner.ts`);
  const handlers = new Map<string, Function[]>(), commands = new Map<string, any>(), events = sdk.createEventBus();
  const leases = new Set<string>(), notices: string[] = [], traffic = { model: 0, dispatch: 0, process: 0 }; let component: any, draft = '', blocked = false, session = 's', busy = false, deferred = false, release!: () => void, customCount = 0, closeThrows = false;
  const history = sdk.SessionManager.inMemory('/tmp');
  const backend = createGeneralBackend(sdk.SettingsManager.inMemory({}));
  const runtime = new AtelierRuntime({ ...resolveConfig({}), pi: { events }, ctx: { isProjectTrusted: () => false }, enabled: false, autoCompact: null, requestRender() {} });
  const writes: any[] = [];
  const owner = createAtelierSettingsOwner({ runtime, isCurrent: () => true,
    persistUserDisplayPatch: async (patch: any) => { writes.push(patch); if (deferred) await new Promise<void>(resolve => { release = resolve; }); },
    getSidebarPanelSettings: () => [], getSidebarStatus: () => ({ presentation: 'off' }) });
  events.on('local-settings-hub:atelier:v1', (query: any) => { if (query.version === 1 && query.sessionId === session && query.result === undefined) query.result = owner; });
  events.on('local-permissions:prompt-state', (query: any) => { query.active = blocked; });
  events.on('local-permissions:ui-lease', (event: any) => { if (event.active) leases.add(event.id); else leases.delete(event.id); });
  const pi: any = { events, on: (name: string, fn: Function) => handlers.set(name, [...handlers.get(name) ?? [], fn]),
    registerCommand: (name: string, spec: any) => { if (commands.has(name)) throw Error('Duplicate command'); commands.set(name, spec); },
    getCommands: () => [...commands.keys()].map(name => ({ name })), getThinkingLevel: () => 'off',
    sendUserMessage() { traffic.dispatch++; throw Error('No model dispatch'); }, sendMessage() { traffic.dispatch++; throw Error('No model dispatch'); }, exec() { traffic.process++; throw Error('No process execution'); }, registerTool() { throw Error('No new tools'); }, registerShortcut() { throw Error('No shortcuts'); } };
  const host: any = { terminal: { columns: 140, rows: 32 }, hasOverlay: () => false, requestRender() {} };
  const ctx: any = { hasUI: true, mode: 'tui', cwd: '/tmp', isProjectTrusted: () => false, isIdle: () => !busy, hasPendingMessages: () => false,
    sessionManager: { getSessionId: () => session, getLeafId: () => history.getLeafId() }, model: undefined,
    modelRegistry: { streamSimple() { traffic.model++; throw Error('No provider calls'); } },
    ui: { theme: { fg: (_c: string, text: string) => text, bold: (text: string) => text }, notify: (text: string) => notices.push(text),
      getEditorText: () => draft, setEditorText: (text: string) => { expect(leases.size).toBe(0); draft = text; }, setWidget() {},
      custom: (factory: any) => { customCount++; return new Promise(resolve => { component = factory(host, ctx.ui.theme, {}, (value: any) => { if (closeThrows) throw new Error('host close failed'); resolve(value); }); }); } } };
  helpers(pi); hub(pi, { createGeneral: () => backend });
  const emit = async (name: string, data: any = {}) => { for (const fn of handlers.get(name) ?? []) await fn(data, ctx); };
  await emit('session_start');
  const render = () => tui.stripTerminalSequences(component.render(138).join('\n'));
  const key = (value: string) => { component.handleInput(value); };
  const settle = async () => { for (let i=0;i<20;i++) await Promise.resolve(); };
  const focus = (label: string) => {
    key('\x1b[H');
    for (let i=0;i<100;i++) { if (render().split('\n').some((line: string) => line.includes(`› ${label}`) || line.includes(`[› ${label}]`))) return; key('\x1b[B'); }
    throw Error('Missing row: ' + label);
  };
  const helperFlags = () => { const query: any = { version: 1, sessionId: session }; events.emit('local-settings-hub:helpers:v1',query); return query.result.read(); };
  return { open: () => commands.get('settings-hub').handler('', ctx), key, render, focus, settle, emit, backend, runtime, writes, leases, notices, events, commands, helperFlags, traffic,
    mouse: (event: any) => component.handleMouse(event), appendMetadata: () => history.appendCustomEntry('test:metadata', { count: 1 }),
    rows: (value: number) => { host.terminal.rows = value; }, failClose: () => { closeThrows = true; },
    editor: (value?: string) => value === undefined ? draft : (draft = value), blocked: (value: boolean) => { blocked = value; }, busy: (value: boolean) => { busy = value; },
    foreignModal: () => { host.hasOverlay = () => true; }, defer: () => { deferred = true; }, release: () => release(), replace: () => { session = 'replacement'; }, customCount: () => customCount };
}

test('settings hub lifecycle refuses approvals, owned modals and reentrant opens without leaking UI leases', async () => {
  const f = await fixture();
  try {
    f.blocked(true); await f.open(); expect(f.customCount()).toBe(0); expect(f.leases.size).toBe(0);
    f.blocked(false); const pending = f.open(); await f.settle(); expect(f.leases.size).toBe(1);
    await f.open(); expect(f.customCount()).toBe(1); f.key('\x1b'); await pending; expect(f.leases.size).toBe(0);
    f.foreignModal(); await f.open(); expect(f.leases.size).toBe(0);
  } finally { await f.emit('session_shutdown'); f.runtime.dispose(); }
});

test('settings hub lifecycle stages General, previews Appearance, saves only explicitly and confirms dirty close', async () => {
  const f = await fixture(); const pending = f.open();
  try {
    await f.settle(); f.render(); f.key('\r'); expect(f.backend.read().values.quietStartup).toBe(false);
    f.focus('Save user defaults'); f.key('\r'); await f.settle(); expect(f.backend.read().values.quietStartup).toBe('header');
    f.key('\t'); f.render(); f.key('\r'); expect(f.runtime.getConfig().preset).toBe('minimal'); expect(f.runtime.getBaseConfig().preset).toBe('editorial'); expect(f.writes).toEqual([]);
    f.key('\x1b'); expect(f.render()).toContain('Keep editing'); f.key('\r'); expect(f.render()).toContain(' Settings ');
    f.key('\x1b'); f.key('\x1b[B'); f.key('\r'); await pending;
    expect(f.runtime.getConfig().preset).toBe('editorial'); expect(f.backend.read().values.quietStartup).toBe('header'); expect(f.leases.size).toBe(0);
  } finally { await f.emit('session_shutdown'); await pending; f.runtime.dispose(); }
});

test('settings hub lifecycle applies helpers only to session without a provider call', async () => {
  const f = await fixture(); const pending = f.open();
  try {
    await f.settle(); for (let i=0;i<4;i++) f.key('\t'); f.focus('Automatic next'); f.key('\r'); expect(f.helperFlags().next).toBe(false);
    f.focus('Apply to session'); f.key('\r'); await f.settle(); expect(f.helperFlags().next).toBe(true); expect(f.traffic).toEqual({ model: 0, dispatch: 0, process: 0 });
    f.key('\x1b'); await pending; expect(f.leases.size).toBe(0);
  } finally { await f.emit('session_shutdown'); await pending; f.runtime.dispose(); }
});

test('settings hub lifecycle prepares exact handoffs only after release and never overwrites a draft', async () => {
  for (const draft of ['', 'human draft']) {
    const f = await fixture(); f.editor(draft); const pending = f.open();
    try { await f.settle(); f.focus('Other core settings'); f.key('\r'); await pending; expect(f.editor()).toBe(draft || '/settings'); expect(f.leases.size).toBe(0); expect(f.traffic).toEqual({ model: 0, dispatch: 0, process: 0 }); }
    finally { await f.emit('session_shutdown'); await pending; f.runtime.dispose(); }
  }
});

test('settings hub lifecycle cancels on tree/input/shutdown and rejects late saves after replacement', async () => {
  for (const event of ['session_tree','input','session_shutdown']) {
    const f = await fixture(); const pending = f.open();
    try {
      await f.settle(); f.key('\t'); f.render(); f.key('\r'); f.defer(); f.focus('Save user defaults'); f.key('\r'); await f.settle(); expect(f.writes).toHaveLength(1);
      await f.emit(event); await pending; expect(f.leases.size).toBe(0); f.replace(); f.release(); await f.settle();
      expect(f.runtime.getBaseConfig().preset).toBe('editorial'); expect(f.editor()).toBe('');
    } finally { await f.emit('session_shutdown'); f.runtime.dispose(); }
  }
});

test('settings hub lifecycle yields to a new owned dialog and keeps its foreign lease untouched', async () => {
  const f = await fixture(); const pending = f.open();
  try {
    await f.settle(); f.events.emit('local-permissions:ui-lease', { id: 'other-dialog', active: true }); await f.settle();
    expect([...f.leases]).toEqual(['other-dialog']); expect(f.render()).toBe('');
  } finally { await f.emit('session_shutdown'); await pending; f.runtime.dispose(); }
});

test('settings hub lifecycle rechecks command availability after close and reports a retired owner', async () => {
  const f = await fixture(); const pending = f.open();
  try {
    await f.settle(); for (let i=0;i<4;i++) f.key('\t');
    f.events.on('local-permissions:ui-lease', (event: any) => { if (!event.active) f.commands.delete('helpers'); });
    f.focus('Helper settings'); f.key('\r'); await pending;
    expect(f.editor()).toBe(''); expect(f.notices.some((text: string) => text.includes('unavailable'))).toBe(true);
  } finally { await f.emit('session_shutdown'); await pending; f.runtime.dispose(); }
});

test('settings hub lifecycle dirty-close choices remain visible on a one-row viewport', async () => {
  const f = await fixture(); const pending = f.open();
  try {
    await f.settle(); f.render(); f.key('\r'); f.rows(1); f.key('\x1b'); f.key('\x1b[B');
    expect(f.render()).toContain('Discard pending');
    f.key('\x1b'); await f.emit('session_shutdown'); await pending;
  } finally { await f.emit('session_shutdown'); await pending; f.runtime.dispose(); }
});

test('settings hub lifecycle asynchronous Save stays bound to its original tab and prevents premature close', async () => {
  const f = await fixture(); const save = f.backend.save.bind(f.backend); let release!: () => void;
  f.backend.save = async (draft: any) => { await new Promise<void>(resolve => { release = resolve; }); return save(draft); };
  const pending = f.open();
  try {
    await f.settle(); f.render(); f.key('\r'); f.focus('Save user defaults'); f.key('\r'); await f.settle();
    f.key('\t'); f.render(); f.key('\r'); f.key('\x1b'); expect(f.render()).toContain('Wait for the current save');
    release(); await f.settle(); expect(f.backend.read().values.quietStartup).toBe('header'); expect(f.runtime.getConfig().preset).toBe('minimal');
    f.key('\x1b'); expect(f.render()).toContain('Keep editing'); f.key('\x1b[B'); f.key('\r'); await pending;
    expect(f.backend.read().values.quietStartup).toBe('header'); expect(f.runtime.getConfig().preset).toBe('editorial');
  } finally { await f.emit('session_shutdown'); await pending; f.runtime.dispose(); }
});

test('settings hub lifecycle never prepares a command when native host completion throws', async () => {
  const f = await fixture(); const pending = f.open();
  try {
    await f.settle(); f.failClose(); f.focus('Other core settings'); f.key('\r'); await pending;
    expect(f.editor()).toBe(''); expect(f.leases.size).toBe(0);
  } finally { await f.emit('session_shutdown'); await pending; f.runtime.dispose(); }
});

test('settings hub lifecycle reacquires preview after Save and Undo preserves newly registered canonical panels', async () => {
  const f = await fixture(); const pending = f.open();
  try {
    await f.settle(); f.key('\t'); f.render(); f.key('\r'); f.focus('Save user defaults'); f.key('\r'); await f.settle();
    expect(f.runtime.getBaseConfig().preset).toBe('minimal'); expect(f.writes).toHaveLength(1);
    f.focus('Density'); f.key('\r'); expect(f.runtime.getConfig().density).toBe('comfortable'); expect(f.runtime.getBaseConfig().density).toBe('compact');
    f.runtime.setConfig({ ...f.runtime.getBaseConfig(), sidebarPanelLayout: [{ id: 'new:panel', visible: true }, ...f.runtime.getBaseConfig().sidebarPanelLayout] });
    f.focus('Undo'); f.key('\r'); expect(f.runtime.getConfig().density).toBe('compact'); expect(f.render()).toContain('new:panel');
    f.focus('Density'); f.key('\r'); f.focus('Save user defaults'); f.key('\r'); await f.settle();
    expect(f.writes).toHaveLength(2); expect(f.runtime.getBaseConfig().density).toBe('comfortable');
    f.key('\x1b'); await pending; expect(f.leases.size).toBe(0);
  } finally { await f.emit('session_shutdown'); await pending; f.runtime.dispose(); }
});

test('settings hub lifecycle observes canonical human-wait ownership even when permission prompts are disabled', async () => {
  const f = await fixture(); let pending: Promise<any> | undefined;
  const wait = { version: 1, sessionId: 's', waitId: 'question-1', kind: 'question', active: true };
  try {
    f.events.emit('local-permissions:human-wait:v1', wait); pending = f.open(); await f.settle();
    expect(f.customCount()).toBe(0); expect(f.leases.size).toBe(0); await pending;
    f.events.emit('local-permissions:human-wait:v1', { ...wait, active: false }); pending = f.open(); await f.settle();
    f.events.emit('local-permissions:human-wait:v1', { ...wait, sessionId: 'foreign' }); expect(f.leases.size).toBe(1);
    f.events.emit('local-permissions:human-wait:v1', wait); await f.settle(); expect(f.leases.size).toBe(0); await pending;
  } finally { await f.emit('session_shutdown'); await pending; f.runtime.dispose(); }
});

test('settings hub lifecycle confirmation consumes header wheel and maps mouse choices on a one-row screen', async () => {
  const f = await fixture(); const pending = f.open();
  const mouse: any = { type: 'wheel', button: 'none', x: 5, y: 0, screenX: 5, screenY: 0, width: 138, height: 4, wheelDelta: 1, shift: false, alt: false, ctrl: false };
  try {
    await f.settle(); f.render(); f.key('\r'); f.key('\x1b'); f.render(); expect(f.mouse(mouse)?.handled).toBe(true);
    f.rows(1); f.key('\x1b[B'); expect(f.render()).toContain('Discard pending');
    f.mouse({ ...mouse, type: 'press', button: 'left', height: 1 }); f.mouse({ ...mouse, type: 'click', button: 'left', height: 1 });
    expect(f.leases.size).toBe(0); await pending; expect(f.backend.read().values.quietStartup).toBe(false);
  } finally { await f.emit('session_shutdown'); await pending; f.runtime.dispose(); }
});

test('settings hub lifecycle Undo after partial General failure reflects persisted defaults without rolling them back', async () => {
  const f = await fixture(), save = f.backend.save.bind(f.backend); const pending = f.open();
  f.backend.save = async (draft: any) => { await save({ quietStartup: draft.quietStartup, collapseChangelog: true }); throw new Error('partial persistence'); };
  try {
    await f.settle(); f.render(); f.key('\r'); f.focus('Collapse changelog'); f.key('\r'); f.focus('Save user defaults'); f.key('\r'); await f.settle();
    expect(f.backend.read().values).toEqual({ quietStartup: 'header', collapseChangelog: true });
    f.focus('Undo'); f.key('\r'); expect(f.render()).toMatch(/Startup display\s+Header only/);
    f.key('\x1b'); await pending; expect(f.backend.read().values.quietStartup).toBe('header');
  } finally { await f.emit('session_shutdown'); await pending; f.runtime.dispose(); }
});

test('settings hub lifecycle ordinary accounting metadata does not discard pending edits', async () => {
  const f = await fixture(); const pending = f.open();
  try {
    await f.settle(); f.render(); f.key('\r'); f.appendMetadata();
    expect(f.render()).toContain(' Settings '); expect(f.leases.size).toBe(1);
    await f.emit('session_tree'); await pending; expect(f.leases.size).toBe(0);
  } finally { await f.emit('session_shutdown'); await pending; f.runtime.dispose(); }
});

test('settings hub lifecycle partial General failure rebases pending markers so Default can still be saved', async () => {
  const f = await fixture(), save = f.backend.save.bind(f.backend); const pending = f.open();
  f.backend.save = async (draft: any) => { await save({ quietStartup: draft.quietStartup, collapseChangelog: true }); throw new Error('partial persistence'); };
  try {
    await f.settle(); f.render(); f.key('\r'); f.focus('Save user defaults'); f.key('\r'); await f.settle();
    expect(f.backend.read().values.quietStartup).toBe('header');
    f.focus('Default'); f.key('\r'); f.focus('Save user defaults'); f.key('\r'); await f.settle();
    expect(f.backend.read().values.quietStartup).toBe(false);
  } finally { await f.emit('session_shutdown'); await pending; f.runtime.dispose(); }
});
