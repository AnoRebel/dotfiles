import { test, expect, afterEach } from 'bun:test';
import fs from 'node:fs';
import { agentDir, runtimeNodeModules, sdk, tui } from './preload.ts';
const { createJiti } = await import(`${runtimeNodeModules}/jiti/lib/jiti.mjs`);
const jiti = createJiti(import.meta.url, { alias: {
  '@earendil-works/pi-coding-agent': `${runtimeNodeModules}/@earendil-works/pi-coding-agent/dist/index.js`,
  '@earendil-works/pi-tui': `${runtimeNodeModules}/@earendil-works/pi-tui/dist/index.js`,
  '@earendil-works/pi-ai': `${runtimeNodeModules}/@earendil-works/pi-ai/dist/index.js`,
} });
const upstream = `${agentDir}/npm/node_modules/@juicesharp/rpiv-todo`;
const store: any = await jiti.import(`${upstream}/state/store.ts`);
const { TodoOverlay }: any = await jiti.import(`${agentDir}/extensions/todo/todo-overlay.ts`);
const { getThemeByName } = await import(`${runtimeNodeModules}/@earendil-works/pi-coding-agent/dist/modes/interactive/theme/theme.js`);
const theme = getThemeByName('dark')!;
const task = (id: number, status = 'pending') => ({ id, subject: `task-${id}`, status });
function fixture(tasks = [task(1), task(2), task(3, 'in_progress'), task(4, 'completed')], rows = 80) {
  store.__resetState(); store.setActiveRenderSession('front');
  store.replaceState('front', { tasks, nextId: 10 });
  let component: any;
  const host: any = { terminal: { rows }, requestRender() {} };
  const ui: any = { theme, setWidget: (_key: string, factory: any) => { component = factory?.(host, theme); } };
  const overlay = new TodoOverlay(); overlay.setUICtx(ui); overlay.update();
  return { overlay, host, ui, get component() { return component; }, text: () => component?.render(80).join('\n') ?? '' };
}
afterEach(() => store.__resetState());

