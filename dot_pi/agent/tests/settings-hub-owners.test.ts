import { test, expect } from 'bun:test';
import { agentDir, loadLocal, sdk, runtimeNodeModules } from './preload.ts';
const config: any = await loadLocal.import(`${agentDir}/extensions/atelier/src/config.ts`);
const { AtelierRuntime }: any = await loadLocal.import(`${agentDir}/extensions/atelier/src/state.ts`);
const { createMenuActions }: any = await loadLocal.import(`${agentDir}/extensions/atelier/src/menu.ts`);
function fixture(layers: any = {}) {
  const loaded = config.resolveConfig(layers);
  const runtime = new AtelierRuntime({ pi: { events: sdk.createEventBus() }, ctx: { isProjectTrusted: () => false },
    ...loaded, enabled: false, autoCompact: null, requestRender() {} });
  return runtime;
}
const ownerFactory = async () => (await loadLocal.import(`${agentDir}/extensions/atelier/src/settings-hub-owner.ts`) as any).createAtelierSettingsOwner;

test('settings hub appearance preview never changes canonical config or session provenance', () => {
  const runtime = fixture({ user: { density: 'comfortable' }, project: { preset: 'classic' }, session: { density: 'comfortable' } });
  try {
    const original = structuredClone(runtime.getConfig()), sources = structuredClone(runtime.getDisplayProvenance());
    const preview = runtime.beginDisplayPreview();
    preview.update({ density: 'compact', showInlineTodos: false, showInlineDiagnostics: false,
      sidebarPanelLayout: original.sidebarPanelLayout.map((entry: any) => ({ ...entry, visible: false })) });
    expect(runtime.getConfig().density).toBe('compact'); expect(runtime.getDisplaySettings().density).toBe('compact');
    expect(runtime.getConfig().showInlineTodos).toBe(false); expect(runtime.getConfig().showInlineDiagnostics).toBe(false);
    expect(runtime.getConfig().sidebarPanelLayout.every((entry: any) => !entry.visible)).toBe(true);
    expect(runtime.getBaseConfig()).toEqual(original); expect(runtime.getDisplayProvenance()).toEqual(sources);
    expect(runtime.getSessionDisplayOverride()).toEqual({ density: 'comfortable' });
    expect(() => runtime.beginDisplayPreview()).toThrow();
    preview.discard(); preview.discard(); expect(runtime.getConfig()).toEqual(original);
    expect(() => preview.update({ density: 'compact' })).toThrow();
  } finally { runtime.dispose(); }
});

test('settings hub appearance rebases only edited IDs and preserves concurrent panels and preferences', async () => {
  const runtime = fixture({ user: { sidebarPanelLayout: [{ id: 'missing:panel', visible: false }] } });
  try {
    const initial = structuredClone(runtime.getConfig().sidebarPanelLayout);
    const preview = runtime.beginDisplayPreview();
    preview.update({ density: 'compact', sidebarPanelLayout: initial.map((entry: any) => ({ ...entry, visible: entry.id === 'agent' ? false : entry.visible })) });
    runtime.setConfig({ ...runtime.getBaseConfig(), nerdFont: false, sidebarPanelLayout: [
      { id: 'new:panel', visible: true }, ...initial.map((entry: any) => ({ ...entry, visible: entry.id === 'todos' ? false : entry.visible }))] });
    expect(runtime.getConfig().sidebarPanelLayout.find((entry: any) => entry.id === 'new:panel').visible).toBe(true);
    expect(runtime.getConfig().sidebarPanelLayout.find((entry: any) => entry.id === 'todos').visible).toBe(false);
    expect(runtime.getConfig().sidebarPanelLayout.find((entry: any) => entry.id === 'agent').visible).toBe(false);
    expect(preview.getPatch().sidebarPanelLayout.find((entry: any) => entry.id === 'missing:panel').visible).toBe(false);
    const stable = structuredClone(runtime.getConfig());
    for (const invalid of [{ density: 'wrong' }, { nerdFont: true }, { showInlineTodos: 'yes' }, { sidebarPanelLayout: [{ id: 'no namespace', visible: true }] }]) {
      expect(() => preview.update(invalid)).toThrow(); expect(runtime.getConfig()).toEqual(stable);
    }
    preview.discard(); expect(runtime.getConfig().nerdFont).toBe(false);
    expect(runtime.getConfig().density).toBe('comfortable');
    expect(runtime.getConfig().sidebarPanelLayout[0]).toEqual({ id: 'new:panel', visible: true });
    expect(runtime.getConfig().sidebarPanelLayout.find((entry: any) => entry.id === 'todos').visible).toBe(false);
  } finally { runtime.dispose(); }
});

