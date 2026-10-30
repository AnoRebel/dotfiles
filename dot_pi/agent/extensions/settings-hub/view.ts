import { Input, ScrollView, matchesKey, sliceByColumn, truncateToWidth, visibleWidth, wrapTextWithAnsi, type Component, type Focusable, type TuiMouseEvent, type TuiMouseEventResult } from '@earendil-works/pi-tui';
import { HUB_TABS, type HubRow, type HubTab, type RowValue } from './contracts.js';
import type { HubState } from './state.js';
import { computeHubLayout, type HubRect } from './layout.js';
import type { ThemeLike } from '../atelier/src/palette.js';

export type HubAction = 'save' | 'undo' | 'defaults' | 'close' | 'handoff';
export interface SettingsHubViewOptions {
  state: HubState;
  getViewport(): { width: number; height: number };
  getTheme(): ThemeLike & { bg?(color: 'selectedBg', text: string): string; underline?(text: string): string };
  /** Cached owner metadata + local drafts only; never fetch owners or files from render. */
  getRows(tab: HubTab): HubRow[];
  isSaving(tab: HubTab): boolean;
  requestRender(): void;
  onChange(row: HubRow, value: RowValue): void;
  onReorder(row: HubRow, direction: -1 | 1): void;
  onAction(action: HubAction, command?: string): void;
  getNotice?(): string;
}
type Item = HubRow & { action?: HubAction | 'details' };
type Line = { item: Item } | { group: string };
type Hit = HubRect & ({ kind: 'row'; item: Item; direction?: -1 | 1 } | { kind: 'tab'; tab: HubTab } | { kind: 'section'; group: string } | { kind: 'search' });
const labels: Record<HubTab, string> = { general: 'General', appearance: 'Appearance', models: 'Models', tools: 'Tools & safety', helpers: 'Helpers' };
const icons: Record<HubTab, string> = { general: '⚙', appearance: '◈', models: '◇', tools: '⚒', helpers: '✧' };
const fit = (text: string, width: number): string => {
  const clipped = truncateToWidth(text, Math.max(0, width), '');
  return clipped + ' '.repeat(Math.max(0, width - visibleWidth(clipped)));
};
const inside = (rect: HubRect, x: number, y: number): boolean => x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height;
const rowLabel = (row: Item): string => row.label.replace(/^(Footer|Panel) · /, '');

