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
const plain = (component: any, width = 44) => tui.stripTerminalSequences(component.render(width).join('\n'));
function fixture(canRenderImages?: () => boolean) {
  expect(typeof sidebar.createSidebarPanelViewState).toBe('function');
  const view = sidebar.createSidebarPanelViewState();
  let height = 80;
  const snapshot = sidebar.buildSidebarSnapshot({
    state: { ...createInertAtelierState(true), activity: 'working' }, cwd: '/tmp', branchEntryCount: 0,
    activeToolCount: 2, availableToolCount: 2, activeToolNames: ['read', 'rename-tool'],
    todos: [{ id: 1, text: 'active work', status: 'in_progress' }, { id: 2, text: 'pending work', status: 'pending' }, { id: 3, text: 'completed work', status: 'completed' }],
    runActivity: { ...EMPTY_RUN_ACTIVITY, phase: 'running', activeTools: [
      { id: 'a', name: 'read', summary: 'first active', startedAt: 1, status: 'running' },
      { id: 'b', name: 'write', summary: 'second active', startedAt: 2, status: 'running' },
    ] },
  });
  const config = { ...DEFAULT_CONFIG, showSidebarToolNames: false,
    sidebarPanelLayout: ['agent', 'activity', 'todos', 'tools'].map(id => ({ id, visible: true })) };
  const component = sidebar.createSidebarComponent({ getSnapshot: () => snapshot, getConfig: () => config,
    getHeight: () => height, theme, colorEnabled: false, panelView: view, canRenderImages, requestRender() {} });
  const click = (id: string) => {
    component.render(44);
    const panel = view.panels.find((p: any) => p.id === id);
    expect(panel).toBeDefined();
    const result = component.handleMouse({ type: 'click', button: 'left', x: 5, y: panel.header,
      screenX: 5, screenY: panel.header, width: 44, height, shift: false, ctrl: false, alt: false });
    expect(result?.handled).toBe(true);
    expect(result?.focus).not.toBe(true);
  };
  return { view, snapshot, config, component, click, setHeight: (n: number) => { height = n; } };
}

test('sidebar panel headers independently expand details and return to compact summaries without requesting editor focus', () => {
  const f = fixture();
  expect(plain(f.component)).toContain('pending work');
  f.click('todos');
  expect(plain(f.component)).toContain('pending work');
  expect(plain(f.component)).toContain('completed work');
  f.click('tools');
  expect(plain(f.component)).toContain('rename-tool');
  f.click('todos');
  const text = plain(f.component);
  expect(text).toContain('TODOS');
  expect(text).toContain('active work');
  expect(text).toContain('pending work');
  expect(text).not.toContain('completed work');
  expect(text).toContain('rename-tool');
});

test('collapsed usage restores its compact data and complete frame after expansion', () => {
  const f = fixture();
  f.config.sidebarPanelLayout = [{ id: 'usage', visible: true }];
  f.snapshot.metrics = { ...f.snapshot.metrics, usageAvailable: true, costAvailable: true,
    input: 740200, output: 40000, cacheRead: 27000000, cacheWrite: 0, cacheHitPercent: 99.6, cost: 4.59 };
  f.click('usage');
  f.click('usage');
  const text = plain(f.component);
  for (const label of ['Input', 'Output', 'Cache read', 'Cache hit', 'Cost']) expect(text).toContain(label);
  expect(text).toContain('╰');
  expect(text).toContain('╯');
  expect(f.view.panels[0].bodyRows).toBe(5);
});

test('compact workspace retains its natural summary height instead of clipping it to a fixed body size', () => {
  const f = fixture();
  f.config.sidebarPanelLayout = [{ id: 'workspace', visible: true }];
  f.snapshot.branch = 'main';
  f.view.active = true; f.view.collapsed.add('workspace');
  const text = plain(f.component);
  expect(text).toContain('Storage');
  expect(text).toContain('╰');
  expect(f.view.panels[0].bodyRows).toBeGreaterThan(5);
});

test('compact sidebar todos show two ongoing/pending rows while expanded includes retained completed work', () => {
  const f = fixture();
  f.snapshot.todos = [{ id: 1, text: 'done earlier', status: 'completed' },
    { id: 2, text: 'waiting first', status: 'pending' }, { id: 3, text: 'ongoing priority', status: 'in_progress' },
    { id: 4, text: 'waiting extra', status: 'pending' }];
  f.config.sidebarPanelLayout = [{ id: 'todos', visible: true }];
  const compact = plain(f.component);
  expect(compact).toContain('ongoing priority');
  expect(compact).toContain('waiting first');
  expect(compact).not.toContain('waiting extra');
  expect(compact).not.toContain('done earlier');
  f.click('todos');
  expect(plain(f.component)).toContain('done earlier');
  expect(plain(f.component)).toContain('waiting extra');
  f.click('todos');
  expect(plain(f.component)).toContain('ongoing priority');
  expect(plain(f.component)).not.toContain('waiting extra');
});

