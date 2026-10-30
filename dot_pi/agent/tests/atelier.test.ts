import { test, expect } from 'bun:test';
import fs from 'node:fs';
import { agentDir, runtimeNodeModules, sdk, tui } from './preload.ts';
const { createJiti } = await import(`${runtimeNodeModules}/jiti/lib/jiti.mjs`);
const jiti = createJiti(import.meta.url, { alias: {
  '@earendil-works/pi-coding-agent': `${runtimeNodeModules}/@earendil-works/pi-coding-agent/dist/index.js`,
  '@earendil-works/pi-tui': `${runtimeNodeModules}/@earendil-works/pi-tui/dist/index.js`,
} });
const { resolveConfig } = await jiti.import(`${agentDir}/extensions/atelier/src/config.ts`);
const { renderFooterLine } = await jiti.import(`${agentDir}/extensions/atelier/src/footer.ts`);
const { AtelierEditor } = await jiti.import(`${agentDir}/extensions/atelier/src/editor.ts`);
const { createSplitPaneController } = await jiti.import(`${agentDir}/extensions/atelier/src/split-pane.ts`);

const theme: any = { fg: (_: string, text: string) => text, bold: (text: string) => text,
  borderColor: (text: string) => text, selectList: {} };
const keys: any = { matches: () => false, getKeys: () => [] };
const config = resolveConfig({ user: JSON.parse(fs.readFileSync(`${agentDir}/pi-atelier.json`, 'utf8')) });
const state: any = {
  activity: 'ready', modelId: 'gpt-5.5', provider: 'openai', thinkingLevel: 'medium',
  workspaceLabel: 'ano', branch: 'main', dirty: true,
  extensionStatuses: ['destructive', 'Prompt waiting · send or clear your draft', 'LSP inactive'],
  metrics: { usageAvailable: true, costAvailable: true, input: 324000, output: 15000,
    cacheRead: 5900000, cacheWrite: 0, cacheHitPercent: 98.8, cost: 5.041,
    subscription: true, contextTokens: 100000, contextWindow: 1000000, contextPercent: 10, autoCompact: true },
};

test('configured Atelier owner is local and npm footer is inactive', async () => {
  const settings = JSON.parse(fs.readFileSync(`${agentDir}/settings.json`, 'utf8'));
  const npm = settings.packages.find((entry: any) => entry === 'npm:pi-atelier' || entry.source === 'npm:pi-atelier');
  expect(npm.extensions).toEqual([]);
  const loaded = await sdk.discoverAndLoadExtensions([`${agentDir}/extensions/atelier/index.ts`], '/tmp', '/tmp/pi-local-atelier-loader');
  expect(loaded.errors).toEqual([]);
  expect(loaded.extensions).toHaveLength(1);
  expect(loaded.extensions[0]!.commands.has('atelier')).toBe(true);
});

test('Atelier rail fits 1–240 columns and framed composer fits 8–240 columns', () => {
  expect(config.warnings).toEqual([]);
  expect(config.config.showSidebarOnStartup).toBe(true);
  expect(config.config.sidebarPanelLayout.filter((panel: any) => panel.visible).map((panel: any) => panel.id)).toEqual([
    'agent', 'activity', 'alerts', 'todos', 'context', 'workspace', 'usage', 'subagents', 'tools',
  ]);
  const host: any = { requestRender() {}, terminal: { rows: 40, columns: 120 } };
  const editor = new AtelierEditor(host, theme, keys);
  editor.setText('A draft with wide text: 日本語 and emoji 🌿');
  editor.renderStatusLine = (width: number) => renderFooterLine(state, config.config, theme, width, { colorEnabled: false, surface: 'header' });
  for (let width = 1; width <= 240; width++) {
    const line = renderFooterLine(state, config.config, theme, width, { colorEnabled: false });
    expect(tui.visibleWidth(line)).toBeLessThanOrEqual(width);
    // Pi's base editor cannot wrap a wide glyph into a single column.
    if (width >= 8) for (const row of editor.render(width)) expect(tui.visibleWidth(row)).toBeLessThanOrEqual(width);
  }
  expect(editor.getText()).toContain('日本語');
  const wide = renderFooterLine(state, config.config, theme, 240, { colorEnabled: false });
  expect(wide).toContain('gpt-5.5');
  expect(wide).toContain('destructive');
  expect(wide).toContain('10.0%');
});

test('sidebar collapses when narrow and returns without losing its preferred width', () => {
  const terminal = { rows: 40, columns: 160, write() {} };
  const host: any = { terminal, requestRender() {}, render: () => [], showOverlay() {}, hideOverlay() {} };
  const split = createSplitPaneController();
  try {
    split.attach(host); split.show();
    expect(split.getStatus().presentation).toBe('shown');
    terminal.columns = 80;
    expect(split.getStatus().presentation).toBe('too-narrow');
    terminal.columns = 160;
    expect(split.getStatus().presentation).toBe('shown');
    expect(split.getSidebarWidth()).toBe(44);
    split.setMode('auto');
    terminal.columns = 100;
    expect(split.getStatus().presentation).toBe('auto-collapsed');
    terminal.columns = 160;
    expect(split.getStatus().presentation).toBe('shown');
    split.hide(); terminal.columns = 240;
    expect(split.getStatus().presentation).toBe('off');
  } finally { split.dispose(); }
});

test('installed queue extension composes around Atelier without losing draft or submit behavior', async () => {
  const loaded = await sdk.discoverAndLoadExtensions([`${agentDir}/npm/node_modules/pi-queue-steer-factory/index.ts`], '/tmp', '/tmp/pi-atelier-loader-only');
  expect(loaded.errors).toEqual([]);
  const extension = loaded.extensions[0]!;
  const terminal = { rows: 40, columns: 120 };
  const host: any = { terminal, requestRender() {} };
  let factory: any = (t: any, th: any, k: any) => new AtelierEditor(t, th, k);
  let editor: any = factory(host, theme, keys);
  const sent: string[] = [];
  editor.setText('keep this draft');
  const ctx: any = {
    mode: 'tui', hasUI: true, cwd: '/tmp', isIdle: () => true, isProjectTrusted: () => false,
    sessionManager: sdk.SessionManager.inMemory('/tmp'),
    ui: { getEditorComponent: () => factory, getEditorText: () => editor.getText(),
      setEditorText: (text: string) => editor.setText(text),
      setEditorComponent: (next: any) => {
        const draft = editor.getText(); factory = next;
        editor = next?.(host, theme, keys) ?? new sdk.CustomEditor(host, theme, keys);
        editor.setText(draft);
        editor.onSubmit = (text: string) => { sent.push(text); editor.setText(''); };
      },
      setWidget() {}, setStatus() {}, notify() {} },
  };
  const emit = async (name: string, event: any = {}) => {
    for (const handler of extension.handlers.get(name) ?? []) await handler(event, ctx);
  };
  try {
    await emit('session_start', { reason: 'startup' });
    await new Promise<void>(resolve => setTimeout(resolve, 10));
    expect(editor).toBeInstanceOf(AtelierEditor);
    expect(editor.getText()).toBe('keep this draft');
    expect(editor.render(80).join('\n')).toContain('╭');
    editor.handleInput('\r');
    expect(sent).toEqual(['keep this draft']);
    expect(editor.getText()).toBe('');
    await emit('agent_start');
    await new Promise<void>(resolve => setTimeout(resolve, 10));
    expect(editor).toBeInstanceOf(AtelierEditor);
  } finally { await emit('session_shutdown'); }
});
