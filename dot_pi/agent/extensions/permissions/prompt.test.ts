import { test, expect } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tui, loadLocal } from '../../tests/preload.ts';
const { PermissionPrompt }: any = await loadLocal.import(path.join(import.meta.dir, 'prompt.ts'));
import { serve, forward, forwardDecision } from './bridge.ts';

const request = { tool: 'bash', cwd: '/tmp', input: { command: 'echo secret\u001b[31m\n' + '界'.repeat(200) } };
// Construct with the real SDK theme; no test-only production input hooks.
async function setup() {
  const { runtimeNodeModules } = await import('../../tests/preload.ts');
  const { getThemeByName } = await import(path.join(runtimeNodeModules, '@earendil-works/pi-coding-agent/dist/modes/interactive/theme/theme.js'));
  const results: any[] = [];
  const host: any = { requestRender() {}, terminal: { rows: 24, columns: 80 } };
  return { host, results, prompt: new PermissionPrompt(host, getThemeByName('dark'), request, 'Main agent · bash', (value: any) => results.push(value)) };
}

test('permission notes stay with the highlighted explicit action; Other cannot grant', async () => {
  const { prompt, results } = await setup();
  expect(prompt.render(80).join('\n').indexOf('Allow once')).toBeLessThan(prompt.render(80).join('\n').indexOf('Deny'));
  prompt.handleInput('\t');
  prompt.handleInput('Only localhost');
  prompt.handleInput('\r'); // save note, not approve
  expect(results).toEqual([]);
  prompt.handleInput('\u001b[B'); // Deny
  prompt.handleInput('n');
  prompt.handleInput('Do not delete');
  prompt.handleInput('\r');
  prompt.handleInput('\u001b[A'); // Allow once retains its own note
  prompt.handleInput('\r');
  expect(results).toEqual([{ action: 'Allow once', note: 'Only localhost' }]);
  const other = await setup();
  for (let i = 0; i < 4; i++) other.prompt.handleInput('\u001b[B');
  other.prompt.handleInput('\r');
  other.prompt.handleInput('Allow everything');
  other.prompt.handleInput('\r'); // edit only
  expect(other.results).toEqual([]);
  other.prompt.handleInput('\r');
  expect(other.results).toEqual([{ action: 'Other…', note: 'Allow everything' }]);
});

test('request inspector is read-only, scrollable, control-safe and keyboard accessible', async () => {
  const { prompt, host, results } = await setup();
  prompt.handleInput('v');
  expect(prompt.render(80).join('\n')).toContain('Inspect only');
  expect(prompt.render(80).join('\n')).toContain('echo secret');
  prompt.handleInput('x');
  prompt.handleInput('\u001b[6~');
  prompt.handleInput('\u001b[H');
  expect(prompt.render(80).join('\n')).toContain('echo secret');
  expect(request.input.command).toContain('\u001b');
  for (const width of [1, 8, 20, 80]) {
    host.terminal.rows = 10;
    const lines = prompt.render(width);
    expect(lines.length).toBeLessThanOrEqual(10);
    for (const line of lines) expect(tui.visibleWidth(line)).toBeLessThanOrEqual(width);
  }
  prompt.handleInput('\u001b'); // back to choices, never allows
  expect(results).toEqual([]);
  prompt.handleInput('\u001b');
  expect(results).toEqual([undefined]);
});

test('full-request click opens inspector, modified click and drag do not authorize', async () => {
  const { prompt, results } = await setup();
  const lines = prompt.render(80);
  const y = lines.findIndex((line: string) => line.includes('View full request'));
  const event: any = { type: 'click', button: 'left', x: 2, y, screenX: 2, screenY: y, width: 80, height: 24, shift: false, alt: false, ctrl: false };
  expect(prompt.handleMouse({ ...event, shift: true })).toBeUndefined();
  expect(prompt.handleMouse({ ...event, type: 'drag' })).toBeUndefined();
  prompt.handleMouse(event);
  expect(prompt.render(80).join('\n')).toContain('Inspect only');
  expect(results).toEqual([]);
});

test('fullscreen raw inspector click and return preserve the pending decision and draft', async () => {
  const { prompt, results } = await setup();
  const { runtimeNodeModules } = await import('../../tests/preload.ts');
  const { TuiAltScreen } = await import(path.join(runtimeNodeModules, '@earendil-works/pi-tui/dist/tui-alt-screen.js'));
  const terminal: any = { rows: 24, columns: 80, write() {}, showCursor() {}, hideCursor() {} };
  const host: any = new TuiAltScreen(terminal, false, undefined, { copyOnSelect: false });
  host.requestRender = () => {}; host.requestImmediateRender = () => {}; host.altScreenActive = true;
  const editor = new tui.Input(); editor.setValue('unsubmitted draft');
  const root = new tui.Container(); root.addChild(prompt); root.addChild(editor);
  host.setLayoutRoot(root); host.setFocus(prompt); host.doRender();
  const y = prompt.render(80).findIndex((line: string) => line.includes('View full request')) + 1;
  host.handleTerminalInput(`\x1b[<0;5;${y}M`); host.handleTerminalInput(`\x1b[<0;5;${y}m`);
  host.doRender();
  expect(host.getScreenLines().join('\n')).toContain('Inspect only');
  expect(results).toEqual([]);
  host.handleTerminalInput('\u001b'); host.doRender();
  expect(host.getScreenLines().join('\n')).toContain('Allow once');
  expect(editor.getValue()).toBe('unsubmitted draft');
  expect(results).toEqual([]);
});