export function createSettingsHubView(options: SettingsHubViewOptions): Component & Focusable {
  const { state } = options;
  const search = new Input({ prompt: '/ ', placeholder: 'Filter settings' });
  let focused = false, editingSearch = false, details = false, hover = '', reveal = true;
  let last: { key: string; layout: ReturnType<typeof computeHubLayout>; hits: Hit[]; help: HubRect; search?: HubRect } | undefined;
  const viewportKey = (): string => { const size = options.getViewport(); return `${size.width}:${size.height}`; };
  const request = (): void => { last = undefined; options.requestRender(); };
  const makeScroll = () => {
    const content = { lines: [] as string[], render: (): string[] => content.lines, invalidate() {} };
    return { content, scroll: new ScrollView(content, { scrollbar: 'hidden', follow: 'none' }) };
  };
  const lists = new Map(HUB_TABS.map(tab => [tab, makeScroll()]));
  const helps = new Map(HUB_TABS.map(tab => [tab, makeScroll()]));
  const lastSetting = new Map<HubTab, Item>();
  const list = () => lists.get(state.tab)!.scroll;
  const help = () => helps.get(state.tab)!.scroll;
  const empty: Item = { id: 'empty', label: 'No matching settings', group: '', scope: 'Owner', kind: 'readonly', value: '', help: 'Try another filter. Actions remain available.' };
  const dataRows = (): Item[] => {
    const query = state.query[state.tab].trim().toLocaleLowerCase();
    const rows = options.getRows(state.tab).filter(row => `${row.label} ${row.group}`.toLocaleLowerCase().includes(query));
    return rows.length ? rows : [empty];
  };
  const actions = (): Item[] => {
    const tab = state.tab, editable = tab === 'general' || tab === 'appearance' || tab === 'helpers';
    const available = editable && state.read()[tab] !== null;
    const make = (action: Item['action'], label: string, disabled = false): Item => ({ id: `action:${action}`, label, group: 'Actions', scope: tab === 'helpers' ? 'Session' : editable ? 'User' : 'Owner',
      kind: 'readonly', value: '', help: action === 'details' ? 'Read the selected setting help on very short screens; Escape returns.' : label,
      action, unavailable: disabled || options.isSaving(tab) ? 'Unavailable while saving or without pending changes' : undefined });
    const size = options.getViewport();
    return [
      ...(available ? [make('save', tab === 'helpers' ? 'Apply to session' : 'Save user defaults', !state.isDirty(tab)), make('undo', 'Undo', !state.isDirty(tab)), make('defaults', 'Default')] : []),
      ...(computeHubLayout(size.width, size.height, editingSearch).help.height ? [] : [make('details', 'Details')]), make('close', 'Close'),
    ];
  };
  const items = (): Item[] => {
    const all = [...dataRows(), ...actions()];
    if (!all.some(row => row.id === state.focus[state.tab])) { state.focus[state.tab] = all[0].id; reveal = true; }
    return all;
  };
  const selected = (): Item => {
    const all = items(), row = all.find(row => row.id === state.focus[state.tab])!;
    if (!row.action) lastSetting.set(state.tab, row);
    return row;
  };
  const groups = (): string[] => [...new Set(dataRows().map(row => row.group).filter(Boolean))];
  const switchTab = (tab: HubTab): void => {
    state.tab = tab; search.setValue(state.query[tab]); editingSearch = false; search.focused = false; details = false; hover = ''; reveal = false; request();
  };
  const stepTab = (delta: number): void => switchTab(HUB_TABS[(HUB_TABS.indexOf(state.tab) + delta + HUB_TABS.length) % HUB_TABS.length]);
  const jumpGroup = (group: string): void => {
    const row = dataRows().find(row => row.group === group);
    if (row) { state.focus[state.tab] = row.id; details = false; reveal = true; request(); }
  };
  const stepGroup = (direction: -1 | 1): void => {
    const all = groups(), current = selected();
    jumpGroup(all[Math.max(0, Math.min(all.length - 1, all.indexOf(current.group) + direction))]);
  };
  const activate = (item: Item): void => {
    if (item.unavailable || options.isSaving(state.tab)) return;
    if (item.action === 'details') { details = !details; request(); return; }
    if (item.action) options.onAction(item.action);
    else if (item.kind === 'handoff' && item.command) options.onAction('handoff', item.command);
    else if (item.kind === 'toggle') options.onChange(item, !item.value);
    else if (item.kind === 'choice' && item.choices?.length) options.onChange(item, item.choices[(item.choices.findIndex(choice => choice.value === item.value) + 1) % item.choices.length].value);
    request();
  };
  const move = (delta: number): void => {
    selected();
    const all = items(), index = all.findIndex(row => row.id === state.focus[state.tab]);
    state.focus[state.tab] = all[Math.max(0, Math.min(all.length - 1, index + delta))].id; reveal = true; request();
  };
  const reorder = (item: Item, direction: -1 | 1): void => {
    if (item.reorder && !item.unavailable && !options.isSaving(state.tab)) { options.onReorder(item, direction); reveal = true; request(); }
  };
  return {
    get focused() { return focused; },
    set focused(value: boolean) { focused = value; search.focused = value && editingSearch; },
    invalidate() { last = undefined; search.invalidate(); },
    handleInput(data) {
      if (editingSearch) {
        if (matchesKey(data, 'escape') || matchesKey(data, 'enter') || matchesKey(data, 'tab')) { editingSearch = false; search.focused = false; reveal = true; request(); return; }
        search.handleInput(data); state.query[state.tab] = search.getValue(); reveal = true; request(); return;
      }
      if (matchesKey(data, 'tab') || matchesKey(data, 'right')) { stepTab(1); return; }
      if (matchesKey(data, 'shift+tab') || matchesKey(data, 'left')) { stepTab(-1); return; }
      if (matchesKey(data, 'escape')) { if (details) { details = false; request(); } else options.onAction('close'); return; }
      if (data === '/') { editingSearch = true; search.setValue(state.query[state.tab]); search.focused = focused; request(); return; }
      if (details) {
        if (matchesKey(data, 'down') || matchesKey(data, 'pageDown')) help().scrollBy(matchesKey(data, 'pageDown') ? Math.max(1, help().viewportHeight) : 1);
        if (matchesKey(data, 'up') || matchesKey(data, 'pageUp')) help().scrollBy(matchesKey(data, 'pageUp') ? -Math.max(1, help().viewportHeight) : -1);
        if (matchesKey(data, 'enter')) details = false;
        request(); return;
      }
      if (matchesKey(data, 'ctrl+up') || matchesKey(data, 'ctrl+down')) { stepGroup(matchesKey(data, 'ctrl+up') ? -1 : 1); return; }
      if (matchesKey(data, 'shift+up') || matchesKey(data, 'shift+down')) { reorder(selected(), matchesKey(data, 'shift+up') ? -1 : 1); return; }
      if (matchesKey(data, 'up')) move(-1);
      else if (matchesKey(data, 'down')) move(1);
      else if (matchesKey(data, 'pageUp')) move(-Math.max(1, list().viewportHeight));
      else if (matchesKey(data, 'pageDown')) move(Math.max(1, list().viewportHeight));
      else if (matchesKey(data, 'home')) { state.focus[state.tab] = items()[0].id; reveal = true; request(); }
      else if (matchesKey(data, 'end')) { const all = items(); state.focus[state.tab] = all.at(-1)!.id; reveal = true; request(); }
      else if (matchesKey(data, 'enter') || matchesKey(data, 'space')) activate(selected());
    },
    handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
      const frame = last;
      if (event.shift || event.alt || event.ctrl) return;
      if (!frame || frame.key !== viewportKey() || event.width !== frame.layout.width) return event.type === 'wheel' ? { handled: true, render: false } : undefined;
      const hit = [...frame.hits].reverse().find(rect => inside(rect, event.x, event.y));
      if (event.type === 'move') {
        const next = hit?.kind === 'row' ? hit.item.id : '';
        if (next !== hover) { hover = next; options.requestRender(); return { handled: true, render: true }; }
        return;
      }
      if (event.type === 'wheel') {
        if (inside(frame.help, event.x, event.y)) help().scrollBy(event.wheelDelta ?? 0);
        else if (inside(frame.layout.list, event.x, event.y)) { list().scrollBy(event.wheelDelta ?? 0); state.scroll[state.tab] = list().scrollTop; reveal = false; }
        else return { handled: true, render: false };
        // Pane bounds survive scrolling; row hit maps do not. Keep wheel bursts inside the hub.
        last = { ...frame, hits: [] }; options.requestRender(); return { handled: true };
      }
      if (event.type === 'press' && event.button === 'left' && hit?.kind === 'search' && frame.search) {
        editingSearch = true; search.focused = focused;
        const result = search.handleMouse({ ...event, x: event.x - frame.search.x, y: 0, width: frame.search.width, height: 1 });
        options.requestRender(); return result;
      }
      if (event.type !== 'click' || event.button !== 'left' || !hit) return;
      if (hit.kind === 'tab') switchTab(hit.tab);
      else if (hit.kind === 'section') jumpGroup(hit.group);
      else if (hit.kind === 'search') { editingSearch = true; search.focused = focused; request(); }
      else {
        selected(); state.focus[state.tab] = hit.item.id;
        if (hit.direction) reorder(hit.item, hit.direction); else activate(hit.item);
      }
      return { handled: true, focus: true };
    },
    render(width) {
      const layout = computeHubLayout(width, options.getViewport().height, editingSearch);
      const hits: Hit[] = [], theme = options.getTheme();
      if (!layout.width || !layout.height) { last = undefined; return []; }
      const all = items(), current = selected(), rows = dataRows(), sectionNames = groups();
      const target = current.action ? lastSetting.get(state.tab) ?? current : current;
      const activeGroup = target.group;
      const bodyItems = layout.footerRows ? rows : all;
      const listRect = details ? { ...layout.list, height: 0 } : layout.list;
      const helpRect = details ? { x: layout.inset, y: layout.headerRows, width: Math.max(0, layout.width - 2 * layout.inset), height: layout.bodyHeight } : layout.help;
      const output = Array.from({ length: layout.height }, () => fit('', layout.width));
      const addHit = (hit: Hit): void => { if (hit.width > 0 && hit.height > 0) hits.push(hit); };
      const put = (x: number, y: number, text: string, size = visibleWidth(text)): void => {
        if (y < 0 || y >= layout.height || x < 0 || x >= layout.width) return;
        size = Math.min(size, layout.width - x);
        output[y] = sliceByColumn(output[y], 0, x) + fit(text, size) + sliceByColumn(output[y], x + size, layout.width);
      };
      const border = (y: number, left: string, right: string): void => put(0, y, theme.fg('border', left + '─'.repeat(layout.width - 2) + right));
      const highlight = (text: string): string => theme.bg?.('selectedBg', text) ?? text;
      if (layout.framed) {
        for (let y = 1; y < layout.height - 1; y++) { put(0, y, theme.fg('border', '│')); put(layout.width - 1, y, theme.fg('border', '│')); }
        border(0, '┌', '┐'); put(2, 0, theme.bold(theme.fg('accent', ' Settings ')), Math.min(10, layout.width - 4));
        border(2, '├', '┤'); border(layout.height - 1, '└', '┘'); border(layout.height - 3, '├', '┤');
      }
      const tabTexts = HUB_TABS.map(tab => ` ${icons[tab]} ${labels[tab]}${state.isDirty(tab) ? ' *' : ''} `);
      const tabsY = layout.framed ? 1 : 0, innerWidth = Math.max(0, layout.width - 2 * layout.inset);
      if (layout.headerRows) {
        if (visibleWidth(tabTexts.join('  ')) <= innerWidth) {
          let x = layout.inset;
          for (let i = 0; i < HUB_TABS.length; i++) {
            const text = tabTexts[i], size = visibleWidth(text), tab = HUB_TABS[i];
            put(x, tabsY, tab === state.tab ? highlight(theme.bold(theme.fg('accent', text))) : theme.fg('muted', text));
            addHit({ kind: 'tab', tab, x, y: tabsY, width: size, height: 1 }); x += size + 2;
          }
        } else {
          const size = Math.max(0, innerWidth - 2);
          put(layout.inset, tabsY, innerWidth < 2 ? '‹' : `‹${highlight(theme.bold(theme.fg('accent', fit(` ${labels[state.tab]}${state.isDirty(state.tab) ? ' *' : ''}`, size))))}›`, innerWidth);
          const i = HUB_TABS.indexOf(state.tab);
          addHit({ kind: 'tab', tab: HUB_TABS[(i + HUB_TABS.length - 1) % HUB_TABS.length], x: layout.inset, y: tabsY, width: 1, height: 1 });
          if (innerWidth >= 2) addHit({ kind: 'tab', tab: HUB_TABS[(i + 1) % HUB_TABS.length], x: layout.width - layout.inset - 1, y: tabsY, width: 1, height: 1 });
        }
      }
      let searchRect: HubRect | undefined;
      if (editingSearch || state.query[state.tab]) {
        const y = editingSearch && layout.framed ? 3 : tabsY;
        searchRect = { x: layout.inset, y, width: innerWidth, height: 1 };
        search.focused = focused && editingSearch;
        if (search.getValue() !== state.query[state.tab]) search.setValue(state.query[state.tab]);
        // A retained filter is shown in the tab line after leaving search; it never takes list space silently.
        if (editingSearch) { put(searchRect.x, y, search.render(innerWidth)[0] ?? '', innerWidth); for (let i = hits.length - 1; i >= 0; i--) if (hits[i].y === y) hits.splice(i, 1); }
        else { const text = `/ ${state.query[state.tab]}`; const size = Math.min(visibleWidth(text) + 1, Math.floor(innerWidth / 3)); searchRect = { ...searchRect, x: layout.width - layout.inset - size, width: size }; put(searchRect.x, y, theme.fg('muted', fit(text, size)), size); }
        addHit({ kind: 'search', ...searchRect });
      }
      if (!details && layout.sidebar.width) {
        const offset = Math.max(0, sectionNames.indexOf(activeGroup) - layout.sidebar.height + 1);
        for (let y = 0; y < layout.sidebar.height; y++) {
          put(layout.sidebar.x + layout.sidebar.width, layout.sidebar.y + y, theme.fg('border', '│'));
          const group = sectionNames[offset + y]; if (!group) continue;
          put(layout.sidebar.x, layout.sidebar.y + y, group === activeGroup ? theme.bold(theme.fg('accent', fit(group, layout.sidebar.width - 1))) : theme.fg('muted', fit(group, layout.sidebar.width - 1)));
          addHit({ kind: 'section', group, x: layout.sidebar.x, y: layout.sidebar.y + y, width: layout.sidebar.width, height: 1 });
        }
      } else if (!details && layout.sections.height && sectionNames.length) {
        const size = visibleWidth(sectionNames.join('  '));
        if (size <= layout.sections.width) {
          let x = layout.sections.x;
          for (const group of sectionNames) { const text = group === activeGroup ? theme.bold(theme.fg('accent', group)) : theme.fg('muted', group); put(x, layout.sections.y, text); addHit({ kind: 'section', group, x, y: layout.sections.y, width: visibleWidth(group), height: 1 }); x += visibleWidth(group) + 2; }
        } else {
          const i = Math.max(0, sectionNames.indexOf(activeGroup)), size = layout.sections.width;
          put(layout.sections.x, layout.sections.y, `‹${theme.fg('accent', fit(activeGroup, Math.max(0, size - 2)))}›`, size);
          addHit({ kind: 'section', group: sectionNames[(i + sectionNames.length - 1) % sectionNames.length], x: layout.sections.x, y: layout.sections.y, width: 1, height: 1 });
          addHit({ kind: 'section', group: sectionNames[(i + 1) % sectionNames.length], x: layout.sections.x + size - 1, y: layout.sections.y, width: 1, height: 1 });
        }
      }
      const lines: Line[] = [];
      for (const item of bodyItems) {
        if (listRect.height >= 3 && item.group && (!lines.length || ('item' in lines.at(-1)! && (lines.at(-1) as { item: Item }).item.group !== item.group))) lines.push({ group: item.group });
        lines.push({ item });
      }
      const contentWidth = Math.max(0, listRect.width - Number(layout.framed && listRect.width > 1));
      const valueColumn = Math.min(34, Math.max(2, Math.floor(contentWidth * 0.55)));
      const showReorder = (row: Item): boolean => Boolean(row.reorder && contentWidth >= 12 && (row.id === state.focus[state.tab] || row.id === hover));
      const textFor = (row: Item): string => {
        const active = row.id === state.focus[state.tab];
        const buttons = showReorder(row) ? ' [↑][↓]' : '';
        const size = contentWidth - visibleWidth(buttons);
        const value = row.choices?.find(choice => choice.value === row.value)?.label ?? (typeof row.value === 'boolean' ? row.value ? 'On' : 'Off' : row.value);
        const label = `${active ? '›' : ' '} ${rowLabel(row)}${row.unavailable ? ' (unavailable)' : ''}`;
        const text = row.action || row.id === 'empty' ? fit(label, size) : size >= 20 ? fit(label, Math.min(valueColumn, size - 6)) + fit(String(value), Math.max(0, size - Math.min(valueColumn, size - 6))) : fit(`${label}: ${value}`, size);
        const styled = row.unavailable || options.isSaving(state.tab) ? theme.fg('muted', text) : active ? theme.bold(theme.fg('accent', text)) : theme.fg('text', text);
        return (row.id === hover ? highlight(styled) : styled) + theme.fg('muted', buttons);
      };
      lists.get(state.tab)!.content.lines = lines.map(line => {
        if ('item' in line) return textFor(line.item);
        const title = theme.underline?.(line.group) ?? line.group;
        return theme.fg('dim', fit(`  ${title}`, contentWidth));
      });
      list().updateLayout(lines.length, listRect.height, request); list().scrollTo(state.scroll[state.tab]);
      const index = lines.findIndex(line => 'item' in line && line.item.id === current.id);
      if (reveal && index >= 0 && listRect.height) {
        const first = index > 0 && 'group' in lines[index - 1] ? index - 1 : index;
        if (first < list().scrollTop) list().scrollTo(first);
        if (index >= list().scrollTop + listRect.height) list().scrollTo(index - listRect.height + 1);
      }
      reveal = false; state.scroll[state.tab] = list().scrollTop;
      const listLines = list().render(contentWidth);
      for (let y = 0; y < listRect.height; y++) {
        const line = lines[list().scrollTop + y]; if (!line) continue;
        put(listRect.x, listRect.y + y, listLines[list().scrollTop + y] ?? '', contentWidth);
        if ('item' in line) {
          const row = line.item, buttons = showReorder(row);
          addHit({ kind: 'row', item: row, x: listRect.x, y: listRect.y + y, width: contentWidth, height: 1 });
          if (buttons) for (const [direction, offset] of [[-1, 6], [1, 3]] as const) addHit({ kind: 'row', item: row, direction, x: listRect.x + contentWidth - offset, y: listRect.y + y, width: 3, height: 1 });
        }
      }
      if (layout.framed && listRect.width > 1 && listRect.height && lines.length > listRect.height) {
        const thumb = Math.max(1, Math.floor(listRect.height * listRect.height / lines.length));
        const top = Math.round((listRect.height - thumb) * list().scrollTop / Math.max(1, lines.length - listRect.height));
        for (let y = 0; y < listRect.height; y++) put(listRect.x + listRect.width - 1, listRect.y + y, theme.fg(y >= top && y < top + thumb ? 'accent' : 'border', y >= top && y < top + thumb ? '┃' : '│'));
      }
      const preview = state.tab === 'appearance' && state.isDirty('appearance');
      const description = `${details ? `DETAILS · ${target.label} · Escape returns\n` : ''}${target.unavailable ? target.unavailable + '\n' : ''}${target.help}\n${target.group} · ${target.scope}${preview ? ' · Preview (unsaved)' : ''}${target.source ? ' · Canonical source: ' + target.source : ''}`;
      const helpLines = wrapTextWithAnsi(description, Math.max(1, helpRect.width));
      helps.get(state.tab)!.content.lines = helpLines.map(line => theme.fg('muted', fit(line, helpRect.width)));
      help().updateLayout(helpLines.length, helpRect.height, request);
      const renderedHelp = help().render(helpRect.width);
      for (let y = 0; y < helpRect.height; y++) put(helpRect.x, helpRect.y + y, renderedHelp[help().scrollTop + y] ?? '', helpRect.width);
      if (layout.footerRows) {
        const buttons = actions(), y = layout.framed ? layout.height - 4 : layout.height - 1;
        const buttonText = (button: Item): string => `[${button.id === current.id ? '› ' : ''}${button.label}]`;
        const buttonStyle = (button: Item, text: string): string => button.unavailable ? theme.fg('muted', text) : button.id === current.id ? theme.bold(theme.fg('accent', text)) : theme.fg('text', text);
        const total = visibleWidth(buttons.map(buttonText).join('  '));
        if (total <= innerWidth) {
          let x = layout.inset;
          for (const button of buttons) { const text = buttonText(button); put(x, y, buttonStyle(button, text)); addHit({ kind: 'row', item: button, x, y, width: visibleWidth(text), height: 1 }); x += visibleWidth(text) + 2; }
        } else {
          const button = buttons.find(row => row.id === current.id) ?? buttons[0];
          put(layout.inset, y, innerWidth < 2 ? '‹' : `‹${buttonStyle(button, fit(buttonText(button), innerWidth - 2))}›`, innerWidth);
          addHit({ kind: 'row', item: button, x: layout.inset + 1, y, width: Math.max(0, innerWidth - 2), height: 1 });
          const index = buttons.indexOf(button);
          for (const [x, target] of [[layout.inset, buttons[(index + buttons.length - 1) % buttons.length]], [layout.width - layout.inset - 1, buttons[(index + 1) % buttons.length]]] as const) addHit({ kind: 'row', item: { ...target, action: undefined, kind: 'readonly', reorder: undefined }, x, y, width: 1, height: 1 });
        }
        const status = options.isSaving(state.tab) ? 'Saving…' : state.isDirty(state.tab) ? state.tab === 'helpers' ? 'Session · pending' : 'User defaults · unsaved' : state.tab === 'helpers' ? 'Session opt-ins' : 'No pending changes';
        if (layout.framed) {
          if (total + visibleWidth(status) + 4 <= innerWidth) put(layout.width - layout.inset - visibleWidth(status), y, theme.fg('accent', status));
          put(layout.inset, layout.height - 2, theme.fg('muted', '↑↓ select · Enter change · Tab/←→ categories · Ctrl+↑↓ sections · / search · Esc close'), innerWidth);
          const notice = options.getNotice?.(); if (notice) put(layout.inset, layout.footerY, notice, innerWidth);
        } else if (layout.footerRows === 2) put(0, layout.footerY, options.getNotice?.() || theme.fg('muted', `${labels[state.tab]} · ${status} · Tab categories / search ↑↓ rows`), layout.width);
      }
      last = { key: viewportKey(), layout, hits, help: helpRect, search: searchRect };
      return output.map(line => fit(line, layout.width));
    },
  };
}