test('settings hub appearance save retries without losing preview and respects Project and Session precedence', async () => {
  const runtime = fixture({ user: { density: 'comfortable' }, project: { density: 'compact' }, session: { preset: 'classic' } });
  const persisted: any[] = []; let fail = true, active = true;
  try {
    const createOwner = await ownerFactory();
    const owner = createOwner({ runtime, isCurrent: () => active,
      persistUserDisplayPatch: async (patch: any) => { if (fail) throw new Error('disk full'); persisted.push(structuredClone(patch)); },
      getSidebarPanelSettings: () => [], getSidebarStatus: () => ({ presentation: 'off' }) });
    const preview = owner.beginPreview(); preview.update({ density: 'compact', showInlineTodos: false });
    await expect(preview.save()).rejects.toThrow('disk full');
    expect(preview.isCurrent()).toBe(true); expect(owner.read().values.showInlineTodos).toBe(false);
    expect(owner.read().stored.showInlineTodos).toBeUndefined();
    runtime.setConfig({ ...runtime.getBaseConfig(), sidebarPanelLayout: [{ id: 'late:panel', visible: true }, ...runtime.getBaseConfig().sidebarPanelLayout] });
    fail = false; const snapshot = await preview.save();
    expect(persisted).toEqual([{ density: 'compact', showInlineTodos: false }]);
    expect(preview.isCurrent()).toBe(false); expect(snapshot.stored.density).toBe('compact');
    expect(snapshot.values.density).toBe('comfortable'); expect(snapshot.provenance.density).toBe('session');
    expect(runtime.getConfig().sidebarPanelLayout[0].id).toBe('late:panel');
    expect(runtime.getSessionDisplayOverride()).toEqual({ preset: 'classic' });
    active = false; expect(() => owner.read()).toThrow(); expect(() => owner.beginPreview()).toThrow();
  } finally { runtime.dispose(); }
});

test('settings hub appearance in-flight saves freeze edits and cannot apply after retirement', async () => {
  const runtime = fixture(); let active = true, release!: () => void;
  try {
    const createOwner = await ownerFactory();
    const owner = createOwner({ runtime, isCurrent: () => active,
      persistUserDisplayPatch: () => new Promise<void>(resolve => { release = resolve; }),
      getSidebarPanelSettings: () => [], getSidebarStatus: () => ({ presentation: 'off' }) });
    const preview = owner.beginPreview(); preview.update({ showInlineTodos: false });
    const pending = preview.save();
    expect(() => preview.update({ showInlineTodos: true })).toThrow(); await expect(preview.save()).rejects.toThrow();
    active = false; preview.discard(); release(); await expect(pending).rejects.toThrow();
    expect(runtime.getBaseConfig().showInlineTodos).toBe(true); expect(preview.isCurrent()).toBe(false);
    preview.discard();
  } finally { runtime.dispose(); }
});