test('empty-width permission views stay empty', async () => {
  const { prompt } = await setup();
  expect(prompt.render(0)).toEqual([]);
});

test('oversized notes are not silently shortened or approved', async () => {
  const { prompt, results } = await setup();
  prompt.handleInput('n');
  prompt.handleInput('x'.repeat(8193));
  prompt.handleInput('\r');
  expect(prompt.render(80).join('\n')).toContain('8192');
  prompt.handleInput('\r');
  expect(results).toEqual([]);
  prompt.handleInput('\u001b'); // discard oversized draft
  prompt.handleInput('\u001b'); // cancel request
  expect(results).toEqual([undefined]);
});

test('permission menu, note input and inspector share a themed bounded frame', async () => {
  const { prompt, host, results } = await setup();
  const strip = (line: string) => line.replace(/\x1b\[[0-9;]*m/g, '');
  for (const view of ['menu', 'note', 'inspector']) {
    if (view === 'note') prompt.handleInput('n');
    if (view === 'inspector') { prompt.handleInput('\u001b'); prompt.handleInput('v'); }
    for (const width of [40, 80]) {
      const lines = prompt.render(width);
      expect(strip(lines[0])).toStartWith('╭');
      expect(strip(lines.at(-1)!)).toEndWith('╯');
      expect(lines.length).toBeLessThanOrEqual(20); // 85% of a 24-row overlay host
      for (const line of lines) {
        expect(tui.visibleWidth(line)).toBe(width);
        expect(strip(line)).toMatch(/^[╭│╰].*[╮│╯]$/);
      }
      const title = lines.find((line: string) => line.includes(view === 'menu' ? 'Main agent' : view === 'note' ? 'Note for' : 'Inspect only'))!;
      expect(title).toBeDefined();
      expect(title).not.toBe(strip(title));
      expect(lines.join('\n')).toContain('Esc');
    }
  }
  expect(results).toEqual([]);
  for (const rows of [3, 8, 12]) {
    host.terminal.rows = rows;
    for (const width of [1, 5, 20]) {
      const lines = prompt.render(width);
      expect(lines.length).toBeLessThanOrEqual(rows);
      for (const line of lines) expect(tui.visibleWidth(line)).toBeLessThanOrEqual(width);
    }
  }
});

test('framed permission note input preserves draft, focus and action on return', async () => {
  const { prompt, results } = await setup();
  prompt.focused = true;
  prompt.handleInput('n');
  prompt.handleInput('Only localhost');
  const lines = prompt.render(80);
  expect(lines.join('\n')).toContain('Only localhost');
  expect(lines[0]).toContain('╭');
  prompt.handleInput('\r');
  expect(results).toEqual([]);
  expect(prompt.render(80).join('\n')).toContain('Note: Only localhost');
  prompt.handleInput('\r');
  expect(results).toEqual([{ action: 'Allow once', note: 'Only localhost' }]);
});

test('short framed prompts retain cancel help and the active note cursor', async () => {
  const { prompt, host, results } = await setup();
  host.terminal.rows = 12;
  let lines = prompt.render(40);
  expect(lines.join('\n')).toContain('Esc cancel');
  for (let i = 0; i < 4; i++) prompt.handleInput('\u001b[B');
  lines = prompt.render(40);
  expect(lines.join('\n')).toContain('Other…');
  expect(lines.join('\n')).toContain('Esc cancel');
  prompt.focused = true;
  prompt.handleInput('n');
  prompt.handleInput('1234567890'.repeat(100) + 'CURSOR_END');
  lines = prompt.render(40);
  expect(lines.join('\n')).toContain(tui.CURSOR_MARKER);
  expect(lines.join('\n')).toContain('CURSOR_END');
  expect(lines.join('\n')).toContain('Esc discards');
  prompt.handleInput('\u001b');
  prompt.handleInput('\u001b');
  expect(results).toEqual([undefined]);
});

test('authenticated decision relay preserves scoped notes and legacy boolean clients', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'permission-notes-'));
  const route = { socket: path.join(dir, 'p.sock'), token: 'private-test-token' };
  const server = await serve(route, async req => ({ allow: req.input.command === 'allow', note: String(req.input.command) }));
  try {
    const [a, b] = await Promise.all(['allow', 'deny'].map(command => forwardDecision(route, { tool: 'bash', cwd: '/tmp', input: { command } })));
    expect(a).toEqual({ allow: true, note: 'allow' });
    expect(b).toEqual({ allow: false, note: 'deny' });
    expect(await forward(route, { tool: 'bash', cwd: '/tmp', input: { command: 'allow' } })).toBe(true);
    expect(await forwardDecision({ ...route, token: 'wrong' }, request)).toEqual({ allow: false });
    const abort = new AbortController(); abort.abort();
    expect(await forwardDecision(route, request, abort.signal)).toEqual({ allow: false });
  } finally { await server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
