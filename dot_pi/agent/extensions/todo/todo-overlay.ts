/** Local renderer adapted from @juicesharp/rpiv-todo 2.13.8 (MIT, see LICENSE).
 * Store, formatting, translations, tool and lifecycle remain upstream-owned.
 */
import type { ExtensionUIContext, Theme } from '@earendil-works/pi-coding-agent';
import { type TUI, type TuiMouseEvent, truncateToWidth } from '@earendil-works/pi-tui';
import { COLLAPSE_KEY_OFF, resolveCollapseKey } from '../../npm/node_modules/@juicesharp/rpiv-todo/config.js';
import { t } from '../../npm/node_modules/@juicesharp/rpiv-todo/state/i18n-bridge.js';
import { selectHasActive, selectShowTaskIds, selectTodoCounts } from '../../npm/node_modules/@juicesharp/rpiv-todo/state/selectors.js';
import { getRenderState } from '../../npm/node_modules/@juicesharp/rpiv-todo/state/store.js';
import { formatOverlayTaskLine } from '../../npm/node_modules/@juicesharp/rpiv-todo/view/format.js';

const WIDGET_KEY = 'rpiv-todos';
export class TodoOverlay {
  constructor(private readonly isInlineHidden: () => boolean = () => false) {}
  private uiCtx: ExtensionUIContext | undefined;
  private widgetRegistered = false;
  private tui: TUI | undefined;
  private completedTaskIdsPendingHide = new Set<number>();
  private hiddenCompletedTaskIds = new Set<number>();
  private lastNextId: number | undefined;
  private collapsed = true;
  private scroll = 0;
  private maxScroll = 0;

  setUICtx(ctx: ExtensionUIContext): void {
    if (ctx !== this.uiCtx) {
      this.uiCtx = ctx;
      this.widgetRegistered = false;
      this.tui = undefined;
      this.scroll = 0;
    }
  }

  update(): void {
    if (!this.uiCtx) return;
    if (this.selectOverlayTasks(this.getSnapshot()).length === 0) {
      if (this.widgetRegistered) this.uiCtx.setWidget(WIDGET_KEY, undefined);
      this.widgetRegistered = false;
      this.tui = undefined;
      return;
    }
    if (!this.widgetRegistered) {
      this.uiCtx.setWidget(WIDGET_KEY, (tui, theme) => {
        this.tui = tui;
        return {
          render: (width: number) => {
            // Render first so completed-task retirement stays canonical even while hidden.
            const rows = this.renderWidget(this.uiCtx?.theme ?? theme, width);
            return this.isInlineHidden() ? [] : rows;
          },
          invalidate() {},
          handleMouse: (event: TuiMouseEvent) => {
            if (event.shift || event.alt || event.ctrl) return;
            if (event.type === 'click' && event.button === 'left' && event.y === 0) {
              this.toggleCollapse();
              return { handled: true, render: true };
            }
            if (!this.collapsed && event.type === 'wheel' && this.maxScroll > 0) {
              this.scroll = Math.max(0, Math.min(this.maxScroll, this.scroll + (event.wheelDelta ?? 0)));
              this.tui?.requestRender();
              return { handled: true, render: true };
            }
          },
        };
      }, { placement: 'aboveEditor' });
      this.widgetRegistered = true;
    } else this.tui?.requestRender();
  }

  resetCompletedDisplayState(): void {
    this.completedTaskIdsPendingHide.clear();
    this.hiddenCompletedTaskIds.clear();
    this.lastNextId = undefined;
    this.scroll = 0;
  }
  hideCompletedTasksFromPreviousTurn(): void {
    for (const id of this.completedTaskIdsPendingHide) this.hiddenCompletedTaskIds.add(id);
    this.completedTaskIdsPendingHide.clear();
    this.tui?.requestRender();
  }
  toggleCollapse(): void {
    this.collapsed = !this.collapsed;
    this.scroll = 0;
    this.tui?.requestRender(true);
  }
  isRegistered(): boolean { return this.widgetRegistered; }

