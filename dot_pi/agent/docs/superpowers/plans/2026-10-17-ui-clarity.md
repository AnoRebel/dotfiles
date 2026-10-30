# Pi UI Clarity Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for native execution. No additional subagent review is authorized. Steps use checkbox syntax for tracking.

**Goal:** Replace cut-off collapse and duplicate activity chrome with compact summaries, one informative activity row, a live permission badge, and a useful expandable TODO widget.

**Architecture:** Patch the existing local Atelier renderer and lifecycle. Reuse the live footer permission status and native assistant/tool events. Preserve the installed TODO package's store and tool; use a minimal local entry/renderer only if its public configuration cannot express the requested preview and count-click behavior.

**Tech Stack:** Managed Pi 1.3.0 extension/TUI APIs, TypeScript, existing Bun tests, chezmoi. No new dependency.

**Spec:** `../specs/2026-10-17-ui-clarity-design.md`

## Global constraints

- Compact summary on sidebar collapse; complete panel borders, independent states and clamped offsets.
- One activity row in the existing Working area; no duplicate composer activity label.
- Phase labels derive from stream/tool events, never guesses about hidden reasoning.
- Live permission badge is presentation only; preserve confirmations, explicit denies and session-only grants.
- Inline TODO preview shows up to two ongoing/pending tasks, ongoing first; count toggles retained full list.
- Keep installed npm source unchanged; no dependencies, commits, pushes or chezmoi apply.
- Native implementation and self-review only; preserve private-data exclusions and encrypted settings.

## Review focus

- Width/height reductions must not break borders, hide the live permission mode behind optional hints, or overflow lines.
- Tool starts/ends and interleaved assistant updates must not leave a stale Thinking/Replying label.
- Raw header/count clicks, drags and modified gestures must preserve selection and editor focus.
- Reload/hide/session transitions must release old widgets and restore the native loader without duplicate ownership.
- Task view toggles must not change task data, canonical store identity, completion hiding or session isolation.

## Task 1: Restore real compact sidebar summaries

**Files:** `extensions/atelier/src/sidebar-panel-view.ts`, `src/sidebar.ts`; `tests/sidebar-panels.test.ts`, `tests/sidebar-host-input.test.ts`; Atelier README.
**Interfaces:** Keep `toggleSidebarPanel(view, id)` and existing geometry/state exports. Change the collapsed representation from header-only to compact content; keep expanded detail wrapping and scrolling.

- [x] Add regressions: expand then collapse USAGE retains its summary and bottom border; another panel remains independent. TODO compact state exposes at most two ongoing/pending rows and no completed rows when unfinished work exists; expansion exposes all retained tasks.
- [x] Run targeted regressions; expect failures for missing compact content/bottom border.
- [x] Remove header-only frame slicing, use compact source/budget when collapsed, and make startup/explicit compact behavior coherent. Preserve graphics clipping fallback and measured hit geometry. Remove arbitrary 5/16-row caps so graphs/workspace/context retain natural height within viewport limits.
- [x] Run full suite; require zero failures and all width/height bounds to pass. Update README semantics. Verified 65 tests, 0 failures, 4337 assertions, explicit sidebar tsc passed (`b44ca4ce2`).

## Task 2: Render a single activity/permission/hint row

**Files:** new `extensions/atelier/src/activity-row.ts`; `extensions/atelier/extensions/index.ts`; local Atelier display configuration/README; expanded `tests/atelier-startup.test.ts` and typecheck coverage.
**Interfaces:** `ActivityPhase = 'ready' | 'working' | 'thinking' | 'replying' | 'tools'`. `createActivityRow(options)` returns a native TUI Component whose `render(width)` reads phase, live permission status, theme and available contextual hints through callbacks. Extension owns per-session phase state; no timer-based inference.

- [x] Add failing renderer/lifecycle tests: left phase and permission text, right-aligned hint, hints drop before mode at narrow widths; no overflow; unknown permission is visibly unknown, not guessed from configuration.
- [x] Add event regressions for run start, provider wait, thinking/text deltas, overlapping tool starts/ends, completion/error/abort and session disposal. Ensure cleanup restores native loader and does not alter editor text.
- [x] Implement the renderer with terminal-column utilities. Use the existing Working-row area; if responsive right alignment needs a widget, hide the native loader while mounted and restore it on disposal. Read the gate's keyed live status from the existing footer data rather than modifying authorization.
- [x] Hide only the composer's activity segment using Atelier's existing display visibility mechanism; retain other model/context/workspace information. Contextual hints must name actual available commands; no random rotation or new shortcut.
- [x] Run full suite and host-mapped tsc; require zero failures/errors. Document provider phase limitations and fallback Working text.

