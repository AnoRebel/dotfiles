import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { homedir } from 'node:os';
import type { ExtensionAPI, ExtensionContext, Theme } from '@earendil-works/pi-coding-agent';
import { Key, matchesKey, sliceByColumn, truncateToWidth, type TUI, type TuiMouseEvent } from '@earendil-works/pi-tui';
import { displayText, listWorkingChanges, readFileDiff, type FileChange } from './git.ts';

interface AskTarget { path: string; hunk?: string }
type ReviewTarget = AskTarget | { directory: true };
const directoryPath = (base: string, value: string) => resolve(base, value === '~' ? homedir() : value.startsWith('~/') ? homedir() + value.slice(1) : value);
const filename = (value: string) => displayText(value).replaceAll('\n', '↵');

class DiffView {
  private files: FileChange[] = [];
  private selected = 0;
  private fileTop = 0;
  private lines = ['Select a changed file'];
  private top = 0;
  private left = 0;
  private focus: 'files' | 'diff' = 'files';
  private message = 'Loading Git changes…';
  private partial = false;
  private hunk?: string;
  private disposed = false;
  private controller?: AbortController;
  private detailController?: AbortController;
  private layout?: { fileRows: number; diffStart: number; diffRows: number; titleRow: number; askStart: number };

  constructor(private tui: TUI, private theme: Theme, private cwd: string, private done: (target?: ReviewTarget) => void) {
    void this.refresh();
  }

  async refresh() {
    this.controller?.abort();
    this.detailController?.abort();
    const controller = new AbortController();
    this.controller = controller;
    const previous = this.files[this.selected]?.path;
    try {
      const result = await listWorkingChanges(this.cwd, controller.signal);
      if (controller.signal.aborted || this.disposed) return;
      this.files = result.files;
      this.partial = result.truncated;
      this.message = this.files.length ? '' : 'No Git changes';
      this.fileTop = 0;
      await this.select(Math.max(0, this.files.findIndex(file => file.path === previous)));
    } catch (error) {
      if (!controller.signal.aborted && !this.disposed) { this.files = []; this.message = `Git review failed: ${String(error)}`; this.lines = [this.message]; }
    }
    if (!controller.signal.aborted && !this.disposed) this.tui.requestRender();
  }

  async select(index: number) {
    this.selected = Math.max(0, Math.min(index, this.files.length - 1));
    this.top = 0; this.left = 0; this.hunk = undefined;
    const rows = this.layout?.fileRows ?? 5;
    if (this.selected < this.fileTop) this.fileTop = this.selected;
    if (this.selected >= this.fileTop + rows) this.fileTop = this.selected - rows + 1;
    this.detailController?.abort();
    const controller = new AbortController();
    this.detailController = controller;
    const file = this.files[this.selected];
    this.lines = [file ? 'Loading file diff…' : 'No changes to inspect'];
    this.tui.requestRender();
    if (!file) return;
    try {
      const text = await readFileDiff(this.cwd, file, controller.signal);
      if (!controller.signal.aborted && !this.disposed) this.lines = text.split('\n');
    } catch (error) {
      if (!controller.signal.aborted && !this.disposed) this.lines = [`Git review failed: ${String(error)}`];
    }
    if (!controller.signal.aborted && !this.disposed) this.tui.requestRender();
  }

  close(target?: ReviewTarget) {
    if (this.disposed) return;
    this.dispose();
    this.done(target);
  }
  private ask() {
    const file = this.files[this.selected];
    if (file) this.close({ path: file.path, ...(this.hunk ? { hunk: this.hunk } : {}) });
  }
  dispose() { this.disposed = true; this.controller?.abort(); this.detailController?.abort(); }
  invalidate() {}

  handleInput(data: string) {
    if (matchesKey(data, Key.escape) || matchesKey(data, Key.ctrl('c')) || data === 'q') return this.close();
    if (data === 'd') return this.close({ directory: true });
    if (data === 'r') { void this.refresh(); return; }
    if (data === 'a') return this.ask();
    if (matchesKey(data, Key.tab) || matchesKey(data, Key.enter)) this.focus = this.focus === 'files' ? 'diff' : 'files';
    else if (matchesKey(data, Key.left)) this.left = Math.max(0, this.left - 8);
    else if (matchesKey(data, Key.right)) this.left += 8;
    else {
      let next = this.focus === 'files' ? this.selected : this.top;
      const page = this.focus === 'files' ? this.layout?.fileRows ?? 5 : this.layout?.diffRows ?? 10;
      if (matchesKey(data, Key.up)) next--;
      else if (matchesKey(data, Key.down)) next++;
      else if (matchesKey(data, Key.pageUp)) next -= page;
      else if (matchesKey(data, Key.pageDown)) next += page;
      else if (matchesKey(data, Key.home)) next = 0;
      else if (matchesKey(data, Key.end)) next = this.focus === 'files' ? this.files.length - 1 : this.lines.length;
      else return;
      if (this.focus === 'files') { void this.select(next); return; }
      this.top = next;
    }
    this.tui.requestRender();
  }

