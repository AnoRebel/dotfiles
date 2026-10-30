import { test, expect } from 'bun:test';
import fs from 'node:fs';
import { agentDir, runtimeNodeModules, sdk, tui } from './preload.ts';
const channel = 'local-atelier:diagnostics-widget:v1';
const ready = 'local-atelier:diagnostics-ready:v1';
const theme: any = { fg: (_: string, text: string) => text, bold: (text: string) => text,
  borderColor: (text: string) => text, selectList: {} };

async function fixture(bus = sdk.createEventBus(), manager = sdk.SessionManager.inMemory('/tmp')) {
  const loaded = await sdk.discoverAndLoadExtensions([`${agentDir}/extensions/atelier/index.ts`], '/tmp', '/tmp/pi-diagnostics-atelier-loader', bus);
  expect(loaded.errors).toEqual([]);
  loaded.runtime.getThinkingLevel = () => 'medium'; loaded.runtime.getActiveTools = () => [];
  loaded.runtime.getAllTools = () => [];
  const extension = loaded.extensions[0]!;
  const terminal: any = { rows: 100, columns: 180, write() {}, showCursor() {}, hideCursor() {} };
  const host: any = { terminal, requestRender() {}, render: () => [], showOverlay() {}, hideOverlay() {}, getOverlayStack: () => [] };
  let sidebar: any;
  const inputs = new Set(); const errors: string[] = [];
  const ctx: any = { mode: 'tui', hasUI: true, cwd: '/tmp', isProjectTrusted: () => false, isIdle: () => true,
    getContextUsage: () => undefined, model: undefined, modelRegistry: { isUsingOAuth: () => false },
    sessionManager: manager, ui: {
      setFooter() {}, setEditorComponent() {},
      notify: (message: string, level: string) => { if (level === 'error') errors.push(message); },
      onTerminalInput: (fn: any) => { inputs.add(fn); return () => inputs.delete(fn); },
      custom: (factory: any, options: any) => new Promise(resolve => {
        const component = factory(host, theme, { matches: () => false, getKeys: () => [] }, resolve);
        if (typeof options?.overlayOptions === 'function') sidebar = component; else resolve(undefined);
        options?.onHandle?.({ hide: () => resolve(undefined), setHidden() {}, isHidden: () => false, setOptions() {}, setFocused() {} });
      }),
    } };
  const emit = async (name: string) => { for (const handler of extension.handlers.get(name) ?? []) await handler({}, ctx); };
  const command = (text: string) => extension.commands.get('atelier')!.handler(text, ctx);
  await emit('session_start');
  const register = (render: (width: number) => string[], sessionId = ctx.sessionManager.getSessionId()) => {
    const request: any = { version: 1, sessionId, render };
    bus.emit(channel, request); return request.result;
  };
  return { bus, host, terminal, ctx, command, register, emit, errors,
    render: () => sidebar.render(44).join('\n') };
}

test('TODO inline widget is only a fallback for its own visible sidebar panel', async () => {
  const bus = sdk.createEventBus(), manager = sdk.SessionManager.inMemory('/tmp');
  manager.appendCustomEntry('rpiv-todo-state', { tasks: [{ id: 1, subject: 'sidebar-task', status: 'in_progress' }], nextId: 2 });
  // Atelier reconstructs from the canonical tool result; rpiv replays its own canonical entry.
  manager.appendMessage({ role: 'toolResult', toolName: 'todo', toolCallId: 'todo-route', timestamp: Date.now(),
    content: [{ type: 'text', text: 'task' }], details: { tasks: [{ id: 1, subject: 'sidebar-task', status: 'in_progress' }] } });
  const f = await fixture(bus, manager);
  const loaded = await sdk.discoverAndLoadExtensions([`${agentDir}/extensions/todo/index.ts`], '/tmp', '/tmp/pi-todo-routing-loader', bus);
  expect(loaded.errors).toEqual([]);
  const extension = loaded.extensions[0]!;
  let widget: any;
  f.ctx.ui.theme = (await import(`${runtimeNodeModules}/@earendil-works/pi-coding-agent/dist/modes/interactive/theme/theme.js`)).getThemeByName('dark');
  f.ctx.ui.setWidget = (_key: string, factory: any) => { widget = factory?.(f.host, f.ctx.ui.theme); };
  const emitTodo = async (name: string, ctx = f.ctx) => { for (const handler of extension.handlers.get(name) ?? []) await handler({}, ctx); };
  try {
    await emitTodo('session_start');
    expect(widget).toBeDefined();
    expect(f.render()).toContain('sidebar-task');
    expect(widget.render(80)).toEqual([]);
    f.terminal.columns = 80; f.host.render();
    expect(widget.render(80).join('\n')).toContain('sidebar-task');
    f.terminal.columns = 180; f.host.render(); expect(widget.render(80)).toEqual([]);
    await f.command('sidebar off'); expect(widget.render(80).join('\n')).toContain('sidebar-task');
    await f.command('sidebar on'); expect(widget.render(80)).toEqual([]);
    await f.command('disable'); expect(widget.render(80).join('\n')).toContain('sidebar-task');
    await f.command('enable'); expect(widget.render(80).join('\n')).toContain('sidebar-task');
    await f.command('sidebar on'); expect(widget.render(80)).toEqual([]);
    const foreign: any = { sessionId: 'other-session', visible: false };
    bus.emit('local-atelier:todo-sidebar:v1', foreign); expect(foreign.visible).toBe(false);
    await f.emit('session_shutdown'); expect(widget.render(80).join('\n')).toContain('sidebar-task');
  } finally { await emitTodo('session_shutdown'); await f.emit('session_shutdown'); }
});