## Task 3: Add compact/full inline TODO views

**Files:** installed `@juicesharp/rpiv-todo` is read-only reference; if needed create local `extensions/todo/index.ts`, `todo-overlay.ts`, LICENSE and README; modify the precise package activation entry in `settings.json`; new `tests/todo-widget.test.ts`.
**Interfaces:** Keep installed `registerTodoTool`, `registerTodosCommand`, canonical state/store and persistence. Existing `TodoOverlay.toggleCollapse()` and collapse shortcut remain the behavior entry point; widget's normalized `handleMouse` toggles only a deliberate heading/count click.

- [x] Discover the effective loader owner and activation entry before editing settings. Add a regression proving exactly one `todo` tool/command/widget owner remains.
- [x] Add failing tests for two-item ongoing-first compact preview, pending-only list, empty/all-completed cases, count click, expand/collapse shortcut, live task changes and unchanged underlying task data.
- [x] Prefer native configuration if it can fully satisfy the request. Otherwise preserve only the necessary local entry/overlay implementation with upstream license and provenance, importing canonical unchanged installed store/tool helpers; disable the npm extension entry while leaving package installed.
- [x] Expanded state exposes all retained non-deleted tasks, with wheel access if a bounded body is needed on short terminals; `/todos` retains keyboard access to the full list. Test raw fullscreen click/wheel and modified/drag pass-through. Do not add a competing tool or global shortcut.
- [x] Run full suite and explicit typecheck, including session/reload teardown and source ownership checks.

## Task 4: Verify, record and save

**Files:** tests/typecheck inputs, completion/progress record, README/config and chezmoi source for only the changed files.

- [x] Run `~/.pi/agent/tests/run.sh`, explicit host-mapped tsc covering every new local source/test, shortcut/extension ownership audit and active LSP probes. Report inferred-project/timeouts separately.
- [x] Self-review connected seams and every Review Focus item. No new reviewer launch without user authorization.
- [x] Save verified source/config/tests/docs to chezmoi, preserving encrypted settings and excluding private task/stash/auth/session data. Verify source against live bytes; do not apply.
- [x] Report actual controls, test counts, remaining limits, and request a physical-terminal visual check after restart.

## Task 5: Route diagnostics responsively (approved addition)

- [x] Inspect pi-lens's native display hooks and Atelier visibility/panel protocol. Reuse the original diagnostic renderer rather than reconstructing an incomplete diagnostic store (its bus caps findings per file).
- [x] Add failing tests for wide sidebar ownership, narrowing/hidden-sidebar bottom fallback, resize and teardown, live finding removal, no duplicate display, and full expandable details.
- [x] Implement the smallest local bridge with no npm-source edits and no second diagnostic engine. Preserve original visibility toggle and session identity.
- [x] Verify suite/types and document/save the new source and exact activation changes if any.

## Task 6: Improve permission prompt (approved addition)

- [x] Add failing tests for Allow once first / Deny second, Tab/N selected-option notes, always-present Other, keyboard/click full-request expansion, cancellation and aborted UI.
- [x] Implement a small native prompt component using existing TUI controls; preserve current grant-confirmation flows. Notes keep selected action; Other always blocks for revision. Explicit denies still short-circuit before the prompt.
- [x] Carry per-request notes through main/child/MCP paths. Current approval bridge is boolean-only: add a validated backward-compatible decision envelope if needed; never use a global last-note slot. MCP broker only accepts enums, so deliver its note through the correct owning session's custom message without inventing an allow reason or leaking between sessions. Test boundaries before changing them.
- [x] Run full permission/bridge/host-input tests, overall suite and explicit tsc; save verified changes and explain that notes on allowed calls are guidance, not enforced conditions.

## Self-review

The original four requested surfaces and two approved additions are covered. The renderer owns presentation only; permission policy and task persistence remain in their existing owners. Header/frame and raw-host input regressions directly target the previous visual/testing gaps. No unapproved delegation or destructive operation is included.
