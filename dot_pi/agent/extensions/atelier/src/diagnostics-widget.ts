import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import type { Component } from '@earendil-works/pi-tui';
import { isRecord } from './text.js';

// Trusted, process-local renderer seam; the public sidebar contribution protocol stays data-only.
export const DIAGNOSTICS_WIDGET_EVENT = 'local-atelier:diagnostics-widget:v1';
export const DIAGNOSTICS_READY_EVENT = 'local-atelier:diagnostics-ready:v1';
export const DIAGNOSTICS_PANEL_ID = 'lens:diagnostics';
export const DIAGNOSTICS_SOURCE = 'local-pi-lens-widget';
export interface DiagnosticsLease {
  isCurrent(): boolean;
  isSidebar(): boolean;
  isInlineEnabled?(): boolean;
  dispose(): void;
}
export interface DiagnosticsWidgetRequest {
  version: 1;
  sessionId: string;
  render(width: number): string[];
  result?: DiagnosticsLease;
}
export function routeDiagnosticsWidget(
  events: ExtensionAPI['events'], sessionId: string, original: Component & { dispose?(): void },
): Component & { dispose(): void } {
  let lease: DiagnosticsLease | undefined;
  let disposed = false;
  const connect = () => {
    if (disposed) return;
    const request: DiagnosticsWidgetRequest = { version: 1, sessionId, render: (width) => original.render(width) };
    events.emit(DIAGNOSTICS_WIDGET_EVENT, request);
    if (request.result) {
      const previous = lease;
      lease = request.result;
      previous?.dispose();
    }
  };
  const stop = events.on(DIAGNOSTICS_READY_EVENT, (value) => {
    if (isRecord(value) && value.sessionId === sessionId) connect();
  });
  connect();
  return {
    ...original,
    render: (width) => disposed || lease?.isSidebar() || (lease?.isCurrent() && lease.isInlineEnabled?.() === false) ? [] : original.render(width),
    invalidate: () => { if (!disposed) original.invalidate(); },
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      try { lease?.dispose(); }
      finally { lease = undefined; original.dispose?.(); }
    },
  };
}

export interface DiagnosticsWidgetHost {
  getRows(id: string, width: number): string[] | undefined;
  announce(): void;
  dispose(): void;
}

export function createDiagnosticsWidgetHost(options: {
  events: ExtensionAPI['events'];
  sessionId: string;
  isActive(): boolean;
  isSidebarVisible(): boolean;
  isInlineEnabled?(): boolean;
  setAvailable(available: boolean): boolean;
  requestRender(): void;
}): DiagnosticsWidgetHost {
  let current: { render(width: number): string[] } | undefined;
  let disposed = false;
  const stop = options.events.on(DIAGNOSTICS_WIDGET_EVENT, (value) => {
    if (disposed || !options.isActive() || !isRecord(value) || value.version !== 1 ||
      value.sessionId !== options.sessionId || typeof value.render !== 'function' || value.result !== undefined) return;
    const render = value.render;
    const next = { render: (width: number): string[] => {
      try {
        const rows = render(width);
        if (Array.isArray(rows) && rows.every(row => typeof row === 'string')) return rows;
      } catch { /* A broken diagnostic renderer must not take down the rest of the sidebar. */ }
      return ['Diagnostics unavailable · /lens-health'];
    } };
    const previous = current;
    current = next;
    if (!options.setAvailable(true)) { current = previous; return; }
    const isCurrent = () => !disposed && options.isActive() && current === next;
    value.result = {
      isCurrent,
      isSidebar: () => isCurrent() && options.isSidebarVisible(),
      isInlineEnabled: () => !isCurrent() || options.isInlineEnabled?.() !== false,
      dispose() {
        if (current !== next) return;
        current = undefined;
        options.setAvailable(false);
        options.requestRender();
      },
    } satisfies DiagnosticsLease;
    options.requestRender();
  });
  return {
    getRows(id, width) {
      if (id !== DIAGNOSTICS_PANEL_ID || !current || disposed || !options.isActive()) return;
      return current.render(width);
    },
    announce() { if (!disposed) options.events.emit(DIAGNOSTICS_READY_EVENT, { sessionId: options.sessionId }); },
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      current = undefined;
      options.setAvailable(false);
    },
  };
}
