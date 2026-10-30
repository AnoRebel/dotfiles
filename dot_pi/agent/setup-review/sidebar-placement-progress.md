# Independent component placement controls — 2026-10-20

## Approved behavior

User asked for enable/disable/toggle settings for sidebar components and independent controls for their alternate sections when responsive placement moves them. Confirmed: separate persistent Sidebar and Inline/fallback switches, one visible copy maximum. Sidebar off + fallback on uses inline; both off hides everywhere. Screen size never overrides explicit off. User also explicitly chose all sidebar panels off is valid and collapses the empty rail, rather than restoring Agent. Defaults preserve current placement.

Small-change implementation, native/direct TDD, no agents/npm edits/dependencies/commits/apply. No new fallback renderers. Existing fallback renderers are TODOs and diagnostics; other panel content remains sidebar-only.

## Source correction / scope

`/atelier display` opens the existing Settings Workspace / Sidebar Editor where panel visibility is edited. `/atelier panels` focuses panel navigation/expansion and must keep that behavior. Earlier worker README/handoff wording wrongly said to enable its optional panel through `/atelier panels`; correct those docs to `/atelier display` without altering worker product code.

Minimal implementation:
- Add User-only booleans `showInlineTodos` and `showInlineDiagnostics`, default true; include in user settings persistence/runtime application, not session/project display overrides.
- Add two explicit fallback rows to the current Sidebar Editor, with draft/save/undo/default behavior matching sidebar visibility.
- Preserve all-off layouts; remove last-visible-panel enforcement. A split-pane content predicate collapses the rail without losing the user's preferred width/mode or forcibly changing panel settings.
- Extend the existing session-qualified TODO presentation query and original-renderer diagnostics lease with inline permission. Keep stale/missing-host fallback behavior, lifecycle, completed-task retirement, original lens engine and one-owner rules.

## Complete — verified and saved

Resumed at the user's request. Original 14-file WIP hashes matched before changes. Product code was unchanged in this verification session. Added both placement tests to mapped typecheck coverage; corrected their two implicit-any callback types; added failed-Save/retry coverage. Worker README, plan and historical ledger now identify `/atelier display` → Sidebar Editor, not `/atelier panels`, as the visibility editor.

Final proof `b6b90c811`: **121 tests / 0 failures / 5411 assertions**, managed Pi1.3.0 mapped tsc exit0, registration audit exit0 (**31 extensions / 15 unique shortcuts / one TODO-question-lens owner**). Log `setup-review/sidebar-placement-final-save-coverage.log` is local-only. Earlier `b48291024` failed only on two newly included test callback types after120/0; corrected `ba38794f7` passed120/0 and compiler/audit. Final121-test run includes the additional Save failure regression.

Active LSP14-path probe returned inferred-project SDK/Node dependency warnings and pre-existing structural lint findings (including Reflect.apply in unchanged host adapters), not a clean result. Mapped compiler is the authoritative typecheck here. Final test-only error probe returned0 diagnostics.

Self-review: saved values apply only after successful persistence; failed Save leaves live values unchanged and draft retry succeeds. Undo/default covers both placement flags. All-off presentation releases rail width through existing visibility/navigation lease cleanup; re-enable retains44-column preference. Session-qualified TODO query and current diagnostics lease enforce one visible copy, with stale/missing-owner native fallback unchanged. No duplicate store/tool/renderer/engine. Self-review only; no reviewer agent authorized.

Reload warning investigated separately (`b691d78b9`, registration-only): both `write` and `edit` are owned at factory time by `@utpalsinghdev/pi-remote-workspace/extensions/index.ts`, including Local mode. Pi-pigment0.3.2 intentionally detects that owner and yields. Ruling: preserve routing and leave pigment/config/packages unchanged — suppressing the notice via disabledTools would disable pigment's only remaining configured tools, not restore its renderer. No operation or remote connection was executed by the check.

Do not run chezmoi apply/restore/reset. Original WIP manifest remains historical; final source hashes are `setup-review/sidebar-placement-verified.sha256`.

## Checks / sequence