test('expanded activity reveals all retained active tool rows', () => {
  const f = fixture();
  expect(plain(f.component)).not.toContain('first active');
  f.click('activity');
  expect(plain(f.component)).toContain('first active');
  expect(plain(f.component)).toContain('second active');
});

test('sidebar panel keyboard selection and scrolling clamp after resize and data removal', () => {
  const f = fixture();
  f.setHeight(24);
  f.snapshot.todos = Array.from({ length: 40 }, (_, i) => ({ id: i + 1, text: `task-${i + 1} 日本語`, status: 'pending' }));
  f.view.keyboard = true; f.view.active = true; f.view.selected = 'todos';
  f.component.render(44); f.component.handleInput('\r');
  f.component.render(44); f.component.handleInput('\x1b[6~');
  expect(f.view.offsets.get('todos')).toBeGreaterThan(0);
  for (const height of [8, 12, 24, 40, 120]) for (const width of [28, 36, 44, 60, 72]) {
    f.setHeight(height);
    const lines = f.component.render(width);
    expect(lines.length).toBeLessThanOrEqual(height);
    for (const line of lines) expect(tui.visibleWidth(line)).toBeLessThanOrEqual(width);
  }
  f.snapshot.todos = [{ id: 1, text: 'only task', status: 'pending' }];
  f.component.render(44);
  expect(f.view.offsets.get('todos') ?? 0).toBe(0);
  f.component.handleInput('\x1b');
  expect(f.view.keyboard).toBe(false);
});

test('sidebar panel contributions wrap, scroll, disappear and leave selectable folded headers', () => {
  const f = fixture();
  f.snapshot.sidebarPanels = [{ id: 'test:detail', title: 'External detail', source: 'test', rows: [
    { text: '日本語🌿 long contribution '.repeat(10) }, { text: 'LAST CONTRIBUTED ROW' },
  ] }];
  f.config.sidebarPanelLayout.push({ id: 'test:detail', visible: true });
  f.click('test:detail');
  expect(plain(f.component)).toContain('EXTERNAL DETAIL');
  f.view.offsets.set('test:detail', 1000);
  expect(plain(f.component)).toContain('LAST CONTRIBUTED ROW');
  expect(f.view.offsets.get('test:detail')).toBeLessThan(1000);
  f.snapshot.sidebarPanels = [];
  f.component.render(44);
  expect(f.view.ids).not.toContain('test:detail');
  expect(f.view.offsets.has('test:detail')).toBe(false);
  expect(f.view.selected).toBe('agent');
  f.view.active = true;
  for (const id of f.view.ids) { f.view.expanded.delete(id); f.view.collapsed.add(id); }
  const folded = plain(f.component);
  for (const title of ['AGENT', 'ACTIVITY', 'TODOS', 'TOOLS']) expect(folded).toContain(title);
  expect(folded).toContain('active work');
  f.view.keyboard = true;
  for (let i = 0; i < 12; i++) { f.component.handleInput('\x1b[B'); f.component.render(44); }
  expect(f.view.selected).toBe('tools');
  f.component.handleInput(' ');
  expect(plain(f.component)).toContain('rename-tool');
});

test('sidebar panel wheel scrolls in place but modified mouse and selection gestures pass through', () => {
  const f = fixture();
  f.setHeight(24);
  f.snapshot.todos = Array.from({ length: 40 }, (_, i) => ({ id: i + 1, text: `task-${i + 1}`, status: 'pending' }));
  f.click('todos');
  f.component.render(44);
  const panel = f.view.panels.find((p: any) => p.id === 'todos');
  const event = { type: 'wheel', button: 'none', x: 5, y: panel.bodyTop, screenX: 5, screenY: panel.bodyTop,
    width: 44, height: 24, shift: false, ctrl: false, alt: false, wheelDelta: 3 };
  for (const modifier of ['shift', 'ctrl', 'alt']) expect(f.component.handleMouse({ ...event, [modifier]: true })).toBeUndefined();
  expect(f.view.offsets.get('todos')).toBe(0);
  expect(f.component.handleMouse(event)?.handled).toBe(true);
  expect(f.view.offsets.get('todos')).toBe(3);
  expect(f.component.handleMouse({ ...event, type: 'drag', button: 'left' })).toBeUndefined();
  expect(f.component.handleMouse({ ...event, x: 0 })).toBeUndefined();
  expect(f.view.keyboard).toBe(false);
});

