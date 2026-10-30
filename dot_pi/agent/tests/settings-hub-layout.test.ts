import { test, expect } from 'bun:test';
import { agentDir, loadLocal, tui } from './preload.ts';

test('settings hub layout switches only at the actual component viewport boundary', async () => {
  const { computeHubLayout }: any = await loadLocal.import(`${agentDir}/extensions/settings-hub/layout.ts`);
  for (const [width, height, mode] of [[119,30,'compact'],[120,23,'compact'],[120,24,'split']] as const) {
    const layout = computeHubLayout(width,height); expect(layout.mode).toBe(mode);
    expect(layout.list.height).toBeGreaterThan(0); expect(layout.list.x + layout.list.width).toBeLessThanOrEqual(width);
  }
});

test('settings hub layout bounds Unicode, empty search and every very short viewport', async () => {
  const { createSettingsHubView }: any = await loadLocal.import(`${agentDir}/extensions/settings-hub/view.ts`);
  const { createHubState }: any = await loadLocal.import(`${agentDir}/extensions/settings-hub/state.ts`);
  const initial = { general: { quietStartup: false, collapseChangelog: true }, appearance: null, helpers: null };
  const state = createHubState(initial, initial); let viewport = { width: 80, height: 24 };
  const view = createSettingsHubView({ state, getViewport: () => viewport, getTheme: () => ({ fg: (_c: string,s: string) => s, bold: (s: string) => s }),
    getRows: () => [{ id: 'unicode', label: '長い設定🔧 é '.repeat(30), kind: 'readonly', value: '界'.repeat(200), scope: 'Owner', group: 'test', help: 'Help '.repeat(200) }],
    requestRender() {}, onChange() {}, onReorder() {}, onAction() {}, isSaving: () => false });
  for (const width of [0,1,8,40,80,120,180]) for (const height of [0,1,2,4,8,23,24,40]) {
    viewport = { width, height };
    const lines = view.render(width); expect(lines.length).toBeLessThanOrEqual(height);
    for (const line of lines) expect(tui.visibleWidth(line)).toBeLessThanOrEqual(width);
  }
  viewport = { width: 80, height: 24 }; state.query.general = 'no such setting';
  expect(tui.stripTerminalSequences(view.render(80).join('\n'))).toContain('No matching settings');
});
