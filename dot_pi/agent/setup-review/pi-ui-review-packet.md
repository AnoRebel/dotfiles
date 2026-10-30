# Final read-only Pi UI review packet

## Authority and scope

One fresh read-only review authorized by the user. Review only; do not modify any source/configuration, execute tools that launch agents, use the network, or delegate. Return findings in your response. This is live user configuration, NOT a Git checkout; there are no base/head commits to review. Compare local Atelier source with the unchanged installed npm 0.16.0 snapshot when useful. Do not read auth/secrets/private stash data or dump settings contents.

## Requirements

- Local Atelier preserves automatic compact startup, existing nine panels, styling, settings, editor/footer and queue composition.
- Headers expand/fold independently IN the sidebar, not a detail overlay. Expanded panels expose all retained TODO/activity/tool data, wrap to terminal columns, and scroll with clamped offsets. Upstream retains only three recent tools.
- Fullscreen normalized mouse header/wheel gestures do not steal editor focus; modified/selection gestures pass through. Regular mode does not enable terminal-wide mouse reporting for panel controls.
- `/atelier panels` explicitly captures Up/Down, Enter/Space, PageUp/PageDown, Escape/Ctrl+C; release listener and permission UI lease on exit/hide/narrow/dispose/reload. Keyboard key releases must not act as presses.
- Full Kitty image placement remains native; partial body/viewport clipping must fall back to existing text chart without bleeding. Capturing dialogs preserve upstream suspension behavior.
- `/permissions toggle` and Alt+Shift+A reuse existing confirmed allow-all session grant; enable confirmation remains human-only, revoke returns to configured strict/destructive mode, explicit denies still block, no grants persisted, no stale enable on shutdown or queued cancellation.
- Typing-idle prompt guard permits nonempty unfinished drafts after idle. Do NOT reinstate an empty-editor requirement. Intentional UI lease delays both question and approval paths.

## Files to read

Root: `/home/ano/.pi/agent`.
- `docs/superpowers/specs/2026-10-16-sidebar-panels-design.md`
- `docs/superpowers/plans/2026-10-16-sidebar-panels.md`, especially Review Focus
- `setup-review/sidebar-panel-progress.md` for rulings and actual evidence
- Local `extensions/atelier/src/sidebar-panel-view.ts`, `src/sidebar.ts`, `src/split-pane.ts`, `extensions/index.ts`, root `index.ts`, `README.md`
- Upstream comparison: `npm/node_modules/pi-atelier/{src,extensions}` (version 0.16.0). Other local Atelier source files are copied unchanged; inspect connected modules as needed.
- `extensions/permissions/index.ts`, `permissions.test.ts`, connected `policy.ts` / `questions.ts` as needed
- `tests/sidebar-panels.test.ts`, `atelier-startup.test.ts`, `atelier.test.ts`
- `extensions/clipboard-preview/index.ts` and `extensions/prompt-stash/index.ts` only for connected lifecycle/lease integration; do not propose unrelated redesigns.

## Review focus (verbatim from plan)

- A permission arriving during sidebar keyboard navigation must wait, not steal focus: test UI-lease acquire/release.
- Graphs partially clipped by scroll must not draw over another panel: test Kitty image rows/cropping and text fallback.
- Data shrinks or a panel disappears while selected: test index and scroll clamping.
- A sidebar hides/resizes while keyboard-focused: test focus return and original editor draft preservation.
- Very long Unicode text at short/narrow dimensions: assert width/height bounds and selectable headers.

## Builder rulings

- Native image-cropping helpers are not publicly exported by Pi 1.2.0. Keep fully visible graphics, rerender text on clipping instead of importing private internals.
- Fullscreen HStack sidebar has an invisible lifecycle overlay, so keyboard uses a temporary onTerminalInput subscription and not overlay focus. Composer cursor can remain visible.
- No Git/worktree/commit needed for a live configuration. Local source snapshot provides reversible isolation; installed npm source untouched.
- Full-source typecheck found upstream's fullscreen OverlayHandle wrapper missing Pi 1.2.0 `getBounds()`. Local one-line pass-through added with a real-TUI regression.

## Verification guidance

Parent runs `/home/ano/.pi/agent/tests/run.sh`; check ledger for latest results rather than old handoff runs. Explicit host-mapped typecheck configs: `/tmp/pi-sidebar-typecheck.json` (all local Atelier + sidebar tests) and `/tmp/pi-atelier-typecheck.json` (permissions/preview/stash + existing UI tests). Active LSP probes timed out: inconclusive, not clean. Physical visual testing not performed. Do not treat advisory review as test execution.

## Output

Return Strengths; Critical / Important / Minor findings with exact file:line, reachable failure, effect on users, smallest safe fix; then every behavior you considered but declined to judge and why (empty if none); then ready/not-ready verdict. Treat spec silence as no excuse for a genuine user-visible bug. No speculative feature requests or upstream cleanup unrelated to these changes. No re-review or child agents.
