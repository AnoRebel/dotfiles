// Local port of @utpalsinghdev/pi-prompt-stash (MIT); see LICENSE and README.md.
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { getAgentDir, type ExtensionAPI, type ExtensionContext } from '@earendil-works/pi-coding-agent';
import type { KeyId } from '@earendil-works/pi-tui';
import { withAbortUI } from '../permissions/questions.ts';
import { createStashPicker, type PickerAction } from './lib/picker.ts';
import { createShortcutDialog } from './lib/shortcut-dialog.ts';
import { DEFAULT_STASH_SHORTCUT } from './lib/shortcut.ts';
import { loadState, updateState, type StashState } from './lib/store.ts';

function append(state: StashState, text: string): StashState {
  if (!Number.isSafeInteger(state.nextId + 1)) throw new Error('Prompt numbering is exhausted');
  return { ...state, nextId: state.nextId + 1,
    stashes: [...state.stashes, { id: state.nextId, text, timestamp: Date.now() }] };
}

export default function promptStash(pi: ExtensionAPI) {
  const file = join(getAgentDir(), 'prompt-stash.json');
  let state: StashState = { stashes: [], nextId: 1, shortcut: DEFAULT_STASH_SHORTCUT };
  try { state = loadState(file); } catch { /* Report malformed storage on session_start; never overwrite it. */ }
  const activeShortcut = state.shortcut;
  let lifetime = new AbortController(), busy = false;

  function status(ctx: ExtensionContext) {
    if (ctx.mode === 'tui') ctx.ui.setStatus('prompt-stash', state.stashes.length ? `Stash ${state.stashes.length} · /stash` : undefined);
  }
  function refresh(ctx: ExtensionContext): boolean {
    try { state = loadState(file); status(ctx); return true; }
    catch { ctx.ui.notify('Could not read prompt-stash.json. Back it up and repair it; nothing was changed.', 'error'); return false; }
  }
  function change(ctx: ExtensionContext, edit: (current: StashState) => StashState): boolean {
    try { state = updateState(file, edit); status(ctx); return true; }
    catch { ctx.ui.notify('Stash could not be saved (busy or invalid storage). Nothing was changed; try again.', 'error'); return false; }
  }
  async function add(ctx: ExtensionContext, signal: AbortSignal, text?: string) {
    const value = text ?? await ctx.ui.editor('Add a stashed prompt · plain text, not secrets');
    if (signal.aborted || !value?.trim()) return;
    if (change(ctx, current => append(current, value))) ctx.ui.notify('Prompt saved to stash', 'info');
  }
  async function clear(ctx: ExtensionContext, signal: AbortSignal) {
    if (!refresh(ctx) || !state.stashes.length) return;
    const ids = new Set(state.stashes.map(entry => entry.id));
    const confirmed = await ctx.ui.confirm('Clear saved prompts?',
      `Delete these ${ids.size} prompts? This cannot be undone. Prompts saved after this confirmation opened are kept.`, { signal });
    if (confirmed && !signal.aborted) change(ctx, current => ({ ...current, stashes: current.stashes.filter(entry => !ids.has(entry.id)) }));
  }
  async function picker(ctx: ExtensionContext, signal: AbortSignal) {
    const ui = withAbortUI(ctx.ui, signal);
    while (!signal.aborted && refresh(ctx)) {
      const action = await ui.custom<PickerAction>((tui, theme, _keys, done) => createStashPicker({
        stashes: state.stashes, theme, done, getHeight: () => tui.terminal.rows - 2,
        requestRender: () => tui.requestRender(),
        onDelete: id => change(ctx, current => ({ ...current, stashes: current.stashes.filter(entry => entry.id !== id) })),
      }), { overlay: true, overlayOptions: { width: 100, maxHeight: '90%', margin: 1 } });
      if (signal.aborted || action === undefined) return;
      if (action === 'add') { await add(ctx, signal); continue; }
      if (action === 'clear') { await clear(ctx, signal); continue; }
      let restored: string | undefined;
      const saved = change(ctx, current => {
        const entry = current.stashes.find(entry => entry.id === action);
        if (!entry) throw new Error('Prompt was removed in another session');
        const draft = ctx.ui.getEditorText();
        restored = entry.text;
        return draft.trim() && draft !== restored ? append(current, draft) : current;
      });
      if (saved && restored !== undefined && !signal.aborted) {
        ctx.ui.setEditorText(restored);
        ctx.ui.notify('Prompt restored; any different draft was saved to stash', 'info');
        return;
      }
    }
  }

  async function interact(ctx: ExtensionContext, run: (signal: AbortSignal) => Promise<void>) {
    if (ctx.mode !== 'tui' || !ctx.hasUI) { ctx.ui.notify('Prompt Stash requires interactive mode', 'warning'); return; }
    if (busy) return;
    busy = true;
    const id = `prompt-stash:${randomUUID()}`;
    pi.events.emit('local-permissions:ui-lease', { id, active: true });
    try { await run(lifetime.signal); }
    finally { busy = false; pi.events.emit('local-permissions:ui-lease', { id, active: false }); }
  }
  pi.on('session_start', (_event, ctx) => {
    lifetime.abort(); lifetime = new AbortController(); busy = false;
    if (ctx.mode === 'tui') refresh(ctx);
  });
  pi.on('session_shutdown', (_event, ctx) => { lifetime.abort(); if (ctx.mode === 'tui') ctx.ui.setStatus('prompt-stash', undefined); });

  pi.registerShortcut(activeShortcut, { description: 'Stash draft, or browse stash when empty',
    handler: ctx => interact(ctx, async signal => {
      const draft = ctx.ui.getEditorText();
      if (!draft.trim()) { await picker(ctx, signal); return; }
      if (change(ctx, current => append(current, draft))) {
        ctx.ui.setEditorText('');
        ctx.ui.notify(`Draft stashed · ${activeShortcut} or /stash to restore`, 'info');
      }
    }),
  });
  pi.registerCommand('stash', {
    description: 'Search/manage saved prompts; add [text], remove <id>, clear, shortcut',
    getArgumentCompletions: prefix => ['add', 'remove', 'clear', 'shortcut'].filter(value => value.startsWith(prefix))
      .map(value => ({ value, label: value })),
    handler: (args, ctx) => interact(ctx, async signal => {
      const [action, ...rest] = args.trim().split(/\s+/);
      if (action === 'add') { await add(ctx, signal, args.trim().replace(/^add\s*/, '') || undefined); return; }
      if (action === 'clear') { await clear(ctx, signal); return; }
      if (action === 'remove') {
        const id = Number(rest[0]);
        if (rest.length !== 1 || !Number.isSafeInteger(id) || id < 1) { ctx.ui.notify('Use /stash remove <id>', 'warning'); return; }
        change(ctx, current => ({ ...current, stashes: current.stashes.filter(entry => entry.id !== id) }));
        return;
      }
      if (action === 'shortcut') {
        if (!ctx.isIdle()) { ctx.ui.notify('Wait until Pi is idle before changing the shortcut', 'warning'); return; }
        const shortcut = await withAbortUI(ctx.ui, signal).custom<KeyId | undefined>((tui, theme, keys, done) => createShortcutDialog({
          initialValue: activeShortcut, theme, keybindings: keys, done,
          getHeight: () => tui.terminal.rows - 2, requestRender: () => tui.requestRender(),
        }), { overlay: true, overlayOptions: { width: 62, margin: 1 } });
        if (!signal.aborted && shortcut && shortcut !== activeShortcut && change(ctx, current => ({ ...current, shortcut }))) await ctx.reload();
        return;
      }
      if (action) { ctx.ui.notify('Use /stash, /stash add [text], /stash remove <id>, /stash clear, or /stash shortcut', 'warning'); return; }
      await picker(ctx, signal);
    }),
  });
}