test('settings hub appearance menu rollback keeps unrelated base updates and does not materialize previews', async () => {
  const runtime = fixture(); let reject!: (error: Error) => void;
  try {
    const preview = runtime.beginDisplayPreview(); preview.update({ density: 'compact' });
    const actions = createMenuActions({}, { ui: { notify() {} } }, runtime, '/unused', () => new Promise((_resolve, fail) => { reject = fail; }));
    const pending = actions.setShowSidebarOnStartup(false);
    runtime.setConfig({ ...runtime.getBaseConfig(), contextWarning: 60 });
    reject(new Error('disk full')); await pending;
    expect(runtime.getBaseConfig().contextWarning).toBe(60); expect(runtime.getBaseConfig().showSidebarOnStartup).toBe(true);
    preview.discard(); expect(runtime.getConfig().density).toBe('comfortable');
  } finally { runtime.dispose(); }
});

test('settings hub appearance actual owner previews placement, preserves diagnostic insertion and retires session capabilities', async () => {
  const { default: atelier }: any = await loadLocal.import(`${agentDir}/extensions/atelier/extensions/index.ts`);
  const { routeDiagnosticsWidget }: any = await loadLocal.import(`${agentDir}/extensions/atelier/src/diagnostics-widget.ts`);
  const { todoInlineHidden }: any = await loadLocal.import(`${agentDir}/extensions/todo/sidebar.ts`);
  const { TuiMainScreen } = await import(`${runtimeNodeModules}/@earendil-works/pi-tui/dist/tui-main-screen.js`);
  const { getThemeByName } = await import(`${runtimeNodeModules}/@earendil-works/pi-coding-agent/dist/modes/interactive/theme/theme.js`);
  const events = sdk.createEventBus(), handlers = new Map<string, Function[]>(), commands = new Map<string, any>();
  const user: any = {}; const writes: any[] = [];
  const pi: any = { events, on: (name: string, fn: Function) => handlers.set(name, [...(handlers.get(name) ?? []), fn]),
    registerCommand: (name: string, value: any) => commands.set(name, value), registerShortcut() {}, getThinkingLevel: () => 'medium',
    getActiveTools: () => [], getAllTools: () => [], getCommands: () => [] };
  atelier(pi, { loadConfig: async () => config.resolveConfig({ user }), saveConfigPatch: async (_file: string, patch: any) => { writes.push(patch); Object.assign(user, patch); } });
  const terminal: any = { rows: 40, columns: 180, write() {}, showCursor() {}, hideCursor() {} };
  const host: any = new TuiMainScreen(terminal); host.requestRender = () => {};
  let mainWidth = 0, footer: any; host.addChild({ render: (width: number) => { mainWidth = width; return ['main']; }, invalidate() {} });
  const theme = getThemeByName('dark'); const keys = { matches: () => false, getKeys: () => [] };
  const errors: string[] = [];
  const ctx: any = { hasUI: true, mode: 'tui', cwd: '/tmp', isProjectTrusted: () => false, isIdle: () => true,
    getContextUsage: () => undefined, model: undefined, modelRegistry: { isUsingOAuth: () => false }, sessionManager: sdk.SessionManager.inMemory('/tmp'),
    ui: { theme, setFooter(factory: any) { footer = factory?.(host, theme, { getExtensionStatuses: () => new Map(), getGitBranch() {}, onBranchChange: () => () => {} }); },
      setEditorComponent() {}, setWidget() {}, notify: (message: string, level: string) => { if (level === 'error') errors.push(message); }, onTerminalInput: () => () => {},
      custom: (factory: any, options: any) => new Promise(resolve => {
        factory(host, theme, keys, resolve);
        options?.onHandle?.({ hide: () => resolve(undefined), setHidden() {}, isHidden: () => false, setOptions() {}, setFocused() {} });
      }),
    } };
  const emit = async (name: string) => { for (const fn of handlers.get(name) ?? []) await fn({}, ctx); };
  const query = (extra: any = {}) => { const q: any = { version: 1, sessionId: ctx.sessionManager.getSessionId(), ...extra }; events.emit('local-settings-hub:atelier:v1', q); return q.result; };
  let routed: any;
  try {
    await emit('session_start');
    expect(query({ version: 2 })).toBeUndefined(); expect(query({ sessionId: 'foreign' })).toBeUndefined();
    const sentinel = {}; expect(query({ result: sentinel })).toBe(sentinel);
    const owner = query(); expect(owner).toBeDefined(); const originalFooter = footer.render(140).join('\n');
    host.render(180); expect(mainWidth).toBe(136);
    const preview = owner.beginPreview();
    preview.update({ preset: 'minimal', density: 'compact', showInlineTodos: false, showInlineDiagnostics: false,
      sidebarPanelLayout: owner.read().values.sidebarPanelLayout.map((entry: any) => ({ ...entry, visible: false })) });
    host.render(180); expect(mainWidth).toBe(180); expect(writes).toEqual([]);
    expect(footer.render(140).join('\n')).not.toBe(originalFooter);
    expect(todoInlineHidden(events, ctx.sessionManager.getSessionId())).toBe(true);
    routed = routeDiagnosticsWidget(events, ctx.sessionManager.getSessionId(), { render: () => ['REAL_DIAGNOSTICS'], invalidate() {} });
    expect(owner.read().values.sidebarPanelLayout.some((entry: any) => entry.id === 'lens:diagnostics')).toBe(true);
    await commands.get('atelier').handler('sidebar tools on', ctx);
    preview.discard(); host.render(180); expect(mainWidth).toBe(136);
    expect(owner.read().values.density).toBe('comfortable'); expect(owner.read().values.showInlineTodos).toBe(true);
    expect(owner.read().values.showInlineDiagnostics).toBe(true);
    expect(owner.read().values.sidebarPanelLayout.find((entry: any) => entry.id === 'lens:diagnostics').visible).toBe(true);
    terminal.columns = 80; host.render(80);
    expect(todoInlineHidden(events, ctx.sessionManager.getSessionId())).toBe(false);
    expect(routed.render(80)).toEqual(['REAL_DIAGNOSTICS']);
    terminal.columns = 180; host.render(180); expect(mainWidth).toBe(136);
    const abandoned = owner.beginPreview(); abandoned.update({ density: 'compact' });
    const replacing = emit('session_start');
    expect(owner.isCurrent()).toBe(false); expect(query()).toBeUndefined();
    await replacing; expect(abandoned.isCurrent()).toBe(false);
    expect(() => abandoned.update({ density: 'comfortable' })).toThrow(); expect(query().read().values.density).toBe('comfortable');
    expect(errors).toEqual([]);
  } finally { routed?.dispose(); await emit('session_shutdown'); }
  expect(query()).toBeUndefined();
});

