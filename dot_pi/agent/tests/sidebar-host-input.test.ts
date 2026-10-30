import { test, expect } from 'bun:test';
import { agentDir, runtimeNodeModules, tui } from './preload.ts';
const { createJiti } = await import(`${runtimeNodeModules}/jiti/lib/jiti.mjs`);
const jiti = createJiti(import.meta.url, { alias: {
  '@earendil-works/pi-coding-agent': `${runtimeNodeModules}/@earendil-works/pi-coding-agent/dist/index.js`,
  '@earendil-works/pi-tui': `${runtimeNodeModules}/@earendil-works/pi-tui/dist/index.js`,
} });
const sidebar = await jiti.import(`${agentDir}/extensions/atelier/src/sidebar.ts`);
const { DEFAULT_CONFIG } = await jiti.import(`${agentDir}/extensions/atelier/src/config.ts`);
const { createInertAtelierState } = await jiti.import(`${agentDir}/extensions/atelier/src/state.ts`);
const { EMPTY_RUN_ACTIVITY } = await jiti.import(`${agentDir}/extensions/atelier/src/run-activity.ts`);
const theme: any = { fg: (_: string, text: string) => text, bold: (text: string) => text };
function fixture() {
  return { config: { ...DEFAULT_CONFIG, sidebarPanelLayout: [{ id: 'todos', visible: true }] },
    snapshot: sidebar.buildSidebarSnapshot({ state: createInertAtelierState(true), cwd: '/tmp', branchEntryCount: 0,
      activeToolCount: 0, availableToolCount: 0,
      todos: Array.from({ length: 40 }, (_, i) => ({ id: i + 1, text: `page-task-${i + 1}`, status: 'pending' })) }) };
}
async function fullscreenHarness(todoCount = 40) {
  const { TuiAltScreen } = await import(`${runtimeNodeModules}/@earendil-works/pi-tui/dist/tui-alt-screen.js`);
  const terminal: any = { rows: 24, columns: 180, write() {}, showCursor() {}, hideCursor() {} };
  const host: any = new TuiAltScreen(terminal, false, undefined, { copyOnSelect: false });
  host.requestRender = () => {};
  host.requestImmediateRender = () => {};
  host.altScreenActive = true; // Run real frame/input routing without starting a physical terminal.
  const transcript = new tui.ScrollView(new tui.Text(Array.from({ length: 100 }, (_, i) => `transcript-${i}`).join('\n'), 0, 0), { primary: true });
  host.setLayoutRoot(transcript);
  const f = fixture();
  f.snapshot.todos = f.snapshot.todos.slice(0, todoCount);
  const ctx: any = { mode: 'tui', hasUI: true, cwd: '/tmp', ui: {
    onTerminalInput: (fn: any) => host.addInputListener(fn),
    custom: (factory: any, options: any) => new Promise(resolve => {
      const component = factory(host, theme, {}, () => { handle.hide(); resolve(undefined); });
      const handle = host.showOverlay(component, options.overlayOptions());
      options.onHandle(handle);
    }),
  } };
  const controller = sidebar.createSidebarController({ ctx, getSnapshot: () => f.snapshot, getConfig: () => f.config, colorEnabled: false });
  controller.show();
  const render = () => { controller.requestRender(); host.doRender(); return tui.stripTerminalSequences(host.getScreenLines().join('\n')); };
  render();
  return { controller, host, transcript, render, input: (data: string) => host.handleTerminalInput(data) };
}

test('fullscreen physical header press/release toggles only clicks and preserves drag and modified selection', async () => {
  const f = await fullscreenHarness(3);
  const press = '\x1b[<0;142;1M', release = '\x1b[<0;142;1m';
  try {
    const focus = f.host.getFocusedComponent();
    expect(f.render()).toContain('page-task-2');
    expect(f.render()).not.toContain('▾ TODOS');
    f.input(press); f.input(release);
    expect(f.render()).toContain('▾ TODOS');
    expect(f.host.getFocusedComponent()).toBe(focus);
    f.input(press); f.input(release);
    expect(f.render()).toContain('page-task-2');
    expect(f.render()).not.toContain('▾ TODOS');
    f.input(press); f.input('\x1b[<32;143;1M'); f.input('\x1b[<0;143;1m');
    expect(f.render()).not.toContain('▾ TODOS');
    f.input('\x1b[<4;142;1M'); f.input('\x1b[<4;142;1m');
    expect(f.render()).not.toContain('▾ TODOS');
  } finally { f.controller.dispose(); }
});

test('fullscreen raw page keys navigate sidebar before transcript and raw wheel still reaches panels', async () => {
  const f = await fullscreenHarness();
  try {
    const before = [...f.host.inputListeners];
    f.controller.focusPanels();
    f.input('\r');
    expect(f.render()).toContain('page-task-1');
    const transcriptTop = f.transcript.scrollTop;
    f.input('\x1b[6~');
    expect(f.render()).toContain('page-task-20');
    expect(f.transcript.scrollTop).toBe(transcriptTop);
    f.input('\x1b[5~');
    expect(f.render()).toContain('page-task-1');
    expect(f.transcript.scrollTop).toBe(transcriptTop);
    f.input('\x1b[<65;142;5M');
    expect(f.render()).toContain('TODOS 2–18/41');
    expect(f.transcript.scrollTop).toBe(transcriptTop);
    f.input('\x1b');
    expect([...f.host.inputListeners]).toEqual(before);
    f.input('\x1b[6~');
    expect(f.transcript.scrollTop).toBeGreaterThan(transcriptTop);
  } finally { f.controller.dispose(); }
});

test('expanded activity and key/value details preserve retained suffixes at narrow widths through paging', () => {
  const f = fixture();
  f.snapshot.runActivity = { ...EMPTY_RUN_ACTIVITY, phase: 'running', activeTools: [
    { id: 'long', name: 'long-tool-name', summary: 'retained-summary-Z9END', startedAt: Date.now(), status: 'running' },
  ] };
  f.snapshot.sidebarPanels = [{ id: 'test:values', title: 'Values', source: 'test', rows: [], keyValues: [
    { label: 'Very long label', value: 'retained-value-prefix-P7END' },
  ] }];
  const view = sidebar.createSidebarPanelViewState();
  view.active = true; view.keyboard = true;
  const component = sidebar.createSidebarComponent({ getSnapshot: () => f.snapshot, getConfig: () => f.config,
    getHeight: () => 10, theme, colorEnabled: false, panelView: view });
  const found: boolean[] = [];
  for (const [id, suffix] of [['activity', 'Z9END'], ['test:values', 'P7END']]) {
    f.config.sidebarPanelLayout = [{ id, visible: true }];
    view.selected = id; view.expanded.add(id); view.scroll = 0;
    let seen = '';
    for (let page = 0; page < 6; page++) {
      seen += tui.stripTerminalSequences(component.render(28).join('\n')).replace(/[\s│╭╮╰╯─]/g, '');
      component.handleInput('\x1b[6~');
    }
    found.push(seen.includes(suffix));
  }
  expect(found).toEqual([true, true]);
});
