# Compact panels and a single useful activity row

## Approved direction

The user reported that sidebar collapse looks cut off, requested a visible permission mode, asked to remove redundant Working indicators, requested useful content in the spare right-hand space, and requested clickable compact/full TODO views.

Selections confirmed through the UI:
- Sidebar panels collapse to a **compact summary**, not header-only.
- Use the **existing Working-row area** for the one activity indicator, not the composer border.

## Behavior

### Sidebar

A header toggles between a compact, fully framed summary and expanded retained details. Startup remains compact. No half-frame/header-only state. Keep panels independent, reset/clamp offsets on toggle, and preserve keyboard and mouse access. TODO sidebar summary prioritizes ongoing work, then pending work; expanded details expose all retained items with scrolling. Keep native graphics and text fallback.

### Activity and permissions

One width-aware row in the current Working-row area: actual activity on the left, an explicit permission badge, useful contextual command hints aligned right when space permits. Remove the random working phrase/indicator from the composer border. Hide the native generic loader only while the replacement is mounted; restore native behavior on disable/disposal. A custom widget in the same above-editor area is acceptable if the native loader cannot align right-hand content responsively.

Use Thinking/Replying only when assistant stream events expose those phases. Before phase evidence, show Working/Waiting; active tool calls show Running tools. Never infer hidden reasoning from elapsed time. Idle shows Ready. Reset on run/session lifecycle and avoid stale timers/listeners.

Read the live permission status published by the existing gate, not just disk configuration. Display Strict / Ask risky / Allow all (session) with distinct styling and readable text. Ask risky is the existing destructive policy (routine work may run; risky operations still prompt), not Allow all. This is presentation only; do not change permission semantics. Keep the badge when width forces hints to disappear; truncate safely in very narrow panes.

Hints are deterministic, contextual and refer to actual available commands (for example /stash, /todos, /atelier panels, /permissions toggle). No random rotation, extra notifications, or new global shortcuts.

### Inline TODO widget

The screenshot belongs to installed `@juicesharp/rpiv-todo`, not Atelier's sidebar. Reuse its authoritative task store, tool, persistence, translations and existing collapse shortcut. The inline widget is a fallback: hide its rows when this session's sidebar TODO panel is visible; restore them for narrow/hidden/disabled sidebar or hidden TODO panel. Never duplicate the presentation or task store.

Collapsed: heading/count plus up to **two** ongoing/pending tasks, ongoing first, plus a truthful hidden-item count when needed. Expanded: all retained non-deleted tasks, with bounded/scannable rendering and access to the full list if the terminal is short. Click the heading/count to toggle in fullscreen; retain existing keyboard access in regular mode. Do not steal composer focus, mark tasks done, or mutate task data just by toggling the view.

### Responsive diagnostics (approved 2026-10-19)

Move pi-lens's live diagnostic summary and expandable findings into an Atelier sidebar panel when the sidebar is actually visible. Show its existing bottom widget only when the sidebar is hidden or the terminal is too narrow. Never show both. Preserve the existing diagnostic engine, source identity and actions; use native presentation hooks where available and do not edit installed npm source.

### Permission prompt improvements (approved 2026-10-19)

Order choices with Allow once first and Deny second; retain remembered/session grants and their confirmations. Tab or N on a highlighted choice opens an editable note for that choice. Always include Other… for a freeform instruction. Notes accompany the explicitly selected action: Allow once + note still authorizes the exact pending call; Deny + note blocks it. Other… blocks the pending call and returns the user's instruction for agent revision, never infers a grant from prose. Explain that notes are guidance, not enforceable restrictions on allowed code. Deliver feedback across main-agent, managed-child and MCP approval paths without widening grants or leaking it to another request. Preserve cancellation/abort and explicit deny precedence. Add a clickable, keyboard-accessible expansion control to inspect the complete request without editing or executing it.

### Git review focus and directory (user follow-up)

Do not open Git review over an active approval/question. While review, Ask or directory input is open, defer approvals via the existing UI lease. Cancellation and session shutdown must not leave an inaccessible approval or grant permission.

Keep the existing staged/unstaged Git engine. Show the checked directory; support `/diff [directory]`, d and a clickable header to select a repository. The viewer selection is session-only, changes neither session cwd nor permission scope, and is included in Ask follow-ups. A non-repository error is not a clean repo. User chose a Git directory selector, not a chezmoi comparison mode. Git sidebar work remains assessment only; full embedding is not approved.

## Constraints

Work directly in the live managed configuration. No installed npm source edits, new dependencies, commits, pushes or chezmoi apply. If TODO has no injection hook, keep a minimal local entry/renderer port with license/provenance and disable only its npm extension entry; retain the package and canonical shared store for rollback. Preserve existing stash, queues, permissions, sidebar leases and private-data exclusions.

Use failing regressions before implementation, including real fullscreen host input rather than injected click events alone. Run the full suite and explicit host-mapped tsc; report LSP and physical-terminal limits honestly. Save verified files to chezmoi with encrypted settings preserved. No additional agent review is authorized by this request.
