import { test, expect } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { agentDir, runtimeNodeModules, sdk, tui, loadLocal } from './preload.ts';
const config: any = await loadLocal.import(`${agentDir}/extensions/atelier/src/config.ts`);
const { AtelierRuntime }: any = await loadLocal.import(`${agentDir}/extensions/atelier/src/state.ts`);
const { createSettingsWorkspace }: any = await loadLocal.import(`${agentDir}/extensions/atelier/src/settings-workspace.ts`);
const { createSplitPaneController }: any = await loadLocal.import(`${agentDir}/extensions/atelier/src/split-pane.ts`);
const diagnostics: any = await loadLocal.import(`${agentDir}/extensions/atelier/src/diagnostics-widget.ts`);
const todo: any = await loadLocal.import(`${agentDir}/extensions/todo/sidebar.ts`);
const { getThemeByName } = await import(`${runtimeNodeModules}/@earendil-works/pi-coding-agent/dist/modes/interactive/theme/theme.js`);
const theme = getThemeByName('dark');
function workspace(user: any = {}, persist = async (_patch: any) => {}) {
  const loaded = config.resolveConfig({ user });
  const runtime = new AtelierRuntime({ pi: { events: sdk.createEventBus() }, ctx: { isProjectTrusted: () => false },
    config: loaded.config, displayLayers: loaded.displayLayers, displayProvenance: loaded.displayProvenance,
    enabled: false, autoCompact: null, requestRender() {} });
  const saved: any[] = [];
  const view = createSettingsWorkspace({
    getDisplaySettings: () => runtime.getDisplaySettings(), getDisplayProvenance: () => runtime.getDisplayProvenance(),
    getSessionDisplayOverride: () => runtime.getSessionDisplayOverride(), replaceSessionDisplayOverride: (value: any) => runtime.replaceSessionDisplayOverride(value),
    clearSessionDisplayOverride: () => runtime.clearSessionDisplayOverride(), getRenderConfig: () => runtime.getConfig(),
    getSidebarPanelSettings: () => runtime.getConfig().sidebarPanelLayout.map((entry: any) => ({ ...entry, title: entry.id, available: true })),
    persistUserDisplayPatch: async (patch: any) => { await persist(patch); saved.push(structuredClone(patch)); }, applySavedUserDisplayPatch: (patch: any) => runtime.applySavedUserDisplayPatch(patch),
    theme, colorEnabled: false, requestWorkspaceRender() {}, requestLiveRender() {}, close() {},
  });
  const focus = (label: string) => {
    for (let i = 0; i < 100; i++) view.handleInput('\u001b[A');
    for (let i = 0; i < 100; i++) {
      if (tui.stripTerminalSequences(view.render(140).join('\n')).split('\n').some((line: string) => line.includes('›') && line.includes(label))) return;
      view.handleInput('\u001b[B');
    }
    throw new Error('Settings row missing: ' + label);
  };
  return { runtime, view, saved, focus, save: async () => { view.handleInput('S'); await Promise.resolve(); await Promise.resolve(); } };
}

test('failed placement Save keeps live values unchanged and retains the draft for retry', async () => {
  let fail = true;
  const f = workspace({}, async () => { if (fail) throw new Error('disk full'); });
  try {
    f.focus('TODOs inline fallback'); f.view.handleInput('\r');
    f.focus('Diagnostics inline fallback'); f.view.handleInput('\r');
    await f.save();
    expect(f.runtime.getConfig().showInlineTodos).toBe(true);
    expect(f.runtime.getConfig().showInlineDiagnostics).toBe(true);
    expect(tui.stripTerminalSequences(f.view.render(140).join('\n'))).toContain('Save failed: disk full');
    fail = false; await f.save();
    expect(f.runtime.getConfig().showInlineTodos).toBe(false);
    expect(f.runtime.getConfig().showInlineDiagnostics).toBe(false);
  } finally { f.runtime.dispose(); }
});