  handleMouse(event: TuiMouseEvent) {
    const layout = this.layout;
    if (!layout) return;
    const inFiles = event.y >= 3 && event.y < 3 + layout.fileRows;
    if (event.type === 'wheel') {
      if (inFiles) this.fileTop += event.wheelDelta ?? 0;
      else { this.focus = 'diff'; this.top += event.wheelDelta ?? 0; }
      this.tui.requestRender();
      return { handled: true };
    }
    if ((event.type !== 'press' && event.type !== 'click') || event.button !== 'left') return;
    if (event.y === 0) { this.close({ directory: true }); return { handled: true }; }
    if (inFiles) { this.focus = 'files'; void this.select(this.fileTop + event.y - 3); }
    else if (event.y === layout.titleRow && event.x >= layout.askStart) { this.ask(); return { handled: true }; }
    else if (event.y >= layout.diffStart && event.y < layout.diffStart + layout.diffRows) {
      this.focus = 'diff';
      const line = this.top + event.y - layout.diffStart;
      this.hunk = this.lines.slice(0, line + 1).reverse().find(value => value.startsWith('@@'));
      this.tui.requestRender();
    }
    return { handled: true, focus: true };
  }

  render(width: number): string[] {
    const height = Math.max(1, this.tui.terminal.rows - 2);
    if (width < 12 || height < 10) { this.layout = undefined; return [truncateToWidth('Git diff · Esc closes', width)]; }
    const bodyWidth = width - 2;
    const fileRows = Math.max(1, Math.min(8, Math.floor((height - 7) * 0.35)));
    const titleRow = fileRows + 4, diffStart = titleRow + 1, diffRows = height - diffStart - 2;
    this.layout = { fileRows, titleRow, diffStart, diffRows, askStart: width - 8 };
    this.fileTop = Math.max(0, Math.min(this.fileTop, Math.max(0, this.files.length - fileRows)));
    this.top = Math.max(0, Math.min(this.top, Math.max(0, this.lines.length - diffRows)));
    const box = (line: string) => `│${truncateToWidth(line, bodyWidth, '', true)}│`;
    const border = (left: string, right: string) => this.theme.fg('border', left + '─'.repeat(bodyWidth) + right);
    const added = this.files.reduce((sum, file) => sum + file.added, 0), removed = this.files.reduce((sum, file) => sum + file.removed, 0);
    const summary = this.message || `${this.partial ? 'Partial list · ' : ''}${this.files.length} files · +${added} -${removed} · staged + unstaged`;
    const rows = Array.from({ length: fileRows }, (_, row) => {
      const index = this.fileTop + row, file = this.files[index];
      if (!file) return box('');
      const stats = file.untracked ? 'untracked' : file.binary ? 'binary' : `+${file.added} -${file.removed}`;
      const label = `${index === this.selected ? '›' : ' '} ${filename(file.path)}`;
      const text = truncateToWidth(label, Math.max(0, bodyWidth - stats.length - 1), '…', true) + ' ' + stats;
      return box(this.theme.fg(index === this.selected ? 'accent' : 'text', text));
    });
    const name = this.files[this.selected] ? filename(this.files[this.selected].path) : 'No selected file';
    const title = truncateToWidth(`${this.focus === 'diff' ? '› ' : ''}${name}`, bodyWidth - 8, '…', true) + ' [ Ask ]';
    const body = Array.from({ length: diffRows }, (_, row) => {
      const line = this.lines[this.top + row] ?? '';
      const color = line.startsWith('+') ? 'success' : line.startsWith('-') ? 'error' : line.startsWith('@@') ? 'accent' : 'text';
      return box(this.theme.fg(color, sliceByColumn(line, this.left, bodyWidth)));
    });
    const directory = this.theme.fg('border', `╭${truncateToWidth(`─ Git: ${filename(this.cwd)} · d directory`, bodyWidth, '…', true)}╮`);
    return [directory, box(this.theme.fg('accent', summary)),
      box(this.theme.fg('muted', `${this.focus === 'files' ? '›' : ' '} FILES · click / ↑↓ · wheel scrolls this list`)),
      ...rows, border('├', '┤'), box(this.theme.fg('accent', title)), ...body,
      box(this.theme.fg('muted', `Tab files/diff · a ask${this.hunk ? ' hunk' : ''} · d directory · r refresh · Esc close · ${this.top + 1}/${this.lines.length}`)), border('╰', '╯')];
  }
}