test('sidebar panel native Kitty graph survives full visibility and falls back to text at clipped edges', () => {
  const previous = { ...tui.getCapabilities() };
  try {
    tui.setCapabilities({ ...previous, images: 'kitty' });
    const f = fixture(() => true);
    f.config.sidebarPanelLayout = [{ id: 'subagents', visible: true }];
    f.snapshot.subagentUsage = { runs: [], unavailable: 0, pending: 1, limited: false, historyUnavailable: 0,
      costHistory: [{ id: 'run-1', agent: 'worker', startedAt: 0, points: [{ at: 0, cost: 0 }, { at: 1000, cost: 0.1 }] }] };
    f.view.active = true; f.view.expanded.add('subagents');
    const full = f.component.render(44).join('\n');
    expect(full).toContain('\x1b_G');
    expect(f.view.graphicsClipped).toBe(false);
    f.setHeight(8);
    const bottomClipped = f.component.render(44).join('\n');
    expect(f.view.graphicsClipped).toBe(true);
    expect(bottomClipped).not.toContain('\x1b_G');
    f.setHeight(80); f.view.offsets.set('subagents', 3);
    // A body window must actually be scrollable to exercise its top boundary.
    f.setHeight(10);
    const topClipped = f.component.render(44).join('\n');
    expect(f.view.graphicsClipped).toBe(true);
    expect(topClipped).not.toContain('\x1b_G');
    f.setHeight(80); f.view.offsets.set('subagents', 0);
    expect(f.component.render(44).join('\n')).toContain('\x1b_G');
    tui.setCapabilities({ ...previous, images: null });
    const fallback = f.component.render(44).join('\n');
    expect(fallback).not.toContain('\x1b_G');
    expect(fallback).toContain('Cost per agent');
    expect(fallback).toContain('worker');
  } finally { tui.setCapabilities(previous); }
});

test('sidebar panel navigation releases input and leases on narrowing, hide and repeated real TUI lifecycles', async () => {
  const { TuiAltScreen } = await import(`${runtimeNodeModules}/@earendil-works/pi-tui/dist/tui-alt-screen.js`);
  const { TuiMainScreen } = await import(`${runtimeNodeModules}/@earendil-works/pi-tui/dist/tui-main-screen.js`);
  for (const Host of [TuiMainScreen, TuiAltScreen]) {
    const writes: string[] = [];
    const terminal: any = { rows: 40, columns: 180, write: (data: string) => writes.push(data), showCursor() {}, hideCursor() {} };
    const host: any = new Host(terminal);
    host.requestRender = () => {};
    const original = { render: () => ['COMPOSER DRAFT'], invalidate() {} };
    if (host.mode === 'fullscreen') host.setLayoutRoot(original);
    const inputs = new Set<(data: string) => any>();
    const leases: boolean[] = [];
    const errors: unknown[] = [];
    const f = fixture();
    let component: any;
    const ctx: any = { mode: 'tui', hasUI: true, cwd: '/tmp', ui: {
      onTerminalInput: (fn: any) => { inputs.add(fn); return () => inputs.delete(fn); },
      custom: (factory: any, options: any) => new Promise(resolve => {
        component = factory(host, theme, {}, () => { handle.hide(); resolve(undefined); });
        const handle = host.showOverlay(component, options.overlayOptions());
        expect(typeof handle.getBounds).toBe('function');
        handle.getBounds();
        options.onHandle(handle);
      }),
    } };
    for (let cycle = 0; cycle < 3; cycle++) {
      const controller = sidebar.createSidebarController({ ctx, getSnapshot: () => f.snapshot,
        getConfig: () => f.config, onInteractionChange: (active: boolean) => leases.push(active),
        onError: (error: unknown) => errors.push(error), colorEnabled: false });
      try {
        controller.show();
        controller.focusPanels();
        expect(inputs.size).toBe(1);
        component.render(44);
        expect(leases.at(-1)).toBe(true);
        // Kitty key releases are consumed but must not toggle a panel.
        for (const fn of inputs) fn('\x1b[13;1:3u');
        expect(tui.stripTerminalSequences(component.render(44).join('\n'))).toContain('▸ AGENT');
        if (host.mode === 'fullscreen') expect(host.render(180).join('\n')).toContain('COMPOSER DRAFT');
        terminal.columns = 80;
        expect(controller.getStatus().presentation).toBe('too-narrow');
        await Promise.resolve();
        expect(inputs.size).toBe(0);
        expect(leases.at(-1)).toBe(false);
        terminal.columns = 180;
        controller.focusPanels();
        expect(inputs.size).toBe(1);
        controller.hide();
        expect(inputs.size).toBe(0);
        expect(leases.at(-1)).toBe(false);
        controller.show(); controller.focusPanels();
        controller.dispose(); controller.dispose();
        expect(inputs.size).toBe(0);
        expect(leases.at(-1)).toBe(false);
        if (host.mode === 'fullscreen') expect(host.render(180).join('\n')).toContain('COMPOSER DRAFT');
        component.render(44); // Retired overlays must remain safe to render.
      } finally { controller.dispose(); }
    }
    expect(errors).toEqual([]);
    expect(writes.some(data => data.includes('\x1b[?1002h'))).toBe(false);
  }
});