test('fallback defaults stay on, explicit User off survives project/session layers and persistence', async () => {
  expect(config.DEFAULT_CONFIG.showInlineTodos).toBe(true); expect(config.DEFAULT_CONFIG.showInlineDiagnostics).toBe(true);
  const loaded = config.resolveConfig({ user: { showInlineTodos: false, showInlineDiagnostics: false },
    project: { showInlineTodos: true, showInlineDiagnostics: true }, session: { showInlineTodos: true, showInlineDiagnostics: true } });
  expect(loaded.config.showInlineTodos).toBe(false); expect(loaded.config.showInlineDiagnostics).toBe(false);
  const invalid = config.resolveConfig({ user: { showInlineTodos: 'false', showInlineDiagnostics: 0 } });
  expect(invalid.config.showInlineTodos).toBe(true); expect(invalid.warnings.join('\n')).toContain('showInlineTodos must be boolean');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-placement-config-'));
  try {
    const file = path.join(dir, 'config.json'); fs.writeFileSync(file, JSON.stringify({ unrelated: 'keep' }));
    await config.saveUserConfigPatch(file, { showInlineTodos: false, showInlineDiagnostics: false });
    const persisted = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(persisted.unrelated).toBe('keep'); expect(config.resolveConfig({ user: persisted }).config.showInlineDiagnostics).toBe(false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('fallback editor toggles independently, saves through the real runtime and supports undo/default', async () => {
  const f = workspace();
  try {
    f.focus('TODOs inline fallback'); f.view.handleInput('\r');
    expect(f.runtime.getConfig().showInlineTodos).toBe(true); // draft until Save
    f.focus('Diagnostics inline fallback'); f.view.handleInput('\r'); await f.save();
    expect(f.saved[0]).toMatchObject({ showInlineTodos: false, showInlineDiagnostics: false });
    expect(f.runtime.getConfig().showInlineTodos).toBe(false); expect(f.runtime.getConfig().showInlineDiagnostics).toBe(false);
    f.focus('TODOs inline fallback'); f.view.handleInput('\r'); f.view.handleInput('U'); await f.save();
    expect(f.runtime.getConfig().showInlineTodos).toBe(false);
    f.view.handleInput('D'); await f.save();
    expect(f.runtime.getConfig().showInlineTodos).toBe(true); expect(f.runtime.getConfig().showInlineDiagnostics).toBe(true);
    for (const width of [1, 8, 40, 140]) for (const line of f.view.render(width)) expect(tui.visibleWidth(line)).toBeLessThanOrEqual(width);
  } finally { f.runtime.dispose(); }
});

test('every sidebar panel can stay off through normalization and the settings Save path', async () => {
  const allOff = config.DEFAULT_CONFIG.sidebarPanelLayout.map((entry: any) => ({ ...entry, visible: false }));
  expect(config.resolveConfig({ user: { sidebarPanelLayout: allOff } }).config.sidebarPanelLayout.every((entry: any) => !entry.visible)).toBe(true);
  const f = workspace({ sidebarPanelLayout: allOff.map((entry: any) => ({ ...entry, visible: entry.id === 'agent' })) });
  try {
    f.focus('agent'); f.view.handleInput('\r'); await f.save();
    expect(f.saved).toHaveLength(1); expect(f.saved[0].sidebarPanelLayout.every((entry: any) => !entry.visible)).toBe(true);
  } finally { f.runtime.dispose(); }
});

test('an empty rail releases its width and restores the preferred width when content is enabled', async () => {
  let content = false, mainWidth = 0;
  const { TuiMainScreen } = await import(`${runtimeNodeModules}/@earendil-works/pi-tui/dist/tui-main-screen.js`);
  const terminal: any = { rows: 40, columns: 180, write() {}, showCursor() {}, hideCursor() {} };
  const host: any = new TuiMainScreen(terminal); host.requestRender = () => {};
  host.addChild({ render: (width: number) => { mainWidth = width; return ['main']; }, invalidate() {} });
  const split = createSplitPaneController({ hasContent: () => content });
  try {
    split.attach(host); split.show(); host.render(180);
    expect(split.getStatus().presentation).toBe('off'); expect(mainWidth).toBe(180);
    content = true; split.requestRender(); host.render(180);
    expect(split.getStatus().presentation).toBe('shown'); expect(mainWidth).toBe(136);
    content = false; terminal.columns = 80; split.requestRender(); host.render(80); expect(mainWidth).toBe(80);
    terminal.columns = 180; split.requestRender(); host.render(180); expect(split.getStatus().presentation).toBe('off'); expect(mainWidth).toBe(180);
    content = true; split.requestRender(); host.render(180); expect(split.getSidebarWidth()).toBe(44); expect(mainWidth).toBe(136);
  } finally { split.dispose(); }
});

test('TODO fallback remains independently off when its sidebar is hidden or narrow', () => {
  expect(todo.todoInlineHidden).toBeFunction();
  const bus = sdk.createEventBus(); let sidebar = false, inline = false;
  bus.on(todo.TODO_SIDEBAR_EVENT, (query: any) => { if (query.sessionId === 'owner') { query.visible = sidebar; query.inlineEnabled = inline; } });
  expect(todo.todoInlineHidden(bus, 'owner')).toBe(true);
  inline = true; expect(todo.todoInlineHidden(bus, 'owner')).toBe(false);
  sidebar = true; expect(todo.todoInlineHidden(bus, 'owner')).toBe(true);
  inline = false; expect(todo.todoInlineHidden(bus, 'owner')).toBe(true);
  expect(todo.todoInlineHidden(bus, 'foreign')).toBe(false);
});

test('original diagnostic renderer obeys independent inline permission and stale leases still fall back', () => {
  const bus = sdk.createEventBus(); let sidebar = false, inline = false;
  const host = diagnostics.createDiagnosticsWidgetHost({ events: bus, sessionId: 'owner', isActive: () => true,
    isSidebarVisible: () => sidebar, isInlineEnabled: () => inline, setAvailable: () => true, requestRender() {} });
  const routed = diagnostics.routeDiagnosticsWidget(bus, 'owner', { render: () => ['original diagnostic'], invalidate() {} });
  try {
    expect(routed.render(80)).toEqual([]);
    inline = true; expect(routed.render(80)).toEqual(['original diagnostic']);
    sidebar = true; expect(routed.render(80)).toEqual([]);
    inline = false; expect(host.getRows('lens:diagnostics', 80)).toEqual(['original diagnostic']);
    sidebar = false; expect(routed.render(80)).toEqual([]);
    host.dispose(); expect(routed.render(80)).toEqual(['original diagnostic']);
  } finally { routed.dispose(); host.dispose(); }
});