test('settings hub appearance save preserves panels and unedited visibility arriving during persistence', async () => {
  const runtime = fixture(); let release!: () => void; let written: any;
  try {
    const createOwner = await ownerFactory();
    const owner = createOwner({ runtime, isCurrent: () => true,
      persistUserDisplayPatch: (patch: any) => { written = structuredClone(patch); return new Promise<void>(resolve => { release = resolve; }); },
      getSidebarPanelSettings: () => [], getSidebarStatus: () => ({ presentation: 'off' }) });
    const preview = owner.beginPreview();
    preview.update({ sidebarPanelLayout: runtime.getConfig().sidebarPanelLayout.map((entry: any) => ({ ...entry, visible: entry.id === 'agent' ? false : entry.visible })) });
    const pending = preview.save();
    runtime.setConfig({ ...runtime.getBaseConfig(), nerdFont: false, sidebarPanelLayout: [
      { id: 'during:save', visible: true }, ...runtime.getBaseConfig().sidebarPanelLayout.map((entry: any) => ({ ...entry, visible: entry.id === 'todos' ? false : entry.visible }))] });
    release(); const snapshot = await pending;
    expect(snapshot.values.sidebarPanelLayout.find((entry: any) => entry.id === 'during:save')).toEqual({ id: 'during:save', visible: true });
    expect(snapshot.values.sidebarPanelLayout.find((entry: any) => entry.id === 'todos').visible).toBe(false);
    expect(snapshot.values.sidebarPanelLayout.find((entry: any) => entry.id === 'agent').visible).toBe(false);
    expect(snapshot.stored.sidebarPanelLayout).toEqual(written.sidebarPanelLayout);
    expect(snapshot.stored.sidebarPanelLayout.some((entry: any) => entry.id === 'during:save')).toBe(false);
    expect(runtime.getConfig().nerdFont).toBe(false);
  } finally { runtime.dispose(); }
});

