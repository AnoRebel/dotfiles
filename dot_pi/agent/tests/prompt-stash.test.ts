import { test, expect } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../extensions/prompt-stash/lib/store.ts';
import { stashShortcutConflict, normalizeStashShortcut } from '../extensions/prompt-stash/lib/shortcut.ts';
import { agentDir, runtimeNodeModules, sdk, tui } from './preload.ts';
const { createJiti } = await import(`${runtimeNodeModules}/jiti/lib/jiti.mjs`);
const jiti = createJiti(import.meta.url, { alias: {
  '@earendil-works/pi-coding-agent': `${runtimeNodeModules}/@earendil-works/pi-coding-agent/dist/index.js`,
  '@earendil-works/pi-tui': `${runtimeNodeModules}/@earendil-works/pi-tui/dist/index.js`,
} });
const { createStashPicker } = await jiti.import(`${agentDir}/extensions/prompt-stash/lib/picker.ts`);
const theme: any = { fg: (_: string, s: string) => s, bold: (s: string) => s };
const entry = (id: number, text: string) => ({ id, text, timestamp: id });

// Catches stale read-modify-write updates and lock bypasses that lose prompts.
test('stash updates reload latest state under a lock and fail without data loss on contention/corruption', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stash-store-'));
  const file = path.join(dir, 'prompt-stash.json');
  try {
    const update = (store as any).updateState;
    expect(typeof update).toBe('function');
    update(file, (s: any) => ({ ...s, stashes: [...s.stashes, entry(s.nextId, 'first')], nextId: s.nextId + 1 }));
    update(file, (s: any) => ({ ...s, stashes: [...s.stashes, entry(s.nextId, 'second')], nextId: s.nextId + 1 }));
    expect(store.loadState(file).stashes.map(s => s.text)).toEqual(['first', 'second']);
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    const original = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(file + '.lock', 'another process');
    expect(() => update(file, (s: any) => ({ ...s, stashes: [] }))).toThrow();
    expect(fs.readFileSync(file, 'utf8')).toBe(original);
    fs.unlinkSync(file + '.lock');
    fs.writeFileSync(file, '{broken');
    expect(() => update(file, (s: any) => s)).toThrow();
    expect(fs.readFileSync(file, 'utf8')).toBe('{broken');
    expect(fs.existsSync(file + '.lock')).toBe(false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('stash picker searches full text without deleting on ordinary d; modified delete targets filtered selection', () => {
  const deleted: number[] = [];
  let selected: number | undefined;
  const picker = createStashPicker({ stashes: [entry(1, 'Alpha\nDeep details 日本語'), entry(2, 'Beta')],
    theme, getHeight: () => 32, requestRender() {}, onDelete: (id: number) => { deleted.push(id); return true; },
    done: (id: number) => { selected = id; } });
  picker.focused = true;
  picker.handleInput('deep');
  expect(deleted).toEqual([]);
  expect(tui.stripTerminalSequences(picker.render(90).join('\n'))).not.toContain('Beta');
  picker.handleInput('\r');
  expect(selected).toBe(1);
  picker.handleInput('\x04');
  expect(deleted).toEqual([1]);
});

async function harness() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stash-ui-'));
  const prior = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = dir;
  let loaded: any;
  try { loaded = await sdk.discoverAndLoadExtensions([`${agentDir}/extensions/prompt-stash/index.ts`], dir, dir); }
  finally { if (prior === undefined) delete process.env.PI_CODING_AGENT_DIR; else process.env.PI_CODING_AGENT_DIR = prior; }
  expect(loaded.errors).toEqual([]);
  const ext = loaded.extensions[0];
  let draft = '', choice: number | undefined, confirmed = false;
  const notices: string[] = [], statuses = new Map<string, string>();
  let confirmations = 0;
  const ctx: any = { mode: 'tui', hasUI: true, isIdle: () => true,
    ui: { theme, getEditorText: () => draft, setEditorText: (s: string) => { draft = s; },
      setStatus: (key: string, s?: string) => { if (s) statuses.set(key, s); else statuses.delete(key); },
      setWidget: () => { throw new Error('Stash must not add a persistent widget'); },
      setEditorComponent: () => { throw new Error('Stash must not replace the editor'); },
      setFooter: () => { throw new Error('Stash must not replace Atelier'); },
      notify: (s: string) => notices.push(s), custom: async () => choice,
      confirm: async () => { confirmations++; return confirmed; }, editor: async () => 'new saved prompt' },
    reload: async () => {},
  };
  const emit = async (name: string) => { for (const fn of ext.handlers.get(name) ?? []) await fn({}, ctx); };
  const command = (s: string) => ext.commands.get('stash').handler(s, ctx);
  const shortcut = [...ext.shortcuts.values()][0] as any;
  return { dir, ctx, command, emit, shortcut, notices, statuses,
    setDraft: (s: string) => { draft = s; }, draft: () => draft,
    choose: (id: number) => { choice = id; }, confirm: (yes: boolean) => { confirmed = yes; },
    confirmations: () => confirmations,
    close: async () => { await emit('session_shutdown'); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test('stash preserves current draft on restore, never sends it, and confirms clear-all', async () => {
  const h = await harness();
  try {
    await h.emit('session_start');
    h.setDraft('saved draft');
    await h.shortcut.handler(h.ctx);
    expect(h.draft()).toBe('');
    expect(h.statuses.get('prompt-stash')).toContain('1');
    h.setDraft('unfinished draft'); h.choose(1);
    await h.command('');
    expect(h.draft()).toBe('saved draft');
    expect(store.loadState(path.join(h.dir, 'prompt-stash.json')).stashes.map(s => s.text)).toEqual(['saved draft', 'unfinished draft']);
    h.confirm(false); await h.command('clear');
    expect(h.confirmations()).toBe(1);
    expect(store.loadState(path.join(h.dir, 'prompt-stash.json')).stashes).toHaveLength(2);
    h.confirm(true); await h.command('clear');
    expect(store.loadState(path.join(h.dir, 'prompt-stash.json')).stashes).toHaveLength(0);
    expect(h.draft()).toBe('saved draft');
    await h.command('add');
    expect(store.loadState(path.join(h.dir, 'prompt-stash.json')).stashes[0]?.text).toBe('new saved prompt');
  } finally { await h.close(); }
});

test('failed stash write leaves draft unchanged', async () => {
  const h = await harness();
  try {
    await h.emit('session_start'); h.setDraft('do not lose this');
    fs.writeFileSync(path.join(h.dir, 'prompt-stash.json.lock'), 'busy');
    await h.shortcut.handler(h.ctx);
    expect(h.draft()).toBe('do not lose this');
    expect(fs.existsSync(path.join(h.dir, 'prompt-stash.json'))).toBe(false);
  } finally { await h.close(); }
});

test('stash shortcut rejects typing keys and core/fullscreen conflicts', () => {
  expect(normalizeStashShortcut('d')).toBeUndefined();
  expect(normalizeStashShortcut('shift+s')).toBeUndefined();
  expect(normalizeStashShortcut('Shift+Ctrl+S')).toBe('ctrl+shift+s');
  expect(stashShortcutConflict('ctrl+shift+f', { getEffectiveConfig: () => ({ 'tui.altScreen.search': 'ctrl+shift+f' }) } as any)).toBe('tui.altScreen.search');
});

test('stash picker fits small/wide and short/tall terminals, including Unicode queries and no matches', () => {
  let height = 32, done = false;
  const picker = createStashPicker({ stashes: [entry(1, '日本語 🌿\nsecond line'), entry(2, '\x1b]2;untrusted\x07Beta')],
    theme, getHeight: () => height, requestRender() {}, onDelete: () => true, done: () => { done = true; } });
  picker.focused = true; picker.handleInput('日本語');
  for (height of [1, 6, 8, 12, 24, 40]) for (const width of [1, 8, 12, 20, 40, 80, 120]) {
    const lines = picker.render(width);
    expect(lines.length).toBeLessThanOrEqual(height);
    for (const line of lines) expect(tui.visibleWidth(line)).toBeLessThanOrEqual(width);
    expect(lines.join('\n')).not.toContain('\x1b]2;');
  }
  picker.handleInput('no-match'); picker.handleInput('\r');
  expect(done).toBe(false);
  picker.handleInput('\x1b'); expect(done).toBe(true);
});

test('stash clear preserves prompts saved by another session after confirmation opened', async () => {
  const h = await harness();
  try {
    await h.emit('session_start'); h.setDraft('first'); await h.shortcut.handler(h.ctx);
    h.ctx.ui.confirm = async () => {
      store.updateState(path.join(h.dir, 'prompt-stash.json'), s => ({ ...s, nextId: s.nextId + 1,
        stashes: [...s.stashes, entry(s.nextId, 'other session')] }));
      return true;
    };
    await h.command('clear');
    expect(store.loadState(path.join(h.dir, 'prompt-stash.json')).stashes.map(s => s.text)).toEqual(['other session']);
  } finally { await h.close(); }
});

test('stash restore refuses to replace the editor if preserving its current draft fails', async () => {
  const h = await harness();
  try {
    await h.emit('session_start'); h.setDraft('first'); await h.shortcut.handler(h.ctx);
    h.setDraft('keep this'); h.choose(1);
    fs.writeFileSync(path.join(h.dir, 'prompt-stash.json.lock'), 'busy');
    let opened = 0;
    h.ctx.ui.custom = async () => ++opened === 1 ? 1 : undefined;
    await h.command('');
    expect(h.draft()).toBe('keep this');
    expect(store.loadState(path.join(h.dir, 'prompt-stash.json')).stashes.map(s => s.text)).toEqual(['first']);
  } finally { await h.close(); }
});

test('empty-editor stash shortcut opens picker and shutdown closes it without changing the draft', async () => {
  const h = await harness();
  try {
    await h.emit('session_start');
    let opened = false;
    h.ctx.ui.custom = (factory: any) => new Promise(resolve => {
      factory({ terminal: { rows: 24 }, requestRender() {} }, theme, {}, resolve); opened = true;
    });
    const interaction = h.shortcut.handler(h.ctx);
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(opened).toBe(true);
    await h.emit('session_shutdown'); await interaction;
    expect(h.draft()).toBe('');
    expect(h.statuses.size).toBe(0);
  } finally { await h.close(); }
});
