import { test, expect } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { sdk, tui, runtimeNodeModules } from '../../tests/preload.ts';
const { discoverAndLoadExtensions } = sdk;
const { visibleWidth } = tui;

const loaded = await discoverAndLoadExtensions([`${import.meta.dir}/index.ts`], '/tmp', '/tmp/pi-diff-loader-only');
expect(loaded.errors).toEqual([]);
const command = loaded.extensions[0].commands.get('diff')!;
const theme = { fg: (_color: string, text: string) => text };

function repository() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pi-diff-ui-'));
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir });
  git('init', '-q');
  for (let i = 0; i < 14; i++) fs.writeFileSync(path.join(dir, `file-${String(i).padStart(2, '0')}.txt`), 'before\n');
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'initial');
  for (let i = 0; i < 14; i++) fs.writeFileSync(path.join(dir, `file-${String(i).padStart(2, '0')}.txt`),
    Array.from({ length: 60 }, (_, line) => `file ${i} line ${line} 界🙂e\u0301`).join('\n') + '\n');
  return dir;
}

test('file list and detail scroll independently; clicking a file/hunk can ask an explicit follow-up', async () => {
  const dir = repository();
  const terminal = { columns: 200, rows: 40 };
  const sent: { content: string; options: unknown }[] = [];
  loaded.runtime.sendUserMessage = (content: string, options: unknown) => { sent.push({ content, options }); };
  let finishes = 0;
  try {
    await command.handler('', { hasUI: true, mode: 'tui', cwd: dir, ui: {
      input: async (title: string) => { expect(title).toContain('file-01.txt'); return 'Why was this condition changed?'; },
      custom: async (factory: any, options: any) => {
        let result: any;
        const view = factory({ terminal, requestRender() {} }, theme, {}, (target: any) => { finishes++; result = target; });
        try {
          await view.refresh();
          let lines = view.render(96);
          expect(lines[1]).toContain('14 files');
          expect(lines.slice(3, 11).join('\n')).toContain('file-00.txt');
          expect(options.overlay).toBe(true);
          expect(options.overlayOptions().anchor).toBe('right-center');
          const mouse = (y: number, x = 3) => ({ type: 'press', button: 'left', x, y, screenX: x, screenY: y,
            width: 96, height: 38, shift: false, alt: false, ctrl: false });
          view.handleMouse(mouse(4));
          expect(view.selected).toBe(1);
          await view.select(1);
          lines = view.render(96);
          expect(lines.join('\n')).toContain('+file 1 line');
          view.handleMouse({ ...mouse(4), type: 'wheel', wheelDelta: 4 });
          view.render(96);
          expect(view.fileTop).toBeGreaterThan(0);
          expect(view.selected).toBe(1);
          const oldTop = view.top;
          view.handleMouse({ ...mouse(view.layout.diffStart), type: 'wheel', wheelDelta: 5 });
          view.render(96);
          expect(view.top).toBeGreaterThan(oldTop);
          view.top = 0;
          view.render(96);
          const hunk = view.lines.findIndex((line: string) => line.startsWith('@@'));
          view.handleMouse(mouse(view.layout.diffStart + hunk));
          expect(view.hunk).toContain('@@');
          expect(sent).toHaveLength(0);
          for (const width of [96, 78, 20, 12, 4, 1]) {
            terminal.columns = width + 2;
            const rendered = view.render(width);
            expect(rendered.length).toBeLessThanOrEqual(terminal.rows - 2);
            for (const line of rendered) expect(visibleWidth(line)).toBeLessThanOrEqual(width);
          }
          terminal.columns = 80;
          expect(options.overlayOptions()).toMatchObject({ anchor: 'center', width: 78 });
          view.render(78);
          const askResult = view.handleMouse(mouse(view.layout.titleRow, 74));
          expect(askResult?.focus).not.toBe(true);
          view.handleInput('\u001b');
          expect(finishes).toBe(1);
          return result;
        } finally { view.dispose(); }
      },
    } } as any);
    expect(sent).toHaveLength(1);
    expect(sent[0].content).toContain('file-01.txt');
    expect(sent[0].content).toContain('@@');
    expect(sent[0].content).toContain('Why was this condition changed?');
    expect(sent[0].content).toContain('do not modify files');
    expect(sent[0].content).not.toContain('+file 1 line');
    expect(sent[0].options).toEqual({ deliverAs: 'followUp' });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Git review shows its directory and can switch repositories without changing the session cwd', async () => {
  const first = repository(), second = repository();
  fs.writeFileSync(path.join(second, 'second-only.txt'), 'untracked marker');
  const seen: string[] = [];
  let opens = 0;
  const ctx: any = { hasUI: true, mode: 'tui', cwd: '/tmp', ui: {
    notify() {}, input: async (title: string) => { expect(title).toContain('directory'); return second; },
    custom: async (factory: any) => {
      let target: any;
      const view = factory({ terminal: { columns: 200, rows: 40 }, requestRender() {} }, theme, {}, (value: any) => { target = value; });
      try {
        await view.refresh();
        seen.push(view.cwd);
        expect(view.render(180)[0]).toContain(opens === 0 ? first : second);
        if (opens++ === 0) view.handleInput('d');
        else { expect(view.files.some((file: any) => file.path === 'second-only.txt')).toBe(true); view.close(); }
        return target;
      } finally { view.dispose(); }
    },
  } };
  try {
    await command.handler(first, ctx);
    expect(seen).toEqual([first, second]);
    expect(ctx.cwd).toBe('/tmp');
  } finally { fs.rmSync(first, { recursive: true, force: true }); fs.rmSync(second, { recursive: true, force: true }); }
});

test('cancelling an Ask question sends no message', async () => {
  let sent = false;
  loaded.runtime.sendUserMessage = () => { sent = true; };
  await command.handler('', { hasUI: true, mode: 'tui', cwd: '/tmp', ui: {
    custom: async () => ({ path: 'file.txt' }), input: async () => undefined,
  } } as any);
  expect(sent).toBe(false);
});

test('supported Git button opens one overlay without replacing footer or editor', async () => {
  const start = loaded.extensions[0].handlers.get('session_start')?.[0];
  expect(typeof start).toBe('function');
  const stop = loaded.extensions[0].handlers.get('session_shutdown')![0];
  let factory: any, button: any, placement: any, view: any;
  let opened = 0, closed: Promise<unknown> = Promise.resolve();
  loaded.runtime.sendUserMessage = () => { throw new Error('Opening Git review must not call a model'); };
  const ctx: any = { hasUI: true, mode: 'tui', cwd: '/tmp', ui: {
    setWidget: (_key: string, next: any, options: any) => { if (!next) button?.dispose(); factory = next; placement = options; },
    setFooter: () => { throw new Error('Must not replace the footer'); },
    setEditorComponent: () => { throw new Error('Must not replace the editor'); },
    notify: () => { throw new Error('Unexpected UI error'); },
    custom: (create: any) => {
      opened++;
      closed = new Promise(resolve => queueMicrotask(() => {
        view = create({ terminal: { columns: 80, rows: 24 }, requestRender() {} }, theme, {}, resolve);
      }));
      return closed;
    },
  } };
  await start({}, ctx);
  try {
    expect(placement).toEqual({ placement: 'belowEditor' });
    button = factory({}, theme);
    expect(button.render(80).join('')).toContain('[Git diff]');
    const press = (x: number, y = 0, button = 'left') => ({ type: 'press', button, x, y,
      screenX: x, screenY: y, width: 80, height: 1, shift: false, alt: false, ctrl: false });
    expect(button.handleMouse(press(2, 0, 'right'))).toBeUndefined();
    expect(button.handleMouse(press(2, 1))).toBeUndefined();
    expect(button.handleMouse(press(20))).toBeUndefined();
    button.render(4);
    expect(button.handleMouse(press(6))).toBeUndefined();
    expect(opened).toBe(0);
    button.render(80);
    const result = button.handleMouse(press(2));
    expect(result?.handled).toBe(true);
    expect(result?.focus).not.toBe(true);
    button.handleMouse(press(2)); // A second press before mounting must not create another overlay.
    expect(opened).toBe(1);
    await Promise.resolve();
    view.close();
    await closed;
    await stop({}, ctx);
    expect(factory).toBeUndefined();
    expect(button.handleMouse(press(2))).toBeUndefined();
    expect(opened).toBe(1);
  } finally { view?.close(); button?.dispose(); }
});

test('raw Git launcher cannot steal an active approval; Git review leases the dialog slot until closed', async () => {
  const bus = sdk.createEventBus();
  let approvalActive = true;
  bus.on('local-permissions:prompt-state', (query: any) => { query.active = approvalActive; });
  const leases: boolean[] = [];
  bus.on('local-permissions:ui-lease', (event: any) => { if (event.id.startsWith('diff-review:')) leases.push(event.active); });
  const local = await discoverAndLoadExtensions([`${import.meta.dir}/index.ts`], '/tmp', '/tmp/pi-diff-focus-loader', bus);
  expect(local.errors).toEqual([]);
  const extension = local.extensions[0]!;
  const { TuiAltScreen } = await import(`${runtimeNodeModules}/@earendil-works/pi-tui/dist/tui-alt-screen.js`);
  const terminal: any = { rows: 24, columns: 80, write() {}, showCursor() {}, hideCursor() {} };
  const host: any = new TuiAltScreen(terminal, false, undefined, { copyOnSelect: false });
  host.requestRender = () => {}; host.requestImmediateRender = () => {}; host.altScreenActive = true;
  const approval = new tui.SelectList([{ value: 'allow', label: 'Allow once' }, { value: 'deny', label: 'Deny' }], 2,
    { selectedPrefix: (s: string) => s, selectedText: (s: string) => s, description: (s: string) => s, scrollInfo: (s: string) => s, noMatch: (s: string) => s });
  let answered = false; approval.onSelect = () => { answered = true; };
  const root = new tui.Container(); root.addChild(approval);
  let view: any, opened = 0, pending: Promise<unknown> = Promise.resolve();
  const ctx: any = { hasUI: true, mode: 'tui', cwd: '/tmp', ui: {
    notify() {}, setWidget: (_name: string, factory: any) => { if (factory) root.addChild(factory(host, theme)); },
    custom: (factory: any) => {
      opened++;
      pending = new Promise(resolve => {
        let overlay: any;
        view = factory(host, theme, {}, (value: any) => { overlay?.hide(); resolve(value); });
        overlay = host.showOverlay(view, { width: 60, maxHeight: 22 });
      });
      return pending;
    },
  } };
  host.setLayoutRoot(root); host.setFocus(approval);
  await extension.handlers.get('session_start')![0]({}, ctx);
  try {
    host.doRender();
    host.handleTerminalInput('\x1b[<0;3;3M'); host.handleTerminalInput('\x1b[<0;3;3m');
    expect(opened).toBe(0);
    expect(host.getFocusedComponent()).toBe(approval);
    expect(answered).toBe(false);
    approvalActive = false;
    host.handleTerminalInput('\x1b[<0;7;3M'); host.handleTerminalInput('\x1b[<0;7;3m');
    expect(opened).toBe(1); expect(leases).toEqual([true]);
    view.close(); await pending; await Promise.resolve();
    expect(leases).toEqual([true, false]);
    expect(answered).toBe(false);
  } finally { view?.close(); await extension.handlers.get('session_shutdown')![0]({}, ctx); }
});

test('headless sessions do not mount the Git button', async () => {
  const start = loaded.extensions[0].handlers.get('session_start')?.[0];
  expect(typeof start).toBe('function');
  await start({}, { hasUI: false, mode: 'print', ui: {
    setWidget: () => { throw new Error('Headless UI must not mount widgets'); },
  } });
});

test('headless mode does not open a terminal interaction', async () => {
  const notices: string[] = [];
  await command.handler('', { hasUI: false, mode: 'print', ui: {
    notify: (message: string) => notices.push(message),
    custom: () => { throw new Error('Headless UI must not open'); },
  } } as any);
  expect(notices).toEqual(['/diff requires the terminal UI']);
});
