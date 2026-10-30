import { test, expect } from 'bun:test';
import { agentDir, loadLocal, tui } from './preload.ts';

async function fixture() {
  const { createSettingsHubView }: any = await loadLocal.import(`${agentDir}/extensions/settings-hub/view.ts`);
  const { createHubState }: any = await loadLocal.import(`${agentDir}/extensions/settings-hub/state.ts`);
  const initial = { general: { quietStartup: false, collapseChangelog: true }, appearance: null, helpers: null };
  const state = createHubState(initial, initial), viewport = { width: 160, height: 40 }, edits: any[] = [];
  const rows = [
    { id: 'preset', label: 'Display preset', value: 'editorial', group: 'Display', scope: 'User', kind: 'choice', choices: [{ value: 'editorial', label: 'editorial' }, { value: 'minimal', label: 'minimal' }], help: 'Preview the display preset.' },
    { id: 'density', label: 'Density', value: 'comfortable', group: 'Display', scope: 'User', kind: 'choice', help: 'Preview the density.' },
    ...Array.from({ length: 28 }, (_, i) => ({ id: `segment:${i}`, label: `Footer · segment-${i}`, value: true, group: 'Footer', scope: 'User', kind: 'toggle', help: `Footer segment ${i} help.` })),
    { id: 'panel:test', label: 'Panel · Test panel', value: true, group: 'Sidebar panels', scope: 'User', kind: 'toggle', help: 'Preview the test panel.' },
  ];
  const view = createSettingsHubView({ state, getViewport: () => viewport,
    getTheme: () => ({ fg: (_c: string, s: string) => s, bold: (s: string) => s, bg: (_c: string, s: string) => `\x1b[44m${s}\x1b[49m`, underline: (s: string) => `\x1b[4m${s}\x1b[24m` }),
    getRows: () => rows, requestRender() {}, isSaving: () => false,
    onChange: (row: any, value: any) => edits.push([row.id, value]), onReorder() {}, onAction() {} });
  const render = (): string[] => view.render(viewport.width).map((line: string) => tui.stripTerminalSequences(line));
  const click = (x: number, y: number, type = 'click', wheelDelta?: number) => view.handleMouse({ type, button: type === 'wheel' ? 'none' : 'left', x, y, screenX: x, screenY: y, width: viewport.width, height: viewport.height, shift: false, alt: false, ctrl: false, wheelDelta });
  return { state, viewport, view, edits, render, click };
}

test('OMP layout frames grouped aligned values with section sidebar and contextual help below the list', async () => {
  const f = await fixture(), lines = f.render();
  expect(lines[0]).toContain('Settings'); expect(lines[0].startsWith('┌')).toBe(true);
  expect(lines.at(-1)?.startsWith('└')).toBe(true);
  const preset = lines.find(line => line.includes('Display preset'))!, density = lines.find(line => line.includes('Density'))!;
  expect(preset.indexOf('editorial')).toBe(density.indexOf('comfortable'));
  expect(preset).not.toContain('Display preset:');
  const section = lines.findIndex(line => line.includes('Sidebar panels'));
  expect(section).toBeGreaterThan(2); expect(lines[section].indexOf('Sidebar panels')).toBeLessThan(26);
  const help = lines.findIndex(line => line.includes('Preview the display preset.'));
  expect(help).toBeGreaterThan(28);
  expect(lines.slice(3, 27).some(line => line.includes('HELP'))).toBe(false);
  expect(lines.join('\n')).not.toContain('Filter settings');
  expect(f.view.render(160).join('\n')).toContain('\x1b[44m');
  expect(f.view.render(160).join('\n')).toContain('\x1b[4m');
});

test('OMP section clicks and Ctrl group jumps reveal the selected group without editing', async () => {
  const f = await fixture(); let lines = f.render();
  const y = lines.findIndex(line => line.includes('Sidebar panels'));
  f.click(5, y); lines = f.render();
  expect(f.state.focus.general).toBe('panel:test'); expect(lines.some(line => line.includes('Test panel'))).toBe(true);
  expect(lines.join('\n')).toContain('Preview the test panel.'); expect(f.edits).toEqual([]);
  f.view.handleInput('\x1b[1;5A'); f.render(); expect(f.state.focus.general).toBe('segment:0');
  f.view.handleInput('\x1b[1;5A'); f.render(); expect(f.state.focus.general).toBe('preset');
  f.view.handleInput('\x1b[1;5B'); f.render(); expect(f.state.focus.general).toBe('segment:0'); expect(f.edits).toEqual([]);
});

test('OMP narrow section jump bar and revealed native search keep correct row hit geometry', async () => {
  const f = await fixture(); f.viewport.width = 80; f.viewport.height = 24;
  let lines = f.render(); const jumpY = lines.findIndex(line => line.includes('Sidebar panels'));
  expect(jumpY).toBeGreaterThan(1); f.click(lines[jumpY].indexOf('Sidebar panels') + 1, jumpY);
  f.render(); expect(f.state.focus.general).toBe('panel:test'); expect(f.edits).toEqual([]);
  f.view.focused = true; f.view.handleInput('/'); f.view.handleInput('Display preset');
  const raw = f.view.render(80).join('\n'); expect(raw).toContain(tui.CURSOR_MARKER);
  f.view.handleInput('\x1b'); lines = f.render(); const rowY = lines.findIndex(line => line.includes('Display preset') && line.includes('editorial'));
  expect(rowY).toBeGreaterThan(2); f.click(5, rowY); expect(f.edits).toEqual([['preset', 'minimal']]);
});

test('OMP headings do not steal focus and keyboard reveals settings after wheel and resize', async () => {
  const f = await fixture(); f.render();
  f.view.handleInput('\x1b[B'); f.render(); expect(f.state.focus.general).toBe('density');
  f.view.handleInput('\x1b[B'); f.render(); expect(f.state.focus.general).toBe('segment:0');
  const lines = f.render(), rowY = lines.findIndex(line => line.includes('segment-0'));
  f.click(60, rowY, 'wheel', 12); f.render(); expect(f.state.scroll.general).toBeGreaterThan(0);
  f.view.handleInput('\x1b[A'); f.viewport.width = 80;
  expect(f.render().join('\n')).toContain('comfortable'); expect(f.state.focus.general).toBe('density');
  expect(f.edits).toEqual([]);
});

test('OMP owner row groups and labels match the approved preview without changing handoff commands', async () => {
  const { buildHubRows }: any = await loadLocal.import(`${agentDir}/extensions/settings-hub/providers.ts`);
  const snapshot = { general: { quietStartup: false, collapseChangelog: true }, appearance: null, helpers: null };
  const appearance = buildHubRows({ tab: 'appearance', snapshot, commands: [] });
  expect(appearance.find((row: any) => row.id === 'command:/settings')).toMatchObject({ label: 'Theme', group: 'Owner settings', command: '/settings' });
  const models = buildHubRows({ tab: 'models', snapshot, commands: [] });
  expect(models.find((row: any) => row.id === 'credentials').group).toBe('Authentication');
  expect(models.find((row: any) => row.id === 'command:/login')).toMatchObject({ group: 'Authentication', command: '/login' });
});

test('OMP Left and Right category keys retain per-category state without changing settings', async () => {
  const f = await fixture(); f.render(); f.view.handleInput('\x1b[C');
  expect(f.state.tab).toBe('appearance'); f.render(); f.view.handleInput('\x1b[D');
  expect(f.state.tab).toBe('general'); expect(f.edits).toEqual([]);
});
