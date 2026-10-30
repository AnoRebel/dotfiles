# Local TODO renderer

Uses the installed `@juicesharp/rpiv-todo` 2.13.8 factory's renderer-import hook. The original tool, `/todos`, configurable collapse shortcut, replay, translations and per-session store remain authoritative. The npm extension entry is filtered out in settings; the package remains installed. No installed source is changed.

- Inline TODOs are a fallback: they hide while this session's Atelier sidebar TODO panel is visible, and return when the sidebar is hidden, disabled, narrow, or its TODO panel is hidden. The canonical task store and `/todos` stay unchanged.
- Starts compact: two ongoing/pending tasks, ongoing first, plus the retained hidden count.
- Click the heading/count in fullscreen, or use the configured collapse key (default Ctrl+Shift+T), to toggle the full retained list.
- Expanded lists use natural height up to a terminal-derived limit. Wheel scrolls the list on short screens; `/todos` provides the full keyboard-accessible list in either terminal mode.
- Completed totals hide at the next agent turn, as in the upstream renderer; deleted tasks never appear. Display changes do not change task state.
- Mouse selection, modified gestures and editor focus pass through unchanged.

`todo-overlay.ts` is adapted from upstream under the included MIT license. Its importer adapter asserts constructor compatibility because upstream's type includes private implementation fields. Recheck the public lifecycle contract when updating rpiv-todo.

Rollback: disable this local entry and remove `extensions: []` from the rpiv-todo package declaration. Do not enable both entries at once.