export default function (pi: ExtensionAPI) {
  let active: DiffView | undefined;
  let busy = false, sessionAlive = false;
  let reviewCwd: string | undefined;
  let lifetime = new AbortController();
  const widget = 'git-diff-launcher';

  async function openDiff(ctx: ExtensionContext, directory?: string) {
    if (active) { active.close(); return; }
    if (busy) return;
    if (!ctx.hasUI || ctx.mode !== 'tui') { ctx.ui.notify('/diff requires the terminal UI', 'warning'); return; }
    const prompt = { active: false };
    pi.events.emit('local-permissions:prompt-state', prompt);
    if (prompt.active) { ctx.ui.notify('Finish the active approval or question before opening Git diff.', 'info'); return; }
    const lease = `diff-review:${randomUUID()}`;
    busy = true;
    pi.events.emit('local-permissions:ui-lease', { id: lease, active: true });
    const signal = lifetime.signal;
    let cwd = directory?.trim() ? directoryPath(ctx.cwd, directory.trim()) : reviewCwd ?? ctx.cwd;
    try {
      for (;;) {
      if (signal.aborted) return;
      reviewCwd = cwd;
      let view: DiffView | undefined;
      let terminal: TUI['terminal'] | undefined;
      let target: ReviewTarget | undefined;
      try {
        target = await ctx.ui.custom<ReviewTarget | undefined>((tui, theme, _keys, done) => {
          terminal = tui.terminal;
          view = new DiffView(tui, theme, cwd, done);
          active = view;
          return view;
        }, { overlay: true, overlayOptions: () => {
          const columns = terminal?.columns ?? 80, rows = terminal?.rows ?? 24;
          return { anchor: columns >= 120 ? 'right-center' : 'center',
            width: columns >= 120 ? Math.min(110, Math.floor(columns * 0.48)) : Math.max(1, columns - 2),
            maxHeight: Math.max(1, rows - 2), margin: 1 };
        } });
      } finally { view?.dispose(); if (active === view) active = undefined; }
      if (signal.aborted) return;
      if (target && 'directory' in target) {
        const next = await ctx.ui.input(`Git repository directory (relative to ${filename(cwd)})`, cwd, { signal });
        if (signal.aborted) return;
        if (next?.trim()) cwd = directoryPath(cwd, next.trim());
        continue;
      }
      if (target) {
        const question = await ctx.ui.input(`Ask about ${filename(target.path)}`, 'What would you like explained?', { signal });
        if (!signal.aborted && question?.trim()) pi.sendUserMessage(`Repository: ${JSON.stringify(cwd)}\nExplain the Git changes in ${JSON.stringify(target.path)}.${target.hunk ? ` Focus on hunk ${JSON.stringify(target.hunk)}.` : ''}\n\n${question.trim()}\n\nExplain only; do not modify files.`, { deliverAs: 'followUp' });
      }
      return;
      }
    } finally {
      busy = false;
      pi.events.emit('local-permissions:ui-lease', { id: lease, active: false });
    }
  }

  pi.registerCommand('diff', {
    description: 'Review Git files and diffs: /diff [directory]; d or click header to change repository',
    handler: (args, ctx) => openDiff(ctx, args),
  });
  pi.on('session_start', (_event, ctx) => {
    lifetime.abort(); lifetime = new AbortController(); reviewCwd = undefined;
    sessionAlive = ctx.hasUI && ctx.mode === 'tui';
    if (!sessionAlive) return;
    ctx.ui.setWidget(widget, (_tui, theme) => {
      const label = '[Git diff]';
      let clickWidth = 0, mounted = true;
      return {
        render(width) {
          clickWidth = Math.max(0, Math.min(width, label.length));
          return [theme.fg('accent', truncateToWidth(label, width, ''))];
        },
        handleMouse(event: TuiMouseEvent) {
          if (!mounted || !sessionAlive || event.type !== 'press' || event.button !== 'left'
            || event.y !== 0 || event.x < 0 || event.x >= clickWidth) return;
          void openDiff(ctx).catch(() => {
            if (mounted && sessionAlive) ctx.ui.notify('Unable to open Git review. Try /diff.', 'error');
          });
          // The overlay owns focus; never move it back to this launcher.
          return { handled: true, render: false };
        },
        invalidate() {},
        dispose() { mounted = false; clickWidth = 0; },
      };
    }, { placement: 'belowEditor' });
  });
  pi.on('tool_result', event => { if (active && ['write', 'edit', 'bash'].includes(event.toolName)) void active.refresh(); });
  pi.on('session_shutdown', (_event, ctx) => {
    sessionAlive = false; lifetime.abort();
    active?.close();
    if (ctx.hasUI && ctx.mode === 'tui') ctx.ui.setWidget(widget, undefined);
  });
}