test('settings hub appearance real writer keeps malformed private bytes out of errors and retries without losing unrelated keys', async () => {
  const fs = await import('node:fs/promises'), os = await import('node:os'), path = await import('node:path');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'hub-appearance-')); const file = path.join(dir, 'pi-atelier.json');
  const runtime = fixture();
  try {
    await fs.writeFile(file, 'PRIVATE-ATELIER-VALUE');
    const createOwner = await ownerFactory();
    const owner = createOwner({ runtime, isCurrent: () => true, persistUserDisplayPatch: (patch: any) => config.saveUserConfigPatch(file, patch),
      getSidebarPanelSettings: () => [], getSidebarStatus: () => ({ presentation: 'off' }) });
    const preview = owner.beginPreview(); preview.update({ showInlineTodos: false });
    let failure: any; try { await preview.save(); } catch (error) { failure = error; }
    expect(failure).toBeInstanceOf(Error); expect(failure.message).not.toContain('PRIVATE');
    expect(await fs.readFile(file, 'utf8')).toBe('PRIVATE-ATELIER-VALUE'); expect(preview.isCurrent()).toBe(true);
    await fs.writeFile(file, JSON.stringify({ unrelated: 'preserved', density: 'comfortable' }));
    await preview.save();
    expect(JSON.parse(await fs.readFile(file, 'utf8'))).toEqual({ unrelated: 'preserved', density: 'comfortable', showInlineTodos: false });
  } finally { runtime.dispose(); await fs.rm(dir, { recursive: true, force: true }); }
});

test('settings hub owners fixed rows expose real scopes, three startup choices and unavailable owner guidance', async () => {
  const { buildHubRows }: any = await loadLocal.import(`${agentDir}/extensions/settings-hub/providers.ts`);
  const snapshot: any = { general: { quietStartup: 'header', collapseChangelog: true }, appearance: null, helpers: null };
  const rows = buildHubRows({ tab: 'general', snapshot, commands: [] });
  expect(rows.find((row: any) => row.id === 'quietStartup').choices.map((choice: any) => choice.value)).toEqual([false, 'header', true]);
  expect(rows.find((row: any) => row.id === 'quietStartup').scope).toBe('User');
  expect(rows.find((row: any) => row.id === 'quietStartup').help).toContain('startup');
  for (const tab of ['appearance', 'helpers']) {
    const unavailable = buildHubRows({ tab, snapshot, commands: [] });
    expect(unavailable.some((row: any) => row.unavailable)).toBe(true);
    expect(unavailable.filter((row: any) => row.kind === 'toggle' || row.kind === 'choice')).toEqual([]);
  }
});