test('pi-lens event and command UI routing preserves hook results and leaves unrelated widgets alone', async () => {
  const f = await fixture();
  const { createJiti } = await import(`${runtimeNodeModules}/jiti/lib/jiti.mjs`);
  const jiti = createJiti(import.meta.url, { alias: {
    '@earendil-works/pi-coding-agent': `${runtimeNodeModules}/@earendil-works/pi-coding-agent/dist/index.js`,
    '@earendil-works/pi-tui': `${runtimeNodeModules}/@earendil-works/pi-tui/dist/index.js`,
  } });
  const { wrapLensApi }: any = await jiti.import(`${agentDir}/extensions/lens/route.ts`);
  const handlers = new Map<string, any>(), commands = new Map<string, any>(), widgets = new Map<string, any>();
  f.ctx.ui.setWidget = (key: string, factory: any) => {
    widgets.get(key)?.dispose?.(); widgets.delete(key);
    if (factory) widgets.set(key, factory(f.host, theme));
  };
  const api = wrapLensApi({ events: f.bus,
    on: (name: string, handler: any) => { handlers.set(name, handler); return () => handlers.delete(name); },
    registerCommand: (name: string, options: any) => commands.set(name, options),
  });
  api.on('context', (event: any, ctx: any) => {
    ctx.ui.setWidget('pi-lens', () => ({ render: () => ['owned original diagnostics'], invalidate() {} }), { placement: 'belowEditor' });
    ctx.ui.setWidget('unrelated', () => ({ render: () => ['other widget'], invalidate() {} }));
    return { messages: event.messages };
  });
  api.registerCommand('lens-widget-toggle', { handler: (_args: string, ctx: any) => ctx.ui.setWidget('pi-lens', undefined) });
  try {
    const messages = [{ role: 'user', content: 'unchanged context' }];
    expect(await handlers.get('context')({ messages }, f.ctx)).toEqual({ messages });
    expect(widgets.get('pi-lens').render(80)).toEqual([]);
    expect(f.render()).toContain('owned original diagnostics');
    expect(widgets.get('unrelated').render(80)).toEqual(['other widget']);
    await f.command('sidebar off');
    expect(widgets.get('pi-lens').render(80)).toEqual(['owned original diagnostics']);
    await commands.get('lens-widget-toggle').handler('', f.ctx);
    expect(widgets.has('pi-lens')).toBe(false);
    await f.command('sidebar on'); expect(f.render()).not.toContain('owned original diagnostics');
  } finally { for (const component of widgets.values()) component.dispose?.(); await f.emit('session_shutdown'); }
});

