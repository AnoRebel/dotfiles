import { test, expect } from 'bun:test';
import { agentDir, loadLocal, sdk, tui, runtimeNodeModules } from './preload.ts';
const { default: atelier }: any = await loadLocal.import(`${agentDir}/extensions/atelier/extensions/index.ts`);
const config: any = await loadLocal.import(`${agentDir}/extensions/atelier/src/config.ts`);
const todo: any = await loadLocal.import(`${agentDir}/extensions/todo/sidebar.ts`);
const { routeDiagnosticsWidget }: any = await loadLocal.import(`${agentDir}/extensions/atelier/src/diagnostics-widget.ts`);
const { getThemeByName } = await import(`${runtimeNodeModules}/@earendil-works/pi-coding-agent/dist/modes/interactive/theme/theme.js`);

test('actual Atelier owner applies independent placement settings live and across resize/reload', async () => {
  const events = sdk.createEventBus(), handlers = new Map<string, Function[]>(), commands = new Map<string, any>();
  const user: any = { showInlineTodos: false, showInlineDiagnostics: false,
    sidebarPanelLayout: [...config.DEFAULT_CONFIG.sidebarPanelLayout.map((entry: any) => ({ ...entry, visible: false })), { id: 'lens:diagnostics', visible: false }] };
  const pi: any = { events, on: (name: string, fn: Function) => handlers.set(name, [...(handlers.get(name) ?? []), fn]),
    registerCommand: (name: string, value: any) => commands.set(name, value), registerShortcut() {}, getThinkingLevel: () => 'medium',
    getActiveTools: () => [], getAllTools: () => [], getCommands: () => [] };
  atelier(pi, { loadConfig: async () => config.resolveConfig({ user }), saveConfigPatch: async (_file: string, patch: any) => { Object.assign(user, patch); } });
  const terminal: any = { rows: 120, columns: 180, write() {}, showCursor() {}, hideCursor() {} };
  const host: any = { terminal, requestRender() {}, render: () => [], showOverlay() {}, hideOverlay() {}, getOverlayStack: () => [] };
  const theme = getThemeByName('dark'); const keys = { matches: () => false, getKeys: () => [] };
  const errors: string[] = []; let sidebar: any, workspace: any, opened!: () => void;
  const ctx: any = { hasUI: true, mode: 'tui', cwd: '/tmp', isProjectTrusted: () => false, isIdle: () => true,
    getContextUsage: () => undefined, model: undefined, modelRegistry: { isUsingOAuth: () => false }, sessionManager: sdk.SessionManager.inMemory('/tmp'),
    ui: { theme, setFooter() {}, setEditorComponent() {}, setWidget() {},
      notify: (message: string, level: string) => { if (level === 'error') errors.push(message); }, onTerminalInput: () => () => {},
      custom: (factory: any, options: any) => new Promise(resolve => {
        const component = factory(host, theme, keys, resolve);
        if (typeof options?.overlayOptions === 'function') sidebar = component;
        else { workspace = component; opened?.(); }
        options?.onHandle?.({ hide: () => resolve(undefined), setHidden() {}, isHidden: () => false, setOptions() {}, setFocused() {} });
      }),
    } };
  const emit = async (name: string) => { for (const fn of handlers.get(name) ?? []) await fn({}, ctx); };
  const hiddenTodo = () => todo.todoInlineHidden(events, ctx.sessionManager.getSessionId());
  const focus = (label: string) => {
    for (let i = 0; i < 100; i++) workspace.handleInput('\u001b[A');
    for (let i = 0; i < 100; i++) {
      if (tui.stripTerminalSequences(workspace.render(140).join('\n')).split('\n').some((line: string) => line.includes('›') && line.includes(label))) return;
      workspace.handleInput('\u001b[B');
    }
    throw new Error('Missing placement row: ' + label);
  };
  const save = async () => { workspace.handleInput('S'); await Promise.resolve(); await Promise.resolve(); };
  let routed: any, pending: Promise<any> | undefined;
  try {
    await emit('session_start');
    routed = routeDiagnosticsWidget(events, ctx.sessionManager.getSessionId(), { render: () => ['ORIGINAL_DIAGNOSTIC_ROWS'], invalidate() {} });
    for (const width of [180, 80, 180]) {
      terminal.columns = width; host.render();
      expect(hiddenTodo()).toBe(true); expect(routed.render(80)).toEqual([]);
    }
    const visible = new Promise<void>(resolve => { opened = resolve; });
    pending = commands.get('atelier').handler('display', ctx); await visible;
    focus('TODOs inline fallback'); workspace.handleInput('\r');
    focus('Diagnostics inline fallback'); workspace.handleInput('\r'); await save();
    expect(user.showInlineTodos).toBe(true); expect(user.showInlineDiagnostics).toBe(true);
    expect(hiddenTodo()).toBe(false); expect(routed.render(80)).toEqual(['ORIGINAL_DIAGNOSTIC_ROWS']);
    focus('todos'); workspace.handleInput('\r'); focus('Diagnostics'); workspace.handleInput('\r'); await save();
    terminal.columns = 180; host.render();
    expect(hiddenTodo()).toBe(true); expect(routed.render(80)).toEqual([]);
    expect(sidebar.render(44).join('\n')).toContain('ORIGINAL_DIAGNOSTIC_ROWS');
    terminal.columns = 80; host.render();
    expect(hiddenTodo()).toBe(false); expect(routed.render(80)).toEqual(['ORIGINAL_DIAGNOSTIC_ROWS']);
    focus('TODOs inline fallback'); workspace.handleInput('\r'); focus('Diagnostics inline fallback'); workspace.handleInput('\r'); await save();
    expect(hiddenTodo()).toBe(true); expect(routed.render(80)).toEqual([]);
    workspace.handleInput('\u001b'); await pending; pending = undefined;
    await emit('session_start'); // configuration reload uses the saved User values, not the old view
    expect(hiddenTodo()).toBe(true); expect(routed.render(80)).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    workspace?.handleInput('\u001b'); await pending;
    routed?.dispose(); await emit('session_shutdown');
  }
});
