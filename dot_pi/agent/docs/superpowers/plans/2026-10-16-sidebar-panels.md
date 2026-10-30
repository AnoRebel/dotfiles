# Expandable Atelier Sidebar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans for native implementation, or superpowers:subagent-driven-development if the user explicitly selects delegation. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add independent in-place expand/collapse and scrolling to Atelier panels without losing the existing UI or stealing composer focus.

**Architecture:** Keep a managed local snapshot of Atelier 0.16.0, with a small renderer/controller patch and testable panel view state. Existing panel builders remain the source of data and styling; no changes to installed npm files. Keep the npm package inactive but installed for rollback.

**Tech Stack:** TypeScript, Pi 1.2.0 extension/TUI APIs, Atelier 0.16.0 source, Bun tests, existing chezmoi management. No new dependencies.

**Spec:** `../specs/2026-10-16-sidebar-panels-design.md`

## Global Constraints

- Expansion stays inside the sidebar, not a detail modal.
- Preserve the Atelier look and all existing panels.
- No new global shortcut, model tool, external UI framework, or disk settings.
- Fold/scroll state is session-scoped.
- Do not enable terminal-wide mouse reporting in regular mode.
- Do not modify installed npm source or the already verified Prompt Stash implementation.
- Keep native graphics, contributed panels, settings, queue composition, and lifecycle cleanup.

## Review Focus

- A permission arriving during sidebar keyboard navigation must wait, not steal focus: test UI-lease acquire/release.
- Graphs partially clipped by scroll must not draw over another panel: test Kitty image rows/cropping and text fallback.
- Data shrinks or a panel disappears while selected: test index and scroll clamping.
- A sidebar hides/resizes while keyboard-focused: test focus return and original editor draft preservation.
- Very long Unicode text at short/narrow dimensions: assert width/height bounds and selectable headers.

## Task 1: Preserve baseline in a managed local Atelier snapshot

**Files:**
- Create `extensions/atelier/index.ts`, `extensions/atelier/extensions/`, `extensions/atelier/src/`, `extensions/atelier/LICENSE`, and a provenance README.
- Modify `settings.json`: replace `npm:pi-atelier` with an entry having `extensions: []`.
- Modify `tests/atelier.test.ts` and `tests/atelier-startup.test.ts` to load the local snapshot.

**Interfaces:**
- Consumes installed `npm/node_modules/pi-atelier/{src,extensions,LICENSE}` at version 0.16.0.
- Produces a local default extension export with the existing `/atelier` commands and configuration location unchanged.

- [ ] Add a loader assertion that exactly one Atelier extension is active and points to the local entry; verify it fails before configuration changes.
- [ ] Copy the unmodified source and license, add the root default-export entry, disable only the npm extension entry, and update test references.
- [ ] Run `tests/run.sh`; expect the existing 51 tests and local-loader check to pass before adding panel behavior.
- [ ] Retain rollback instructions; do not commit or push without a separate user request.

## Task 2: Add panel view state, layout, and in-place interaction

**Files:**
- Create `extensions/atelier/src/sidebar-panel-view.ts`.
- Modify `extensions/atelier/src/sidebar.ts` and `extensions/atelier/extensions/index.ts`.
- Create `tests/sidebar-panels.test.ts`.

**Interfaces:**
- `SidebarPanelViewState`: collapsed/expanded panel IDs, selected panel ID, per-panel content offsets, sidebar viewport offset, keyboard-active state.
- `createSidebarPanelViewState(): SidebarPanelViewState` creates session-local defaults.
- Extend `SidebarRenderOptions` with optional panel view state and a layout callback returning panel/header/body hit ranges.
- Extend `SidebarController` with `focusPanels(): void` for `/atelier panels`.
- Extend controller options with `onInteractionChange?(active: boolean): void` to emit `local-permissions:ui-lease` using a session-unique ID.

- [ ] Add failing tests: header activation expands then collapses; two panels have independent states; searching is unrelated and the composer text remains unchanged.
- [ ] Add failing tests: expanded TODOs include pending/completed items during a run, expanded Activity includes retained rows, and expanded Tools includes names even when the compact view omits them.
- [ ] Keep existing automatic layout as the initial state. Merge adjacent groups by panel ID before applying explicit expanded/collapsed views. Preserve panel roles, borders, metrics, and contributed rows.
- [ ] Use native terminal-column utilities for wrapped details and a measured viewport. Keep expanded body windows bounded, headers reachable, and offsets clamped. Do not split native image sequences without the host's cropping utilities.
- [ ] Add normalized `handleMouse` for header clicks and wheel scrolling in fullscreen. Consume only handled sidebar gestures and never request composer focus from ordinary clicks.
- [ ] Add `/atelier panels` and focused keyboard input: Up/Down selects, Enter/Space toggles, PageUp/PageDown scrolls, Escape releases focus. Show an inline hint only while keyboard navigation is active.
- [ ] Release focus/UI leases on Escape, hide, shutdown, reload, and disposal. Preserve regular-mode terminal selection and provide keyboard access in both modes.
- [ ] Run targeted tests with `tests/run.sh -t 'sidebar panel'`; expect all interaction and layout assertions to pass.

## Task 3: Verify integrations and save managed files

**Files:**
- Update local Atelier integration tests and provenance README.
- Save only local code/config/tests to chezmoi; keep Prompt Stash data excluded.

- [ ] Add matrix tests for widths 28/36/44/60/72 and heights 8/12/24/40/120, long Unicode, disappearing data, all-folded states, and repeated expand/scroll/resize cycles.
- [ ] Test real local Atelier startup and queue composition, contributed panels, keyboard focus restoration, UI-lease behavior, and disposal of stale components.
- [ ] Test Kitty graphics clipping and no-graphics fallback; verify no graph bleeds across panel borders.
- [ ] Run the full `tests/run.sh`, explicit `tsc` with host peer mappings, and active LSP probes. Record actual coverage and any inconclusive diagnostics.
- [ ] Save the local snapshot, config, and tests to chezmoi after verification. Leave the installed npm package unchanged for rollback.
- [ ] Ask the user to visually check native terminal behavior after a clean restart; do not claim an unperformed visual check.

## Self-review

All requested interactions are covered by Task 2. Task 3 covers resize, lifecycle, graphics, and focus risks. The local snapshot is needed because the installed extension does not expose a sidebar renderer injection hook. No agent delegation, commit, or push is authorized by this plan alone.
