// Adapted from @utpalsinghdev/pi-prompt-stash (MIT); see ../LICENSE.
import type { Theme } from '@earendil-works/pi-coding-agent';
import { type Component, type Focusable, Input, matchesKey, stripTerminalSequences, truncateToWidth, wrapTextWithAnsi } from '@earendil-works/pi-tui';
import { renderDialog } from './dialog.ts';
import type { StashEntry } from './store.ts';

export type PickerAction = number | 'add' | 'clear' | undefined;
interface PickerOptions {
  stashes: StashEntry[];
  theme: Theme;
  getHeight(): number;
  requestRender(): void;
  onDelete(id: number): boolean;
  done(action: PickerAction): void;
}
function preview(text: string): string {
  return stripTerminalSequences(text).replace(/\r\n?/g, '\n').replace(/\t/g, '  ')
    .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '').trim();
}

export function createStashPicker(options: PickerOptions): Component & Focusable {
  const { theme, done } = options;
  const input = new Input();
  let entries = [...options.stashes].reverse(), index = 0, error = '';
  const filtered = () => {
    const words = input.getValue().toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
    return entries.filter(entry => words.every(word => entry.text.toLocaleLowerCase().includes(word)));
  };
  return {
    get focused() { return input.focused; },
    set focused(value) { input.focused = value; },
    render(width) {
      const height = Math.max(0, options.getHeight());
      if (width <= 0 || height <= 0) return [];
      if (width < 12 || height < 8) return [truncateToWidth('Stash · enlarge terminal · Esc closes', width, '', true)];
      const contentWidth = width - 4;
      const matches = filtered();
      const footer = wrapTextWithAnsi(theme.fg('dim', '↑↓ select · Enter restore · Ctrl+N add · Ctrl+D remove · Ctrl+X clear · Esc close'), contentWidth);
      const search = input.render(Math.max(1, contentWidth - 8)).map(line => theme.fg('muted', 'Search: ') + line);
      const available = Math.max(1, height - 5 - search.length - Math.min(footer.length, 2));
      const body: string[] = [];
      const text = preview(matches[index]?.text ?? '');
      const listWidth = contentWidth >= 68 ? Math.min(32, Math.floor(contentWidth * 0.35)) : contentWidth;
      const listHeight = contentWidth >= 68 ? Math.min(16, available) : Math.max(1, Math.floor(available / 2));
      const start = Math.max(0, Math.min(index - Math.floor(listHeight / 2), matches.length - listHeight));
      const rows = matches.slice(start, start + listHeight).map((entry, offset) => {
        const selected = start + offset === index;
        const title = preview(entry.text).split('\n').find(line => line.trim()) ?? '(Empty prompt)';
        const line = truncateToWidth(`${selected ? '> ' : '  '}#${entry.id} ${title}`, listWidth, '…', true);
        return theme.fg(selected ? 'accent' : 'text', line);
      });
      if (!matches.length) rows.push(theme.fg('dim', entries.length ? 'No matching prompts' : 'No stashed prompts · Ctrl+N to add'));
      if (contentWidth >= 68) {
        const detailWidth = contentWidth - listWidth - 3;
        const detail = wrapTextWithAnsi(text, detailWidth);
        const count = Math.min(listHeight, Math.max(rows.length, Math.min(8, detail.length)));
        for (let row = 0; row < count; row++) body.push(
          truncateToWidth(rows[row] ?? '', listWidth, '', true) + theme.fg('dim', ' │ ') + theme.fg('text', detail[row] ?? ''));
      } else {
        body.push(...rows);
        const detailHeight = available - body.length - 1;
        if (detailHeight > 0 && text) body.push(theme.fg('dim', '─'.repeat(contentWidth)), ...wrapTextWithAnsi(text, contentWidth).slice(0, detailHeight));
      }
      return renderDialog({ theme, width, title: 'Stashed prompts',
        position: `${matches.length ? index + 1 : 0}/${matches.length} · ${entries.length} saved`,
        body: [...search, ...body], footer: error ? [theme.fg('error', error)] : footer.slice(0, 2),
      }).slice(0, height);
    },
    invalidate() { input.invalidate(); },
    handleInput(data) {
      const matches = filtered();
      if (matchesKey(data, 'escape') || matchesKey(data, 'ctrl+c')) { done(undefined); return; }
      if (matchesKey(data, 'enter')) { if (matches[index]) done(matches[index].id); return; }
      if (matchesKey(data, 'ctrl+n')) { done('add'); return; }
      if (matchesKey(data, 'ctrl+x')) { done('clear'); return; }
      error = '';
      if (matchesKey(data, 'up')) index = Math.max(0, index - 1);
      else if (matchesKey(data, 'down')) index = Math.max(0, Math.min(matches.length - 1, index + 1));
      else if (matchesKey(data, 'ctrl+d')) {
        const selected = matches[index];
        if (selected && options.onDelete(selected.id)) {
          entries = entries.filter(entry => entry.id !== selected.id);
          index = Math.max(0, Math.min(filtered().length - 1, index));
        } else if (selected) error = 'Could not remove prompt. Nothing changed.';
      } else {
        const before = input.getValue();
        input.handleInput(data);
        if (input.getValue() !== before) index = 0;
      }
      options.requestRender();
    },
  };
}