test('settings hub owners panel and segment rows preserve order and unavailable namespaced IDs', async () => {
  const { buildHubRows }: any = await loadLocal.import(`${agentDir}/extensions/settings-hub/providers.ts`);
  const loaded = config.resolveConfig({ user: { sidebarPanelLayout: [{ id: 'missing:panel', visible: false }, { id: 'todos', visible: true }, { id: 'agent', visible: false }] } });
  const snapshot: any = { general: { quietStartup: false, collapseChangelog: true }, appearance: loaded.config, helpers: { recap: false, 'heads-up': true, next: false } };
  const appearance: any = { available: true, values: loaded.config, stored: {}, provenance: loaded.displayProvenance,
    sidebar: { presentation: 'shown', width: 44 }, panels: loaded.config.sidebarPanelLayout.map((entry: any) => ({ ...entry, title: entry.id, available: entry.id !== 'missing:panel' })) };
  const rows = buildHubRows({ tab: 'appearance', snapshot, appearance, commands: [{ name: 'atelier' }] });
  expect(rows.filter((row: any) => row.reorder === 'panel').slice(0, 3).map((row: any) => row.id)).toEqual(['panel:missing:panel', 'panel:todos', 'panel:agent']);
  expect(rows.find((row: any) => row.id === 'panel:missing:panel').help).toContain('unavailable');
  expect(rows.find((row: any) => row.id === 'segment:metrics').kind).toBe('readonly');
  expect(rows.find((row: any) => row.id === 'sidebar-width').kind).toBe('readonly');
  appearance.panels.push({ id: 'late:panel', title: 'Late panel', available: true, visible: true });
  const updated = buildHubRows({ tab: 'appearance', snapshot, appearance, commands: [] });
  expect(updated.find((row: any) => row.id === 'panel:late:panel').value).toBe(true);
  const helpers = buildHubRows({ tab: 'helpers', snapshot, commands: [{ name: 'helpers' }, { name: 'next' }] });
  expect(helpers.filter((row: any) => row.kind === 'toggle').map((row: any) => row.value)).toEqual([false, true, false]);
  expect(helpers.filter((row: any) => row.kind === 'toggle').every((row: any) => row.scope === 'Session' && row.help.includes('extra') && row.help.includes('reload'))).toBe(true);
});

test('settings hub owners handoffs accept only exact allowlisted commands and never expose credentials', async () => {
  const { resolveHubHandoff, buildHubRows }: any = await loadLocal.import(`${agentDir}/extensions/settings-hub/providers.ts`);
  const commands = [{ name: 'atelier' }, { name: 'permissions' }, { name: 'lens-widget-toggle' }, { name: 'arbitrary' }];
  for (const command of ['/settings', '/model', '/login', '/logout', '/atelier display', '/permissions', '/lens-widget-toggle']) expect(resolveHubHandoff(command, commands)).toBe(command);
  for (const command of ['/feedback', '/arbitrary', '/atelier disable', '/helpers next on', '/settings\n/permissions', ' /settings']) expect(resolveHubHandoff(command, commands)).toBeUndefined();
  const rows = buildHubRows({ tab: 'models', snapshot: { general: { quietStartup: false, collapseChangelog: true }, appearance: null, helpers: null }, commands,
    model: { id: 'current-model', provider: 'current-provider', thinkingLevel: 'medium', apiKey: 'DO-NOT-EXPOSE-CREDENTIALS' } });
  expect(JSON.stringify(rows)).not.toContain('DO-NOT-EXPOSE');
  expect(rows.some((row: any) => row.kind === 'readonly' && row.value === 'current-model')).toBe(true);
  const tools = buildHubRows({ tab: 'tools', snapshot: { general: { quietStartup: false, collapseChangelog: true }, appearance: null, helpers: null }, commands });
  expect(tools.some((row: any) => row.command === '/lens-widget-toggle')).toBe(true);
  expect(tools.some((row: any) => row.command === '/lens-toggle')).toBe(false);
  expect(tools.every((row: any) => row.kind === 'handoff' || row.kind === 'readonly')).toBe(true);
});

test('settings hub owners discovery rejects malformed and retired capabilities without fallback stores', async () => {
  const { discoverSettingsOwners }: any = await loadLocal.import(`${agentDir}/extensions/settings-hub/providers.ts`);
  const events = sdk.createEventBus();
  let candidate: any = { isCurrent: () => true, read: null };
  events.on('local-settings-hub:helpers:v1', (query: any) => { query.result = candidate; });
  expect(discoverSettingsOwners(events, 's')).toEqual({ appearance: undefined, helpers: undefined });
  candidate = { isCurrent: () => false, read() {}, apply() {} };
  expect(discoverSettingsOwners(events, 's').helpers).toBeUndefined();
  candidate = { isCurrent: () => { throw new Error('retired'); }, read() {}, apply() {} };
  expect(discoverSettingsOwners(events, 's').helpers).toBeUndefined();
});
