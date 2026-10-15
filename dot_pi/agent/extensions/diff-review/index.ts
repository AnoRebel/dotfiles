import type { ExtensionAPI, Theme } from '@earendil-works/pi-coding-agent';
import { Key, matchesKey, sliceByColumn, truncateToWidth, type TUI } from '@earendil-works/pi-tui';
import { readWorkingDiff } from './git.ts';

class DiffView {
  private lines = ['Loading Git changes…'];
  private top = 0;
  private left = 0;
  private page = 1;
  private disposed = false;
  private controller?: AbortController;

  constructor(private tui: TUI, private theme: Theme, private cwd: string, private done: () => void) {
    void this.refresh();
  }

  async refresh() {
    this.controller?.abort();
    const controller = new AbortController();
    this.controller = controller;
    try {
      const text = await readWorkingDiff(this.cwd, controller.signal);
      if (!controller.signal.aborted && !this.disposed) this.lines = text.split('\n');
    } catch (error) {
      if (!controller.signal.aborted && !this.disposed) this.lines = [`Git review failed: ${String(error)}`];
    }
    if (!controller.signal.aborted && !this.disposed) this.tui.requestRender();
  }

  close() {
    if (this.disposed) return;
    this.dispose();
    this.done();
  }

  dispose() {
    this.disposed = true;
    this.controller?.abort();
  }

  invalidate() {}

  handleInput(data: string) {
    if (matchesKey(data, Key.escape) || matchesKey(data, Key.ctrl('c')) || data === 'q') return this.close();
    if (data === 'r') { void this.refresh(); return; }
    if (matchesKey(data, Key.up)) this.top--;
    else if (matchesKey(data, Key.down)) this.top++;
    else if (matchesKey(data, Key.pageUp)) this.top -= this.page;
    else if (matchesKey(data, Key.pageDown)) this.top += this.page;
    else if (matchesKey(data, Key.home)) this.top = 0;
    else if (matchesKey(data, Key.end)) this.top = this.lines.length;
    else if (matchesKey(data, Key.left)) this.left = Math.max(0, this.left - 8);
    else if (matchesKey(data, Key.right)) this.left += 8;
    else return;
    this.tui.requestRender();
  }

  render(width: number): string[] {
    const height = Math.max(1, this.tui.terminal.rows - 2);
    if (width < 4 || height < 4) return [truncateToWidth('Git diff · Esc closes', width)];
    const bodyWidth = width - 2;
    this.page = height - 4;
    this.top = Math.max(0, Math.min(this.top, Math.max(0, this.lines.length - this.page)));
    const box = (line: string) => `│${truncateToWidth(line, bodyWidth, '', true)}│`;
    const body = this.lines.slice(this.top, this.top + this.page).map(line => {
      const color = line.startsWith('+') ? 'success' : line.startsWith('-') ? 'error'
        : line.startsWith('@@') ? 'accent' : 'text';
      return box(this.theme.fg(color, sliceByColumn(line, this.left, bodyWidth)));
    });
    return [
      this.theme.fg('border', '╭' + '─'.repeat(bodyWidth) + '╮'),
      box(this.theme.fg('accent', ' Working-tree diff')),
      ...body,
      box(this.theme.fg('muted', ` r refresh · Esc close · ↑↓ PgUp/PgDn · ←→ · ${this.top + 1}/${this.lines.length}`)),
      this.theme.fg('border', '╰' + '─'.repeat(bodyWidth) + '╯'),
    ];
  }
}

export default function (pi: ExtensionAPI) {
  let active: DiffView | undefined;
  pi.registerCommand('diff', {
    description: 'Review staged/unstaged Git changes in a responsive overlay (read-only)',
    handler: async (_args, ctx) => {
      if (active) { active.close(); return; }
      if (!ctx.hasUI || ctx.mode !== 'tui') { ctx.ui.notify('/diff requires the terminal UI', 'warning'); return; }
      let view: DiffView | undefined;
      let terminal: TUI['terminal'] | undefined;
      try {
        await ctx.ui.custom<void>((tui, theme, _keys, done) => {
          terminal = tui.terminal;
          view = new DiffView(tui, theme, ctx.cwd, () => done());
          active = view;
          return view;
        }, {
          overlay: true,
          overlayOptions: () => {
            const columns = terminal?.columns ?? 80;
            const rows = terminal?.rows ?? 24;
            return { anchor: columns >= 120 ? 'right-center' : 'center',
              width: columns >= 120 ? Math.min(90, Math.floor(columns * 0.45)) : Math.max(1, columns - 2),
              maxHeight: Math.max(1, rows - 2), margin: 1 };
          },
        });
      } finally {
        view?.dispose();
        if (active === view) active = undefined;
      }
    },
  });
  pi.on('session_shutdown', () => active?.close());
}
