# Final fresh-context Pi UI review

## Review basis

Read-only review of the local Atelier implementation, connected permissions and UI-lifecycle code, and named tests. Compared relevant Atelier seams with the installed, unchanged `pi-atelier` 0.16.0 source. No Git range was assumed.

Verification supplied by the parent: **59 tests passed, 0 failed, 4,283 assertions**, both explicit TypeScript checks passed, and the shortcut audit passed. I inspected the tests but did **not** execute them independently.

## Strengths

- **Reversible local ownership.** The local entry delegates to the preserved extension implementation (`extensions/atelier/index.ts:1–2`), with provenance, compatibility limits, and rollback instructions documented in `extensions/atelier/README.md`. The ownership regression checks that the npm extension entry is disabled and the local entry loads (`tests/atelier.test.ts:28–37`).
- **Panel state is session-local and independently controlled.** Expansion, collapse, selection, and offsets are held in memory; body and viewport offsets are bounded (`extensions/atelier/src/sidebar-panel-view.ts:11–34, 75–97`).
- **Graphics fallback is deliberately conservative.** Partial Kitty placements trigger text rerendering rather than importing private cropping APIs (`extensions/atelier/src/sidebar-panel-view.ts:37–51`; `extensions/atelier/src/sidebar.ts:987–995`). The graphics regression covers native rendering, clipping fallback, restoration, and non-Kitty output (`tests/sidebar-panels.test.ts:140–174`).
- **Navigation teardown is centralized.** Hide, disposal, and visibility changes release the navigation subscription and permission UI lease (`extensions/atelier/src/sidebar.ts:1110–1131, 1167–1174`). The real-TUI lifecycle test exercises narrowing and repeated show/hide/dispose transitions (`tests/sidebar-panels.test.ts:176–246`).
- **The new permissions toggle reuses the confirmed session grant.** It captures a lifetime-bound signal before queueing, preserves human confirmation, and does not persist the grant (`extensions/permissions/index.ts:186–194, 312–328`). Explicit denial is evaluated before the session-wide bypass (`extensions/permissions/index.ts:198–202`).
- **The typing guard correctly permits unfinished drafts after idle.** Waiting depends on recent input and intentional UI leases—not editor emptiness—and both approval and questionnaire paths use it (`extensions/permissions/index.ts:105–130, 203, 231–233`).

## Critical findings

None.

## Important findings

### 1. P1 — Real fullscreen header clicks never reach the toggle

**Location:** `extensions/atelier/src/sidebar.ts:1006–1019`

The sidebar handles a header only when `event.type === 'click'`; it returns unhandled for the preceding `press`.

Pi 1.2.0 synthesizes a component `click` only after a component has handled the press and become `mousePressTarget`:

- `install/releases/1.2.0/node_modules/@earendil-works/pi-tui/dist/tui-alt-screen.js:699–727` sends the synthesized click to the remembered target on release.
- The target is established only for a handled press at `tui-alt-screen.js:746–753`.

Consequently, a normal physical press/release on an Atelier header falls through to host selection handling instead of expanding or folding the panel. The current test directly injects a synthetic `click`, bypassing this requirement (`tests/sidebar-panels.test.ts:35–42`).

**User effect:** The primary advertised fullscreen mouse control does not work, although the direct component tests pass.

**Smallest safe fix:** Handle an unmodified left-button **press on a header** with `{ handled: true, render: false }`, without requesting focus; retain toggling on the synthesized click. Keep modified gestures unhandled and do not toggle after movement. Add a regression that drives a real fullscreen host through raw SGR press/release events rather than calling `handleMouse({ type: 'click' })` directly.

### 2. P1 — Fullscreen PageUp/PageDown are consumed before sidebar navigation sees them

**Location:** `extensions/atelier/src/sidebar.ts:1289–1293`

`focusPanels()` appends an ordinary terminal-input subscription. In the real fullscreen host:

1. The viewport input listener is installed during construction (`install/releases/1.2.0/node_modules/@earendil-works/pi-tui/dist/tui-alt-screen.js:105`).
2. Extension `onTerminalInput` subscriptions are appended through `addInputListener` (`install/releases/1.2.0/node_modules/@earendil-works/pi-coding-agent/dist/modes/interactive/interactive-mode.js:2017–2019`).
3. Input listeners execute in insertion order and stop at the first consumer (`install/releases/1.2.0/node_modules/@earendil-works/pi-tui/dist/tui.js:694–700`).
4. The fullscreen viewport consumes PageUp/PageDown and scrolls the transcript (`tui-alt-screen.js:551–561`). Their default bindings are the unmodified page keys (`dist/keybindings.js:91–97`).