  private getSnapshot() {
    const state = getRenderState();
    if (this.lastNextId !== undefined && state.nextId < this.lastNextId) this.resetCompletedDisplayState();
    this.lastNextId = state.nextId;
    const completed = new Set(state.tasks.filter(task => task.status === 'completed').map(task => task.id));
    for (const id of this.completedTaskIdsPendingHide) if (!completed.has(id)) this.completedTaskIdsPendingHide.delete(id);
    for (const id of this.hiddenCompletedTaskIds) if (!completed.has(id)) this.hiddenCompletedTaskIds.delete(id);
    return { tasks: [...state.tasks], nextId: state.nextId };
  }
  private selectOverlayTasks(snapshot: ReturnType<TodoOverlay['getSnapshot']>) {
    return snapshot.tasks.filter(task => task.status !== 'deleted' && !(task.status === 'completed' && this.hiddenCompletedTaskIds.has(task.id)));
  }
  private renderWidget(theme: Theme, width: number): string[] {
    const snapshot = this.getSnapshot();
    const tasks = this.selectOverlayTasks(snapshot);
    if (!tasks.length) return [];
    const state = { tasks, nextId: snapshot.nextId };
    const counts = selectTodoCounts(state);
    const active = selectHasActive(state);
    const color = active ? 'accent' : 'dim';
    const truncate = (text: string) => truncateToWidth(text, width, '…');
    const key = resolveCollapseKey();
    const hint = this.collapsed && key !== COLLAPSE_KEY_OFF
      ? ` · ${t('overlay.expandHint', '{key} to expand').replace('{key}', key)}` : '';
    const heading = `${active ? '●' : '○'} ${t('overlay.heading', 'Todos')} (${counts.completed}/${counts.total}) ${this.collapsed ? '▸' : '▾'}`;
    const lines = [truncate(theme.fg(color, heading) + theme.fg('dim', hint))];
    const showIds = selectShowTaskIds(state);
    const ordered = this.collapsed
      ? [...tasks.filter(task => task.status === 'in_progress'), ...tasks.filter(task => task.status === 'pending')]
      : tasks;
    // shortcut: reserve ten terminal rows for other chrome; /todos remains the full keyboard view if widgets compete for space.
    const budget = this.collapsed ? 2 : Math.max(1, (this.tui?.terminal.rows ?? 24) - 13);
    this.maxScroll = this.collapsed ? 0 : Math.max(0, ordered.length - budget);
    this.scroll = Math.max(0, Math.min(this.scroll, this.maxScroll));
    const visible = ordered.slice(this.scroll, this.scroll + budget);
    for (const task of visible) lines.push(truncate(`${theme.fg('dim', '├─')} ${formatOverlayTaskLine(task, theme, showIds)}`));
    // Completed totals are visible even in compact mode; retire them on the next turn, as upstream does.
    for (const task of tasks) if (task.status === 'completed') this.completedTaskIdsPendingHide.add(task.id);
    const hidden = tasks.length - visible.length;
    if (hidden > 0) {
      const range = !this.collapsed ? ` · ${this.scroll + 1}–${this.scroll + visible.length}/${tasks.length} · /todos` : '';
      lines.push(truncate(theme.fg('dim', `└─ +${hidden} ${t('overlay.more', 'more')}${range}`)));
    } else if (lines.length > 1) lines[lines.length - 1] = lines[lines.length - 1]!.replace('├─', '└─');
    lines.push('');
    return lines;
  }
  dispose(): void {
    try { this.uiCtx?.setWidget(WIDGET_KEY, undefined); }
    finally {
      this.widgetRegistered = false;
      this.tui = undefined;
      this.uiCtx = undefined;
      this.collapsed = true;
      this.resetCompletedDisplayState();
    }
  }
}
