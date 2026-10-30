import { getAgentDir, SettingsManager, type ExtensionAPI, type ExtensionContext } from '@earendil-works/pi-coding-agent';
import { Editor, SelectList, stripTerminalSequences, truncateToWidth, type Component, type Focusable } from '@earendil-works/pi-tui';
import { applyDisplayTemplate, derivePresetIdentity } from '../atelier/src/display.js';
import { getDisplaySettingsViewportHeight } from '../atelier/src/settings-workspace.js';
import { createGeneralBackend, discoverSettingsOwners, buildHubRows, resolveHubHandoff } from './providers.js';
import { createHubState } from './state.js';
import { createSettingsHubView, type HubAction } from './view.js';
import type { AppearancePreview, HubRow, EditableTab, HubEdit } from './contracts.js';

const safeError = (error: unknown): string => error instanceof SyntaxError ? 'Invalid settings JSON; fix the file before saving.'
  : stripTerminalSequences(error instanceof Error ? error.message : 'Settings operation failed').replace(/[\x00-\x1f\x7f-\x9f]/g, ' ').slice(0, 240);
const inert: Component = { render: () => [], invalidate() {} };
export default function settingsHub(pi: ExtensionAPI, dependencies: { createGeneral?: (ctx: ExtensionContext) => ReturnType<typeof createGeneralBackend> } = {}): void {
  let generation = 0, active: { id: string; sessionId: string; cancel(): void } | undefined, question = false;
  const leases = new Set<string>();
  pi.events.on('local-permissions:ui-lease', (event: any) => {
    if (typeof event?.id !== 'string' || typeof event.active !== 'boolean') return;
    if (event.active) { leases.add(event.id); if (active && active.id !== event.id) active.cancel(); }
    else leases.delete(event.id);
  });
  pi.events.on('rpiv:ask-user:blocked', (event: any) => { if (typeof event?.active === 'boolean') { question = event.active; if (question) active?.cancel(); } });
  const waits = new Map<string, string>();
  pi.events.on('local-permissions:human-wait:v1', (event: any) => {
    if (event?.version !== 1 || typeof event.sessionId !== 'string' || typeof event.waitId !== 'string' ||
        !['permission', 'question'].includes(event.kind) || typeof event.active !== 'boolean') return;
    if (event.active) { waits.set(event.waitId, event.sessionId); if (active && active.sessionId === event.sessionId) active.cancel(); }
    else if (waits.get(event.waitId) === event.sessionId) waits.delete(event.waitId);
  });
  const blocked = (sessionId: string): boolean => { const query = { active: false }; pi.events.emit('local-permissions:prompt-state', query); return query.active || question || [...waits.values()].includes(sessionId); };
  const retire = (reset = false): void => { generation++; active?.cancel(); if (reset) { leases.clear(); waits.clear(); question = false; } };
  pi.on('session_start', () => retire(true));
  pi.on('session_shutdown', () => retire(true));
  pi.on('session_tree', () => retire());
  pi.on('input', () => retire());
  pi.on('agent_start', () => retire());
  pi.registerCommand('settings-hub', {
    description: 'Unified native settings: explicit User Save, Session Apply and safe command preparation',
    handler: async (args, ctx) => {
      if (args.trim()) { ctx.ui.notify('Usage: /settings-hub', 'info'); return; }
      if (ctx.mode !== 'tui' || !ctx.hasUI || !ctx.isIdle() || ctx.hasPendingMessages() || blocked(ctx.sessionManager.getSessionId()) || leases.size || active) {
        ctx.ui.notify('Settings hub needs an idle local terminal with no active approval, question or owned dialog.', 'info'); return;
      }
      const token = generation, sessionId = ctx.sessionManager.getSessionId();
      // Metadata appends advance the leaf too; only actual tree/session lifecycle events retire preferences.
      const current = (): boolean => generation === token && ctx.sessionManager.getSessionId() === sessionId;
      const id = `settings-hub:${crypto.randomUUID()}`;
      let closed = false, leased = false, done: (() => void) | undefined, preview: AppearancePreview | undefined, handoff: string | undefined;
      let settle!: () => void; const settlement = new Promise<void>(resolve => { settle = resolve; });
      const saving = new Set<EditableTab>();
      const complete = (command?: string): void => {
        if (closed) return; closed = true; handoff = command;
        try { preview?.discard(); } finally {
          preview = undefined;
          if (leased) { leased = false; pi.events.emit('local-permissions:ui-lease', { id, active: false }); }
          if (active === run) active = undefined;
          try { done?.(); } catch { handoff = undefined; /* Never prepare a command over a host that failed to close. */ }
          settle();
        }
      };
      const run = { id, sessionId, cancel: () => complete() }; active = run;
      try {
        const general = dependencies.createGeneral?.(ctx) ?? createGeneralBackend(SettingsManager.create(ctx.cwd, getAgentDir(), { projectTrusted: ctx.isProjectTrusted() }));
        const owners = discoverSettingsOwners(pi.events, sessionId);
        let appearance = owners.appearance?.read();
        const initial = { general: general.read().values, appearance: appearance?.values ?? null, helpers: owners.helpers?.read() ?? null };
        const state = createHubState(initial, { general: general.read().defaults, appearance: owners.appearance?.defaults() ?? null, helpers: initial.helpers ? { recap: false, 'heads-up': false, next: false } : null });
        let confirmation: SelectList | undefined, confirmationRows = 2, notice = '', requestRender = (): void => {};
        const live = (): boolean => !closed && active === run && current();
        const refresh = (): void => { appearance = owners.appearance?.isCurrent() ? owners.appearance.read() : undefined; };
        const appearancePreview = (): AppearancePreview => {
          if (!owners.appearance?.isCurrent()) throw new Error('Atelier settings owner is unavailable');
          if (!preview?.isCurrent()) preview = owners.appearance.beginPreview();
          return preview;
        };
        const rows = (tab = state.tab) => buildHubRows({ tab, snapshot: state.read(), appearance, commands: pi.getCommands(), general: general.read(),
          model: ctx.model ? { id: ctx.model.id, provider: ctx.model.provider, thinkingLevel: pi.getThinkingLevel() } : undefined });
        const applyEdit = (edit: HubEdit): void => {
          if (edit.tab === 'appearance') appearancePreview().update(edit.patch);
          state.change(edit); refresh(); notice = ''; requestRender();
        };
        const close = (command?: string): void => {
          if (saving.size) { notice = 'Wait for the current save before closing.'; requestRender(); return; }
          if (state.dirtyTabs().length === 0) { complete(command); return; }
          const theme = ctx.ui.theme;
          confirmationRows = 2;
          confirmation = new SelectList([{ value: 'keep', label: 'Keep editing' }, { value: 'discard', label: 'Discard pending changes', description: 'Persisted User defaults and applied session choices remain.' }], 2,
            { selectedPrefix: text => theme.fg('accent', text), selectedText: text => theme.fg('accent', text), description: text => theme.fg('muted', text), scrollInfo: text => text, noMatch: text => text });
          confirmation.onCancel = () => { confirmation = undefined; requestRender(); };
          confirmation.onSelect = item => { if (item.value === 'discard') complete(command); else { confirmation = undefined; requestRender(); } };
          requestRender();
        };
        const perform = async (action: HubAction, command?: string): Promise<void> => {
          if (!live()) { complete(); return; }
          try {
            if (action === 'close') { close(); return; }
            if (action === 'handoff') {
              const allowed = command && resolveHubHandoff(command, pi.getCommands());
              if (!allowed) throw new Error('Command owner is no longer available');
              close(allowed); return;
            }
            const tab = state.tab;
            if (tab !== 'general' && tab !== 'appearance' && tab !== 'helpers' || saving.has(tab)) return;
            if (action === 'undo') {
              if (tab === 'appearance') { preview?.discard(); preview = undefined; refresh(); state.markApplied(tab, appearance?.values ?? null); }
              else if (tab === 'helpers') state.markApplied(tab, owners.helpers?.read() ?? null);
              else state.markApplied(tab, general.read().values);
            } else if (action === 'defaults') {
              if (tab === 'appearance') appearancePreview().update(owners.appearance!.defaults());
              state.restoreDefaults(tab); refresh();
            } else if (action === 'save') {
              saving.add(tab); requestRender();
              try {
                if (tab === 'general') { const saved = await general.save(state.read().general); if (live()) state.markApplied(tab, saved.values); }
                else if (tab === 'appearance') { const saved = await appearancePreview().save(); preview = undefined; if (live()) { appearance = saved; state.markApplied(tab, saved.values); } }
                else { if (!owners.helpers?.isCurrent()) throw new Error('Helper settings owner is unavailable'); owners.helpers.apply(state.read().helpers!); if (live()) state.markApplied(tab, owners.helpers.read()); }
                if (live()) notice = tab === 'helpers' ? 'Applied to this session; resets on reload.' : 'User defaults saved; higher-priority overrides remain unchanged.';
              } catch (error) {
                if (live() && tab === 'general') {
                  const draft = state.read().general;
                  state.markApplied(tab, general.read().values);
                  state.change({ tab, patch: draft });
                }
                throw error;
              } finally { saving.delete(tab); }
            }
            if (live()) requestRender();
          } catch (error) { if (live()) { notice = `Settings operation failed: ${safeError(error)}`; requestRender(); } }
        };
        const hostPromise = ctx.ui.custom<void>((tui, _theme, _keys, hostDone) => {
          done = () => hostDone();
          const focus = 'getFocusedComponent' in tui && typeof tui.getFocusedComponent === 'function' ? tui.getFocusedComponent() : null;
          if (!live() || blocked(sessionId) || leases.size || tui.hasOverlay() && !(focus instanceof Editor)) {
            ctx.ui.notify('Another owned modal is active; close it before opening settings.', 'info'); complete(); return inert;
          }
          leased = true; pi.events.emit('local-permissions:ui-lease', { id, active: true });
          let view!: Component & Focusable;
          requestRender = () => { view?.invalidate(); if (live()) tui.requestRender(); };
          view = createSettingsHubView({ state, getTheme: () => ctx.ui.theme,
            getViewport: () => ({ width: tui.terminal.columns, height: getDisplaySettingsViewportHeight(tui.terminal.rows) }),
            getRows: tab => rows(tab), isSaving: tab => saving.has(tab as EditableTab), requestRender: () => tui.requestRender(), getNotice: () => notice,
            onAction: (action, command) => { void perform(action, command); },
            onChange(row, value) {
              if (!live() || saving.has(state.tab as EditableTab)) return;
              try {
                const actual = rows().find(item => item.id === row.id);
                if (!actual || actual.unavailable || actual.kind !== 'toggle' && actual.kind !== 'choice') return;
                if (state.tab === 'general') applyEdit({ tab: 'general', patch: { [row.id]: value } });
                else if (state.tab === 'helpers') applyEdit({ tab: 'helpers', patch: { [row.id.slice(7)]: value } });
                else if (state.tab === 'appearance') {
                  const draft = state.read().appearance!;
                  if (row.id === 'preset') applyEdit({ tab: 'appearance', patch: applyDisplayTemplate(value as Parameters<typeof applyDisplayTemplate>[0]) });
                  else if (row.id.startsWith('segment:')) {
                    const segmentLayout = draft.segmentLayout.map(entry => entry.id === row.id.slice(8) ? { ...entry, visible: value === true } : entry);
                    applyEdit({ tab: 'appearance', patch: { segmentLayout, preset: derivePresetIdentity({ ...draft, segmentLayout }) } });
                  } else if (row.id.startsWith('panel:')) {
                    const panelId = row.id.slice(6), layout = draft.sidebarPanelLayout.filter(entry => entry.id !== panelId);
                    const index = draft.sidebarPanelLayout.findIndex(entry => entry.id === panelId);
                    layout.splice(index < 0 ? layout.length : index, 0, { id: panelId as typeof layout[number]['id'], visible: value === true });
                    applyEdit({ tab: 'appearance', patch: { sidebarPanelLayout: layout } });
                  } else if (row.id === 'density') applyEdit({ tab: 'appearance', patch: { density: value as typeof draft.density, preset: derivePresetIdentity({ ...draft, density: value as typeof draft.density }) } });
                  else applyEdit({ tab: 'appearance', patch: { [row.id]: value } });
                }
              } catch (error) { notice = safeError(error); requestRender(); }
            },
            onReorder(row: HubRow, direction) {
              if (!live() || state.tab !== 'appearance' || saving.has('appearance') || !row.reorder) return;
              try {
                const draft = state.read().appearance!;
                const key = row.reorder === 'segment' ? 'segmentLayout' : 'sidebarPanelLayout';
                const layout = [...draft[key]], id = row.id.slice(row.reorder === 'segment' ? 8 : 6), index = layout.findIndex(entry => entry.id === id), next = index + direction;
                if (index < 0 || next < 0 || next >= layout.length) return;
                [layout[index], layout[next]] = [layout[next], layout[index]];
                const patch = key === 'segmentLayout' ? { segmentLayout: layout as typeof draft.segmentLayout, preset: derivePresetIdentity({ ...draft, segmentLayout: layout as typeof draft.segmentLayout }) } : { sidebarPanelLayout: layout as typeof draft.sidebarPanelLayout };
                applyEdit({ tab: 'appearance', patch });
              } catch (error) { notice = safeError(error); requestRender(); }
            },
          });
          const check = (): boolean => { if (!live()) { complete(); return false; } return true; };
          return {
            get focused() { return view.focused; }, set focused(value: boolean) { view.focused = value; },
            render(width) {
              if (!check()) return [];
              if (!confirmation) return view.render(width);
              const height = getDisplaySettingsViewportHeight(tui.terminal.rows), header = height > 1 ? ['Discard unsaved changes?'] : [];
              const capacity = Math.min(2, Math.max(1, height - header.length));
              if (capacity !== confirmationRows) {
                const previous = confirmation;
                confirmationRows = capacity;
                confirmation = new SelectList([{ value: 'keep', label: 'Keep editing' }, { value: 'discard', label: 'Discard pending changes' }], capacity,
                  { selectedPrefix: text => ctx.ui.theme.fg('accent', text), selectedText: text => ctx.ui.theme.fg('accent', text), description: text => text, scrollInfo: text => text, noMatch: text => text });
                confirmation.onSelect = previous.onSelect; confirmation.onCancel = previous.onCancel;
                confirmation.setSelectedIndex(previous.getSelectedItem()?.value === 'discard' ? 1 : 0);
              }
              return [...header, ...confirmation.render(width)].slice(0, height).map(line => truncateToWidth(line, width, ''));
            },
            handleInput(data) { if (check()) { if (confirmation) confirmation.handleInput(data); else view.handleInput!(data); } },
            handleMouse(event) {
              if (!check()) return;
              if (!confirmation) return view.handleMouse?.(event);
              if (event.shift || event.alt || event.ctrl) return;
              const header = getDisplaySettingsViewportHeight(tui.terminal.rows) > 1 ? 1 : 0;
              if (event.y < header) return event.type === 'wheel' ? { handled: true, render: false } : undefined;
              return confirmation.handleMouse({ ...event, y: event.y - header, height: Math.max(0, event.height - header) });
            },
            invalidate: () => { view.invalidate(); confirmation?.invalidate(); },
            dispose: () => complete(),
          };
        }, { overlay: true, overlayOptions: { width: '98%', minWidth: 1, maxHeight: '95%', margin: 1, anchor: 'center' } });
        await Promise.race([hostPromise, settlement]);
      } catch (error) { if (current() && !closed) ctx.ui.notify(safeError(error), 'error'); }
      finally { complete(handoff); }
      if (handoff && current() && !active) {
        if (!resolveHubHandoff(handoff, pi.getCommands())) ctx.ui.notify('Command owner unavailable; no command prepared.', 'info');
        else if (leases.size || blocked(sessionId) || !ctx.isIdle() || ctx.hasPendingMessages()) ctx.ui.notify(`No command prepared. Run ${handoff} when ready.`, 'info');
        else if (ctx.ui.getEditorText() === '') ctx.ui.setEditorText(handoff);
        else ctx.ui.notify(`Draft preserved. Run ${handoff} when ready.`, 'info');
      }
    },
  });
}