The invisible lifecycle overlay does not focus an overlay and therefore does not trigger the viewport's focused-overlay deferral.

**User effect:** In `/atelier panels`, PageUp/PageDown scroll the main transcript instead of the selected panel. Expanded content beyond its body window cannot be paged using the promised fullscreen keyboard controls.

**Smallest safe fix:** Give the temporary navigation-key handler precedence over the viewport listener while navigation is active, using the existing scoped input-priority approach in `extensions/atelier/src/split-pane.ts:400–413`. Prioritize only the captured keyboard events so normalized mouse processing remains available. Restore ordering on exit. Test raw PageUp/PageDown through the real host input pipeline, asserting panel offsets change and transcript position does not.

### 3. P1 — Expanded activity and contributed key/value rows lose retained text before wrapping

**Locations:**

- `extensions/atelier/src/sidebar.ts:578–595`
- `extensions/atelier/src/sidebar.ts:861–875`
- `extensions/atelier/src/sidebar-panel-view.ts:71–73`

Expansion changes which Activity rows are included, but those rows still pass through the compact `toolActivityRow()` formatter. That formatter truncates the tool name and summary to single-line column budgets before returning the row (`extensions/atelier/src/sidebar.ts:439–466`). Expanded contributed key/value rows likewise pass through `labeledRow()`, which truncates the value (`sidebar.ts:143–145`).

The expansion renderer subsequently wraps these already-truncated strings. It cannot recover the discarded suffix.

This is not a request to retain additional history: the tracker already retains summaries up to 26 columns (`extensions/atelier/src/run-activity.ts:49, 307–309`), and the narrower Activity display can discard part of that retained summary.

**User effect:** Expanding Activity or a long contributed key/value panel still leaves details permanently ellipsized, contrary to the requirement that expanded details expose retained data and wrap to terminal columns.

**Smallest safe fix:** Preserve the existing compact formatters, but supply untruncated, sanitized detail rows when these panels are expanded. Let the panel-view renderer perform wrapping and scrolling. Add narrow-width tests with distinctive suffixes in retained activity summaries and contributed values; verify those suffixes become reachable through expansion and paging.

## Minor findings

### 4. P2 — Removing the selected panel can leave its replacement selection offscreen

**Locations:** `extensions/atelier/src/sidebar.ts:919–920`; `extensions/atelier/src/sidebar-panel-view.ts:65, 88–97`

When the selected panel disappears, selection resets to the first available panel, but neither reset requests `ensureVisible`. The existing viewport offset is merely clamped to the remaining total height.

**Reachable case:** Navigate to a contributed panel near the bottom of a sidebar that remains taller than the viewport, then unregister that selected panel. Selection becomes `agent`, while the viewport can remain near the bottom. The selected header and marker are invisible until another navigation action requests visibility.

The disappearance test verifies the selected ID and offset deletion, but not replacement-header visibility (`tests/sidebar-panels.test.ts:99–104`).

**User effect:** Keyboard navigation temporarily has an invisible selection after a live panel removal.

**Smallest safe fix:** When replacing an invalid selected ID, set `ensureVisible = true` while keyboard navigation is active. Add an assertion that the replacement panel's header lies within the viewport after removal from a genuinely scrolled layout.

## Behaviors considered but declined to judge

- **Physical terminal appearance and graphics deletion/refresh artifacts:** no physical Kitty or regular-mode visual check was performed. Source and string-rendering tests cannot establish actual terminal appearance.
- **Active LSP diagnostics:** the supplied probes timed out; this is inconclusive, not evidence of a clean LSP result.
- **Independent test execution:** no commands were executed in this review. The reported passing results are parent verification, not a reviewer rerun.
- **Saved configuration contents and private stash/auth data:** not read. Activation has test evidence, but I did not independently inspect or dump live settings.
- **Whole-snapshot byte identity and unrelated upstream behavior:** compared relevant named seams, not every copied file. No unrelated upstream refactoring recommendations are made.
- **Chez­moi persistence and rollback execution:** documentation was inspected; saving, applying, and physically exercising rollback were outside this read-only review.

## Readiness verdict

**NOT READY — BLOCK.** Fix Important findings 1–3 before treating the requested sidebar interaction as complete. The existing passing suite bypasses the host event pipeline at precisely the two input seams where the fullscreen failures occur. Finding 4 is a non-blocking corrective note.

No source or configuration edits were made. Tests and physical visuals were not rerun; terminal appearance remains an explicit residual risk.