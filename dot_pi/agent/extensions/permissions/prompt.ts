import type { Theme } from '@earendil-works/pi-coding-agent';
import { CURSOR_MARKER, Editor, SelectList, ScrollView, matchesKey, truncateToWidth, visibleWidth, wrapTextWithAnsi, type SelectListTheme, type TUI, type TuiMouseEvent, type TuiMouseEventResult } from '@earendil-works/pi-tui';
import type { Request } from './policy.ts';

export type PermissionAction = 'Allow once' | 'Deny' | 'Remember permission…' | 'Allow all for this session…' | 'Other…';
export interface PromptReply { action: PermissionAction; note?: string }
const ACTIONS = ['Allow once', 'Deny', 'Remember permission…', 'Allow all for this session…', 'Other…', 'View full request'] as const;
const safe = (text: string) => text.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`).replaceAll('\t', '    ');

/** One abort-owned interaction; notes never authorize anything on their own. */
export class PermissionPrompt {
  private list: SelectList;
  private listTheme: SelectListTheme;
  private editor: Editor;
  private notes = new Map<string, string>();
  private editing: string | undefined;
  private noteError = '';
  private inspecting = false;
  private listY = 0;
  private contentX = 0;
  private contentWidth = 0;
  private editorY = 0;
  private editorOffset = 0;
  private editorHeight = 0;
  private listHeight = 0;
  private maxVisible = 6;
  private focus = false;
  private finished = false;
  private inspector: ScrollView;
  private inspectorRows: string[] = [];
  private page = 1;

  constructor(private tui: TUI, private theme: Theme, request: Request, private title: string,
    private done: (reply: PromptReply | undefined) => void) {
    this.listTheme = {
      selectedPrefix: text => theme.fg('accent', text), selectedText: text => theme.fg('accent', text),
      description: text => theme.fg('muted', text), scrollInfo: text => theme.fg('dim', text), noMatch: text => theme.fg('dim', text),
    };
    this.list = this.makeList();
    this.editor = new Editor(tui, { borderColor: text => theme.fg('accent', text), selectList: this.listTheme });
    this.editor.onSubmit = text => {
      if (this.editing === undefined) return;
      if (text.trim().length > 8192) {
        this.noteError = 'Note exceeds 8192 characters. Shorten it or Esc to discard.';
        this.tui.requestRender(); return;
      }
      this.notes.set(this.editing, text.trim());
      this.editing = undefined;
      this.editor.focused = false;
      this.tui.requestRender();
    };
    const full = safe(JSON.stringify(request, null, 2));
    this.inspector = new ScrollView({ render: width => wrapTextWithAnsi(full, Math.max(1, width)), invalidate() {} }, { scrollbar: 'hidden' });
  }
  get focused(): boolean { return this.focus; }
  set focused(value: boolean) { this.focus = value; this.editor.focused = value && this.editing !== undefined; }
  private finish(reply: PromptReply | undefined): void {
    if (this.finished) return;
    this.finished = true;
    this.done(reply);
  }
  private makeList(): SelectList {
    const list = new SelectList(ACTIONS.map(value => ({ value, label: value })), this.maxVisible, this.listTheme);
    list.onCancel = () => this.finish(undefined);
    list.onSelect = ({ value }) => {
      if (value === 'View full request') { this.inspecting = true; this.inspector.scrollToStart(); }
      else if (value === 'Other…' && !this.notes.get(value)) this.edit(value);
      else this.finish({ action: value as PermissionAction, ...(this.notes.get(value) ? { note: this.notes.get(value) } : {}) });
      this.tui.requestRender();
    };
    return list;
  }
  private edit(action = this.list.getSelectedItem()?.value): void {
    if (!action || action === 'View full request') return;
    this.editing = action;
    this.noteError = '';
    this.editor.setText(this.notes.get(action) ?? '');
    this.editor.focused = this.focus;
    this.tui.requestRender();
  }
  render(width: number): string[] {
    if (width <= 0) return [];
    // Match the overlay's height cap so the host never crops its footer or border.
    const rows = Math.max(1, Math.min(this.tui.terminal.rows - 2, Math.floor(this.tui.terminal.rows * .85)));
    const framed = width >= 6 && rows >= 7;
    this.contentX = framed ? 2 : 0;
    this.contentWidth = framed ? width - 4 : width;
    const height = rows - (framed ? 2 : 0);
    const cut = (text: string) => truncateToWidth(text, this.contentWidth, '…');
    const heading = (text: string) => cut(this.theme.fg('accent', this.theme.bold(text)));
    const help = (text: string) => cut(this.theme.fg('dim', text));
    const frame = (body: string[]): string[] => {
      const lines = body.slice(0, height).map(cut);
      if (!framed) return lines;
      const border = (text: string) => this.theme.fg('borderAccent', text);
      return [border('╭' + '─'.repeat(width - 2) + '╮'),
        ...lines.map(line => border('│') + ' ' + line + ' '.repeat(this.contentWidth - visibleWidth(line) + 1) + border('│')),
        border('╰' + '─'.repeat(width - 2) + '╯')];
    };
    if (this.inspecting) {
      this.page = Math.max(1, height - 2);
      this.inspectorRows = this.inspector.render(this.contentWidth);
      this.inspector.updateLayout(this.inspectorRows.length, this.page, () => this.tui.requestRender());
      return frame([heading('Inspect only · full request'), ...this.inspectorRows.slice(this.inspector.scrollTop, this.inspector.scrollTop + this.page),
        help('Esc back · ↑↓ / PgUp/PgDn · Home/End')]);
    }
    if (this.editing !== undefined) {
      this.editorY = (framed ? 1 : 0) + 2;
      const editor = this.editor.render(this.contentWidth);
      this.editorHeight = Math.max(1, height - 3);
      const cursor = editor.findIndex(line => line.includes(CURSOR_MARKER));
      this.editorOffset = Math.max(0, Math.min(editor.length - this.editorHeight, cursor - this.editorHeight + 1));
      return frame([heading(`Note for ${this.editing}`),
        cut(this.theme.fg(this.noteError ? 'error' : 'muted', this.noteError || 'Guidance only; not an enforced restriction.')),
        ...editor.slice(this.editorOffset, this.editorOffset + this.editorHeight),
        help('Enter saves · Esc discards')]);
    }
    const title = this.title.split('\n').slice(0, Math.min(2, Math.max(1, height - 4)))
      .map((line, i) => i === 0 ? heading(line) : cut(this.theme.fg('muted', line)));
    const choiceRows = Math.max(1, height - title.length - 3);
    const maxVisible = Math.max(1, Math.min(ACTIONS.length, choiceRows - (choiceRows < ACTIONS.length ? 1 : 0)));
    if (maxVisible !== this.maxVisible) {
      const index = ACTIONS.findIndex(action => action === this.list.getSelectedItem()?.value);
      this.maxVisible = maxVisible;
      this.list = this.makeList(); this.list.setSelectedIndex(Math.max(0, index));
    }
    const choices = this.list.render(this.contentWidth);
    this.listY = (framed ? 1 : 0) + title.length + 1; this.listHeight = choices.length;
    const note = this.notes.get(this.list.getSelectedItem()?.value ?? '');
    return frame([...title, '', ...choices,
      cut(this.theme.fg('muted', note ? `Note: ${safe(note).replaceAll('\n', ' ')}` : 'Notes are guidance, not enforced restrictions.')),
      help('Esc cancel · ↑↓ choose · Enter confirm · Tab/N note · V inspect')]);
  }
  invalidate(): void { this.list.invalidate(); this.editor.invalidate(); this.inspector.invalidate(); }
  handleInput(data: string): void {
    if (this.finished) return;
    if (this.editing !== undefined) {
      if (matchesKey(data, 'escape')) { this.editing = undefined; this.editor.focused = false; }
      else if (matchesKey(data, 'ctrl+c')) this.finish(undefined);
      else this.editor.handleInput(data);
    } else if (this.inspecting) {
      if (matchesKey(data, 'escape') || data === 'v') this.inspecting = false;
      else if (matchesKey(data, 'ctrl+c')) this.finish(undefined);
      else if (matchesKey(data, 'up')) this.inspector.scrollBy(-1);
      else if (matchesKey(data, 'down')) this.inspector.scrollBy(1);
      else if (matchesKey(data, 'pageUp')) this.inspector.scrollBy(-this.page);
      else if (matchesKey(data, 'pageDown')) this.inspector.scrollBy(this.page);
      else if (matchesKey(data, 'home')) this.inspector.scrollToStart();
      else if (matchesKey(data, 'end')) this.inspector.scrollToEnd();
    } else if (matchesKey(data, 'tab') || data === 'n' || data === 'N') this.edit();
    else if (data === 'v' || data === 'V') this.inspecting = true;
    else this.list.handleInput(data);
    this.tui.requestRender();
  }
  handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
    if (this.finished || event.shift || event.alt || event.ctrl || event.type === 'drag') return;
    if (this.inspecting) {
      if (event.type === 'wheel') { this.inspector.scrollBy(event.wheelDelta ?? 0); return { handled: true, render: true }; }
      return;
    }
    if (event.x < this.contentX || event.x >= this.contentX + this.contentWidth) return;
    if (this.editing !== undefined) {
      if (event.y < this.editorY || event.y >= this.editorY + this.editorHeight) return;
      return this.editor.handleMouse({ ...event, x: event.x - this.contentX, y: event.y - this.editorY + this.editorOffset, width: this.contentWidth });
    }
    if (event.y < this.listY || event.y >= this.listY + this.listHeight) return;
    return this.list.handleMouse({ ...event, x: event.x - this.contentX, y: event.y - this.listY });
  }
}
