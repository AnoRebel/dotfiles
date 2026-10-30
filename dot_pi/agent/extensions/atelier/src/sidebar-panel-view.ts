import { matchesKey, truncateToWidth, wrapTextWithAnsi } from '@earendil-works/pi-tui';

export interface SidebarPanelGeometry {
  id: string;
  header: number;
  bottom: number;
  bodyTop: number;
  bodyRows: number;
  totalRows: number;
}
export interface SidebarPanelViewState {
  active: boolean;
  keyboard: boolean;
  collapsed: Set<string>;
  expanded: Set<string>;
  offsets: Map<string, number>;
  selected?: string;
  scroll: number;
  ids: string[];
  panels: SidebarPanelGeometry[];
  height: number;
  totalHeight: number;
  ensureVisible: boolean;
  graphicsClipped: boolean;
}
export function createSidebarPanelViewState(): SidebarPanelViewState {
  return { active: false, keyboard: false, collapsed: new Set(), expanded: new Set(), offsets: new Map(),
    scroll: 0, ids: [], panels: [], height: 0, totalHeight: 0, ensureVisible: false, graphicsClipped: false };
}
export function toggleSidebarPanel(view: SidebarPanelViewState, id: string): void {
  view.active = true; view.selected = id; view.ensureVisible = true;
  if (view.expanded.delete(id)) view.collapsed.add(id);
  else { view.collapsed.delete(id); view.expanded.add(id); }
  view.offsets.set(id, 0);
}

/** Never let a partial native placement bleed into another panel; ask the caller for its text plot. */
export function clipSidebarRows(rows: readonly string[], start: number, count: number, onClipped?: () => void): string[] {
  const end = start + count;
  const visible = rows.slice(start, end);
  for (let row = 0; row < rows.length; row++) {
    const original = rows[row] ?? '';
    if (!original.includes('\x1b_G')) continue;
    const imageRows = Number(/,r=(\d+)(?:,|;)/.exec(original)?.[1] ?? 1);
    if (row >= end || row + imageRows <= start) continue;
    if (row < start || row + imageRows > end) {
      onClipped?.();
      if (row >= start) visible[row - start] = original.replace(/\x1b_G[\s\S]*?\x1b\\/g, '');
    }
  }
  return visible;
}

export interface SidebarPanelContent {
  id: string;
  title: string;
  rows: string[];
  compact: string[];
}
export function renderSidebarPanelView(
  panels: readonly SidebarPanelContent[], view: SidebarPanelViewState, width: number, height: number,
  draw: (panel: SidebarPanelContent, title: string, rows: string[]) => string[],
): string[] {
  view.ids = panels.map(panel => panel.id);
  if (!view.ids.includes(view.selected ?? '')) view.selected = view.ids[0];
  const all: string[] = view.keyboard
    ? [truncateToWidth(width < 40 ? '↑↓ · ↵ fold · PgUp/Dn · Esc' : '↑↓ panel · ↵ fold · PgUp/Dn · Esc back', width, ''), ''] : [];
  const geometry: SidebarPanelGeometry[] = [];
  for (const panel of panels) {
    const expanded = view.expanded.has(panel.id);
    const source = expanded ? panel.rows : panel.compact.length ? panel.compact : panel.rows.slice(0, 2);
    const rows = expanded ? source.flatMap(row => row.includes('\x1b_G') ? [row] : wrapTextWithAnsi(row, Math.max(1, width - 4))) : source;
    const budget = Math.min(rows.length, Math.max(1, height - (view.keyboard ? 7 : 5)));
    const offset = Math.max(0, Math.min(view.offsets.get(panel.id) ?? 0, rows.length - budget));
    view.offsets.set(panel.id, offset);
    const position = rows.length > budget ? ` ${offset + 1}–${offset + budget}/${rows.length}` : '';
    const glyph = expanded ? '▾' : '▸';
    const marker = view.keyboard && view.selected === panel.id ? '› ' : '';
    const title = truncateToWidth(`${marker}${glyph} ${panel.title}${position}`, Math.max(1, width - 7), '…');
    const frame = draw(panel, title, clipSidebarRows(rows, offset, budget, () => { view.graphicsClipped = true; }));
    const top = all.length;
    all.push(...frame);
    geometry.push({ id: panel.id, header: top, bottom: all.length, bodyTop: top + 1, bodyRows: budget, totalRows: rows.length });
  }
  view.height = height; view.totalHeight = all.length;
  if (view.ensureVisible) {
    const target = geometry.find(panel => panel.id === view.selected);
    if (target && target.header < view.scroll) view.scroll = target.header;
    else if (target && target.header >= view.scroll + height) view.scroll = target.header - Math.max(0, height - 3);
    view.ensureVisible = false;
  }
  view.scroll = Math.max(0, Math.min(view.scroll, Math.max(0, all.length - height)));
  view.panels = geometry.map(panel => ({ ...panel, header: panel.header - view.scroll,
    bottom: panel.bottom - view.scroll, bodyTop: panel.bodyTop - view.scroll }));
  return clipSidebarRows(all, view.scroll, height, () => { view.graphicsClipped = true; });
}

export function scrollSidebarPanel(view: SidebarPanelViewState, id: string | undefined, delta: number): void {
  view.active = true;
  const panel = view.panels.find(panel => panel.id === id);
  if (panel) {
    const previous = view.offsets.get(panel.id) ?? 0;
    const next = Math.max(0, Math.min(previous + delta, Math.max(0, panel.totalRows - panel.bodyRows)));
    if (next !== previous) { view.offsets.set(panel.id, next); return; }
  }
  view.scroll = Math.max(0, Math.min(view.scroll + delta, Math.max(0, view.totalHeight - view.height)));
}

export function handleSidebarPanelKey(view: SidebarPanelViewState, data: string): boolean {
  if (!view.keyboard) return false;
  if (matchesKey(data, 'escape') || matchesKey(data, 'ctrl+c')) { view.keyboard = false; return true; }
  view.active = true;
  const index = Math.max(0, view.ids.indexOf(view.selected ?? ''));
  if (matchesKey(data, 'up')) { view.selected = view.ids[Math.max(0, index - 1)]; view.ensureVisible = true; }
  else if (matchesKey(data, 'down')) { view.selected = view.ids[Math.min(view.ids.length - 1, index + 1)]; view.ensureVisible = true; }
  else if (matchesKey(data, 'enter') || matchesKey(data, 'space')) { if (view.selected) toggleSidebarPanel(view, view.selected); }
  else if (matchesKey(data, 'pageUp')) scrollSidebarPanel(view, view.selected, -Math.max(1, view.height - 5));
  else if (matchesKey(data, 'pageDown')) scrollSidebarPanel(view, view.selected, Math.max(1, view.height - 5));
  return true;
}