test('effective TODO activation keeps one canonical tool, command, shortcut and renderer through session replay', async () => {
  const settings = sdk.SettingsManager.inMemory(JSON.parse(fs.readFileSync(`${agentDir}/settings.json`, 'utf8')));
  const { DefaultPackageManager } = await import(`${runtimeNodeModules}/@earendil-works/pi-coding-agent/dist/core/package-manager.js`);
  const resolved = await new DefaultPackageManager({ cwd: '/tmp', agentDir, settingsManager: settings }).resolve();
  const paths = resolved.extensions.filter((e: any) => e.enabled && /rpiv-todo|extensions\/todo\//.test(e.path)).map((e: any) => e.path);
  expect(paths).toEqual([`${agentDir}/extensions/todo/index.ts`]);
  const loaded = await sdk.discoverAndLoadExtensions(paths, '/tmp', '/tmp/pi-todo-loader-test');
  expect(loaded.errors).toEqual([]);
  const extension = loaded.extensions[0]!;
  expect([...extension.tools.keys()]).toEqual(['todo']); expect(extension.commands.has('todos')).toBe(true);
  expect(extension.shortcuts.size).toBe(1);
  const manager = sdk.SessionManager.inMemory('/tmp');
  manager.appendCustomEntry('rpiv-todo-state', { tasks: [task(1), task(2), task(3, 'in_progress')], nextId: 4 });
  let component: any;
  const ctx: any = { hasUI: true, sessionManager: manager, ui: { theme,
    setWidget: (_: string, factory: any) => { component = factory?.({ terminal: { rows: 80 }, requestRender() {} }, theme); } } };
  const emit = async (name: string, context = ctx) => { for (const handler of extension.handlers.get(name) ?? []) await handler({}, context); };
  try {
    await emit('session_start'); expect(component.render(80).join('\n')).not.toContain('task-2');
    await [...extension.shortcuts.values()][0]!.handler(ctx);
    expect(component.render(80).join('\n')).toContain('task-2');
    await emit('session_shutdown', { ...ctx, sessionManager: sdk.SessionManager.inMemory('/tmp') });
    expect(component).toBeDefined();
    await emit('session_compact'); expect(component.render(80).join('\n')).toContain('task-3');
  } finally { await emit('session_shutdown'); }
  expect(component).toBeUndefined();
});

test('compact TODO previews two unfinished tasks ongoing first without mutating canonical state', () => {
  const f = fixture();
  const before = JSON.stringify(store.getRenderState());
  expect(f.text()).toContain('task-3'); expect(f.text()).toContain('task-1');
  expect(f.text()).not.toContain('task-2'); expect(f.text()).not.toContain('task-4');
  expect(f.text().indexOf('task-3')).toBeLessThan(f.text().indexOf('task-1'));
  expect(f.text()).toContain('+2 more');
  f.overlay.toggleCollapse(); expect(f.text()).toContain('task-4'); expect(f.text()).toContain('task-2');
  expect(JSON.stringify(store.getRenderState())).toBe(before);
  f.overlay.dispose(); expect(f.component).toBeUndefined();
});

test('pending-only, completed hiding, live updates and empty lists retain canonical semantics', () => {
  const f = fixture([task(1), task(2), task(3)]);
  expect(f.text()).toContain('task-2'); expect(f.text()).not.toContain('task-3');
  store.replaceState('child', { tasks: [task(99)], nextId: 100 });
  expect(f.text()).not.toContain('task-99');
  store.replaceState('front', { tasks: [task(5, 'completed')], nextId: 10 }); f.overlay.update();
  expect(f.text()).toContain('(1/1)');
  f.overlay.hideCompletedTasksFromPreviousTurn(); f.overlay.update(); expect(f.component).toBeUndefined();
  store.replaceState('front', { tasks: [task(6)], nextId: 10 }); f.overlay.update(); expect(f.text()).toContain('task-6');
  store.replaceState('front', { tasks: [], nextId: 1 }); f.overlay.update(); expect(f.component).toBeUndefined();
  f.overlay.dispose();
});

test('expanded TODO retains all tasks, bounds short screens and scrolls without stealing focus', () => {
  const f = fixture(Array.from({ length: 30 }, (_, i) => task(i + 1)), 24);
  f.overlay.toggleCollapse(); const lines = f.component.render(80);
  expect(lines.length).toBeLessThanOrEqual(14);
  const mouse = { type: 'wheel', button: 'none', x: 2, y: 2, screenX: 2, screenY: 2, width: 80, height: lines.length,
    shift: false, ctrl: false, alt: false, wheelDelta: 100 };
  expect(f.component.handleMouse(mouse)?.handled).toBe(true);
  expect(f.text()).toContain('task-30');
  for (const width of [1, 8, 20, 80]) for (const line of f.component.render(width)) expect(tui.visibleWidth(line)).toBeLessThanOrEqual(width);
  f.host.terminal.rows = 80; expect(f.text()).toContain('task-1'); expect(f.text()).toContain('task-30');
  f.overlay.dispose();
});

test('fullscreen raw TODO count click toggles; modified click and drag pass through with editor focus intact', async () => {
  const f = fixture();
  const { TuiAltScreen } = await import(`${runtimeNodeModules}/@earendil-works/pi-tui/dist/tui-alt-screen.js`);
  const terminal: any = { rows: 24, columns: 80, write() {}, showCursor() {}, hideCursor() {} };
  const host: any = new TuiAltScreen(terminal, false, undefined, { copyOnSelect: false });
  host.requestRender = () => {}; host.requestImmediateRender = () => {}; host.altScreenActive = true;
  const editor = new tui.Input(); const root = new tui.Container(); root.addChild(f.component); root.addChild(editor);
  host.setLayoutRoot(root); host.setFocus(editor);
  const render = () => { host.doRender(); return tui.stripTerminalSequences(host.getScreenLines().join('\n')); };
  const input = (data: string) => host.handleTerminalInput(data);
  expect(render()).not.toContain('task-2');
  input('\x1b[<0;5;1M'); input('\x1b[<0;5;1m'); expect(render()).toContain('task-2');
  expect(host.getFocusedComponent()).toBe(editor);
  // Click the count, not a second rapid click on the same word (native word selection).
  input('\x1b[<0;10;1M'); input('\x1b[<0;10;1m'); expect(render()).not.toContain('task-2');
  input('\x1b[<4;5;1M'); input('\x1b[<4;5;1m'); expect(render()).not.toContain('task-2');
  input('\x1b[<0;5;1M'); input('\x1b[<32;6;1M'); input('\x1b[<0;6;1m'); expect(render()).not.toContain('task-2');
  f.overlay.dispose();
});
