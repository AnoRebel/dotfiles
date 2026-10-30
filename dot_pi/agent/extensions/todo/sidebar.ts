import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';

export const TODO_SIDEBAR_EVENT = 'local-atelier:todo-sidebar:v1';
/** Synchronous presentation query; no store, task mutation or retained session lease. */
export function todoInlineHidden(events: ExtensionAPI['events'], sessionId: string): boolean {
  const query = { sessionId, visible: false, inlineEnabled: true };
  events.emit(TODO_SIDEBAR_EVENT, query);
  return query.visible === true || query.inlineEnabled === false;
}