- [x] Six new regressions observed RED for missing defaults/User-only flags/editor rows, all-off normalization, empty rail and routing permissions.
- [x] Minimal config/settings/split/routing changes implemented. Focused `tests/sidebar-placement.test.ts`: **6 pass / 0 fail / 284 assertions**. Tests exercise actual runtime saved-patch application and real TuiMainScreen main-width allocation. Corrected test-only assumptions: row focus must navigate upward as well as downward; getSidebarWidth is the saved preference, not reserved width.
- [x] `tests/sidebar-placement-owner.test.ts`: **1 pass / 0 fail / 20 assertions**. Actual Atelier factory with its existing injected config persistence, real settings workspace, TODO query and original diagnostics routing. Covers live Save, sidebar vs inline, wide/narrow/wide, explicit inline off and config reload. It uses a lightweight host; the focused split test uses the real regular renderer. No user config files were modified by the owner fixture.
- [x] Add both new test paths to `tests/ui-clarity-typecheck.json` (currently not included there; tests/run.sh already picks them up automatically).
- [x] Run full `tests/run.sh`, then `node npm/node_modules/typescript/bin/tsc -p tests/ui-clarity-typecheck.json`, then registration audit `NODE_PATH=/home/ano/.pi/agent/install/releases/1.3.0/node_modules bun setup-review/ui-load-audit.ts`. Expect zero failures; do not reuse worker113/0 as current-placement proof.
- [x] Active LSP probes for changed paths and self-review: failed Save leaves live values unchanged; undo/default handles placement flags; all-off releases navigation/UI leases; enable again restores preferred width; stale/missing host keeps existing native fallback; no duplicate copy/store/tool/engine.
- [x] Correct worker README and any stale handoff/plan wording: optional panel visibility is edited via `/atelier display`, NOT `/atelier panels` (which is navigation). No worker product changes needed.
- [x] Save ONLY verified explicit placement source/tests/docs to chezmoi after full verification; no private runtime/auth/session/task/report data or logs. Update handoff/task status, then stop or ask user for a physical terminal check.

## Current implementation / exact files

- `extensions/atelier/src/types.ts`: two global User flags in AtelierConfig/DisplayPatch; excluded from SessionDisplayOverride.
- `extensions/atelier/src/config.ts`: default-on booleans, validation and User-only precedence.
- `extensions/atelier/src/state.ts`: successful saved User patches update live placement flags.
- `extensions/atelier/src/settings-workspace.ts`: two fallback rows, shared sidebar draft/save/undo/product-default handling, permits all panels off.
- `extensions/atelier/src/sidebar-panels.ts`: all-off layout is preserved; no forced Agent.
- `extensions/atelier/src/split-pane.ts`: optional hasContent predicate yields presentation off/effective width0 without losing width preference.
- `extensions/atelier/src/sidebar.ts`: wires hasContent to configured visible panels.
- `extensions/atelier/src/diagnostics-widget.ts`: optional inline permission on renderer lease; stale/missing host falls back as before.
- `extensions/atelier/extensions/index.ts`: authoritative live flags feed TODO query and diagnostics lease.
- `extensions/todo/{sidebar,index,todo-overlay}.ts`: semantic todoInlineHidden helper considers sidebar visibility and inlineEnabled; computes retirement rows before hiding; canonical store unchanged.
- `tests/sidebar-placement{,-owner}.test.ts`: new focused/config/UI/owner regressions.

No installed npm edits, dependencies, commits, agents or live child launches. No product config/settings values changed. Completed UI/workers were not reimplemented. Source checkpoint `b57a284f1` saved and scoped verified21 explicit files, exit0; final status notes saved/scoped verified separately. Known chezmoi config-template warning left untouched; no init/regenerate/apply. Harness placement task complete. Physical terminal appearance and live child behavior are not claimed.

Baseline before new code: worker checkpoint `b362e1260` full113/0 /5102 assertions, mapped tsc0, audit31 extensions/15 shortcuts/one TODO-question-lens owner. Worker source17-file save/scoped verify `bfda2c7d4` passed; final notes resaved/verified. Physical terminal and live-child limits remain.