test('diagnostic activation has exactly one local pi-lens owner', async () => {
  const settings = sdk.SettingsManager.inMemory(JSON.parse(fs.readFileSync(`${agentDir}/settings.json`, 'utf8')));
  const { DefaultPackageManager } = await import(`${runtimeNodeModules}/@earendil-works/pi-coding-agent/dist/core/package-manager.js`);
  const resolved = await new DefaultPackageManager({ cwd: '/tmp', agentDir, settingsManager: settings }).resolve();
  const owners = resolved.extensions.filter((entry: any) => entry.enabled && /npm\/node_modules\/pi-lens\/|extensions\/lens\//.test(entry.path)).map((entry: any) => entry.path);
  expect(owners).toEqual([`${agentDir}/extensions/lens/index.ts`]);
});

test('original diagnostic widget moves once, survives load order, and returns below on hide without reading after disposal', async () => {
  const { createJiti } = await import(`${runtimeNodeModules}/jiti/lib/jiti.mjs`);
  const jiti = createJiti(import.meta.url, { alias: {
    '@earendil-works/pi-coding-agent': `${runtimeNodeModules}/@earendil-works/pi-coding-agent/dist/index.js`,
    '@earendil-works/pi-tui': `${runtimeNodeModules}/@earendil-works/pi-tui/dist/index.js`,
  } });
  const bridge: any = await jiti.import(`${agentDir}/extensions/atelier/src/diagnostics-widget.ts`);
  expect(typeof bridge.routeDiagnosticsWidget).toBe('function');
  const bus = sdk.createEventBus();
  const manager = sdk.SessionManager.inMemory('/tmp');
  let reads = 0;
  const original = { render: () => { reads++; return ['pi-lens original-live-detail']; }, invalidate() {} };
  const routed = bridge.routeDiagnosticsWidget(bus, manager.getSessionId(), original);
  expect(routed.render(80)).toEqual(['pi-lens original-live-detail']);
  const f = await fixture(bus, manager);
  expect(routed.render(80)).toEqual([]); expect(f.render()).toContain('original-live-detail');
  bus.emit(ready, { sessionId: 'other-session' });
  expect(routed.render(80)).toEqual([]);
  routed.dispose();
  const own = bridge.routeDiagnosticsWidget(bus, f.ctx.sessionManager.getSessionId(), original);
  try {
    expect(own.render(80)).toEqual([]); expect(f.render()).toContain('original-live-detail');
    await f.command('sidebar off'); expect(own.render(80)).toEqual(['pi-lens original-live-detail']);
    await f.command('sidebar on'); expect(own.render(80)).toEqual([]);
    own.dispose(); expect(f.render()).not.toContain('original-live-detail');
    const before = reads; expect(own.render(80)).toEqual([]); expect(reads).toBe(before);
    bus.emit(ready, { sessionId: f.ctx.sessionManager.getSessionId() });
    expect(own.render(80)).toEqual([]);
  } finally { own.dispose(); await f.emit('session_shutdown'); }
});

test('diagnostics use the original live renderer in the sidebar, with narrow/hidden fallback and no stale source after teardown', async () => {
  const f = await fixture();
  let lines = ['pi-lens 2E !1W', 'diagnostic-detail-A'];
  let calls = 0;
  const lease = f.register((width: number) => { calls++; return lines.map(line => tui.truncateToWidth(line, width)); });
  try {
    expect(lease).toBeDefined(); expect(lease.isCurrent()).toBe(true); expect(lease.isSidebar()).toBe(true);
    expect(f.render()).toContain('DIAGNOSTICS'); expect(f.render()).toContain('diagnostic-detail-A');
    lines = ['pi-lens 0E !1W', 'diagnostic-detail-B'];
    expect(f.render()).toContain('diagnostic-detail-B'); expect(f.render()).not.toContain('diagnostic-detail-A');
    f.terminal.columns = 80; f.host.render(); expect(lease.isSidebar()).toBe(false);
    f.terminal.columns = 180; f.host.render(); expect(lease.isSidebar()).toBe(true);
    await f.command('sidebar off'); expect(lease.isSidebar()).toBe(false);
    await f.command('sidebar on'); expect(lease.isSidebar()).toBe(true);
    await f.command('disable'); expect(lease.isSidebar()).toBe(false);
    await f.command('enable'); await f.command('sidebar on'); expect(lease.isSidebar()).toBe(true);
    lines = []; expect(f.render()).not.toContain('DIAGNOSTICS');
    expect(f.errors).toEqual([]);
  } finally { await f.emit('session_shutdown'); }
  const before = calls;
  expect(lease?.isCurrent()).toBe(false); expect(lease?.isSidebar()).toBe(false);
  expect(calls).toBe(before);
});

test('diagnostic leases reject another session, preserve native links and cannot unregister a newer renderer', async () => {
  const f = await fixture();
  try {
    expect(f.register(() => ['foreign secret'], 'other-session')).toBeUndefined();
    const old = f.register(() => ['old detail']); expect(old).toBeDefined();
    const link = '\x1b]8;;file:///tmp/example.ts:2\x1b\\example.ts:2\x1b]8;;\x1b\\';
    const current = f.register(() => [link, 'new detail']);
    old.dispose();
    expect(current.isCurrent()).toBe(true); expect(f.render()).toContain('new detail');
    expect(f.render()).toContain('file:///tmp/example.ts:2');
    expect(f.render()).not.toContain('old detail'); expect(f.render()).not.toContain('foreign secret');
    current.dispose(); expect(current.isCurrent()).toBe(false);
    expect(f.render()).not.toContain('DIAGNOSTICS');
  } finally { await f.emit('session_shutdown'); }
});
