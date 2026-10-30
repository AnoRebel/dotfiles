import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import registerTodo from '../../npm/node_modules/@juicesharp/rpiv-todo/index.js';
import type { TodoOverlay as UpstreamOverlay } from '../../npm/node_modules/@juicesharp/rpiv-todo/todo-overlay.js';
import { TodoOverlay } from './todo-overlay.js';
import { getActiveRenderSession } from '../../npm/node_modules/@juicesharp/rpiv-todo/state/store.js';
import { todoInlineHidden } from './sidebar.js';

export default function todoExtension(pi: ExtensionAPI): void {
  class RoutedTodoOverlay extends TodoOverlay {
    constructor() { super(() => todoInlineHidden(pi.events, getActiveRenderSession())); }
  }
  // SAFETY: both renderers implement the same public lifecycle; upstream's importer type also includes unused private fields.
  registerTodo(pi, async () => ({ TodoOverlay: RoutedTodoOverlay as unknown as typeof UpstreamOverlay }));
}
