# Expandable Atelier Sidebar Panels

## Intent

Keep the Atelier look and all existing panels, but let the user reveal more content without opening a detail modal. The user chose expansion **inside the sidebar**.

## Behavior

- Preserve the current automatic compact layout on startup. A panel header exposes an expand control. First activation expands its details; subsequent activations toggle expanded details and a header-only collapsed view.
- Panels expand independently. Expanded panels expose retained data: all available TODOs, retained activity rows, active tool names, and wrapped text. Do not invent unavailable history or metrics.
- Expanded content scrolls inside the sidebar. Keep the selected panel/header reachable on short terminals, and clamp all offsets after resize or data removal.
- Click headers and use the wheel in Pi's default fullscreen mode. Do not enable terminal-wide mouse reporting in regular mode; retain normal terminal selection there.
- `/atelier panels` enters keyboard navigation in the sidebar. Up/Down selects a panel, Enter/Space toggles it, PageUp/PageDown scrolls its content, and Escape returns to the composer. This provides access in regular mode too. No new global shortcut.
- Ordinary sidebar clicks must not steal editor focus. Only explicit keyboard navigation captures keys. Release focus and the permission UI lease on Escape, hide, shutdown, or reload.
- Fold/scroll state is session-scoped. Do not add disk settings, an external UI framework, dependencies, or a new model tool.

## Integration

Atelier 0.16.0 has no public panel-folding hook. Builder's choice: preserve a local source snapshot in `extensions/atelier/`, retain MIT attribution, disable the npm package's extension entry while keeping the package installed for rollback, and retain the existing `pi-atelier.json` configuration.

The local renderer must preserve every panel, contributed-panel protocol, status rail/editor framing, subagent graphs, settings controls, resize behavior, queue editor composition, and lifecycle cleanup. Do not modify installed npm source or the already verified Prompt Stash implementation.

## Verification and limits

Use real installed Pi APIs and the local fork in integration tests. Test default/expanded/collapsed states, independent panels, keyboard focus/return, normalized mouse coordinates, content updates, Unicode, tiny/narrow/short layouts, graph clipping, regular/fullscreen behavior, and repeated lifecycle transitions. Run the full local suite and explicit TypeScript checks. Native terminal appearance still requires a visual check.
