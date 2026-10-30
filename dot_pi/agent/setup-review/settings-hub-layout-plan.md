# Approved OMP-style Settings Hub Implementation Plan

> **For agentic workers:** Use executing-plans to implement this plan task-by-task, directly in this session.

**Goal:** Match the browser preview approved by the user, preserving existing settings behavior.
**Architecture:** Replace presentation in the existing native TUI view/layout; assign meaningful groups in the existing row builder. Reuse native Input/ScrollView, existing state, owner APIs and lifecycle. No second renderer or settings store.
**Tech Stack:** TypeScript, Pi 1.4 TUI, Bun tests, existing mapped TypeScript compiler.
**Spec:** Approved `/home/ano/.pi/agent/.superpowers/brainstorm/708988-1793359098/content/omp-layout-first.html`; user: “implement it exactly like how it looks in that preview”.

## Design and constraints

- Thin Settings frame; one horizontal category bar, restrained active-tab background, narrow section sidebar, grouped headings and aligned setting/value columns. Bottom contextual help, explicit Save/Undo/Default/Close, bottom key legend and pending indicator.
- Appearance selected in the browser is an example of that tab, not permission to change the existing General startup selection. Preserve initial category and all state semantics.
- Narrow view: section jump bar in place of sidebar; values remain aligned where space permits. Tiny views retain keyboard-accessible actions and Details.
- Search is hidden until `/`; native cursor/IME and click-caret semantics preserved. Tab/Shift+Tab and Left/Right change category outside search; Up/Down move settings/actions; Ctrl+Up/Down jump groups; Shift+Up/Down retain reorder.
- Section clicks/jumps select first row, reveal it, and update help without editing. Hover never changes keyboard focus. Native mouse guards, wheel ownership and resize invalidation remain.
- Real registered panels replace illustrative mockup rows. Current Pi theme supplies colors; active tab/hover use existing theme background tokens. No hardcoded cyan theme override or fake footer preview.
- No new editable settings, provider/model calls, credential access, permission changes, dependency installations, native/core/npm-source edits, automatic reloads or commits.
- Scope: `extensions/settings-hub/{layout,view,providers}.ts`, targeted layout/input/owner tests, README and setup-review notes. Keep index/state/contracts unchanged unless an evidence-backed integration defect requires otherwise.

## Approaches

Selected: native presentation replacement matching approved prototype, preserving existing backends. Rejected: cosmetic patch (cannot produce sidebar/grouping), settings-coverage expansion (user chose layout parity first).

## Review Focus

- Group headings must not count as editable rows; focus/reveal/page navigation must account for them.
- Framed/padded coordinates must be used consistently for row, search, section and action hit tests; no transcript wheel leakage.
- Narrow widths, Unicode and IME markers must remain bounded; every important action stays reachable at 1-row height.
- Filter/resize/tab return preserves drafts/focus/scroll; filtered sections and stale geometry cannot edit wrong controls.
- Saving, owner-unavailable guidance, partial-write honesty, dirty-close confirmation and lease priority must remain unchanged.

## Task 1: Native layout and grouping
**Files:** layout.ts, view.ts, providers.ts; tests/settings-hub-layout.test.ts and input.test.ts.
**Interfaces:** computeHubLayout(width,height) supplies bounded body/sidebar/list/help/footer rects; existing createSettingsHubView API and HubRow.group remain unchanged.
- [x] Add failing tests for frame/sidebar/value alignment, bottom help and section jumps without edits.
- [x] Run targeted tests and confirm expected RED (b34bbec3f: 5 expected failures; additional owner-label/group test also RED).
- [x] Implement bounded layout, row groups/columns, section navigation, optional native search and themed chrome.
- [x] Update old geometry-specific tests to follow rendered coordinates, preserving their original behavioral assertions. Lifecycle fixture now finds selected controls past frame/sidebar separators; owner-command labels and aligned value assertions follow approved copy.
- [x] Run targeted tests GREEN (b7b2ec2b5: 42 pass / 0 fail / 952 assertions; full final suite covers subsequent underline/reorder refinements).

## Task 2: Verification and review
**Files:** existing targeted tests and additional layout/input cases where required.
**Interfaces:** same native TUI public APIs and owner factories.
- [x] Exercise wide/narrow/tiny/Unicode, keyboard/mouse/search, paging, scrolling and lifecycle suite.
- [x] Full gate b72daa905: `sh /home/ano/.pi/agent/tests/run.sh --timeout 15000` → 184 pass / 0 fail / 6510 assertions, 34 files. Timeout budget raised from 5s after the unrelated baseline timing failure; no assertions removed.
- [x] All three existing mapped hub/UI/Pringled compilers and all three registration audits exit 0; 33 extensions / 15 unique shortcuts, one hub, no new tools.
- [x] Active LSP probe changed TypeScript files: final 6-path check confirms 1 clean, 5 timed out; no global-clean LSP claim. Earlier inferred-project SDK/Bun/style findings are not authoritative.
- [x] Actual native TUI frames exported for wide/narrow/General/light-theme. Inspected wide, narrow and light browser screenshots; each frame asserts exact dimensions. FORCE_COLOR=1 used only for offline export to reproduce terminal bold/underline (Chalk disables them in non-TTY); live theme remains untouched.
- [x] Self-review: original state/index/contracts and owner stores untouched; native Input, mouse modifier/drag/stale guards, wheel capture, one-row actions and lease/partial-write tests retained. No fresh-agent review (not authorized).

## Task 3: Documentation and managed save
**Files:** settings-hub README, setup-review/layout progress/manifest, explicit chezmoi sources.
- [x] Document new layout/keys and verification limits.
- [x] Save only changed explicit managed files, including the earlier obsolete mcp-adapter key removal using its existing encrypted source; no apply (b570830d9 exit 0, 11 initial scoped files verified).
- [x] Verify scoped source/live matches and record test results and source hashes; final notes/manifest saved separately.
- [x] Handoff requires human-issued `/reload` then `/settings-hub`; physical terminal verification is not claimed.

## Execution ledger
- Ruling: managed live home configuration is not a Git checkout; use scoped baseline copies under setup-review/settings-hub-layout-original, not branch/worktree/commit automation. Cost: file-based comparison rather than Git history.
- Pre-flight: layout geometry feeds view only; group metadata feeds view and existing filters; provider IDs/callback contracts unchanged.
- Baseline b2ccccdcd: 176 pass / 1 pre-existing timeout (`actual Atelier owner applies independent placement settings live and across resize/reload`, 5000 ms). Separate retry b7f3ead44: 1 pass / 0 fail / 20 assertions; the same placement test passed in 659 ms (no unrelated source fix).
- First targeted/compiler gate b97219592: superseded failures from old borderless fixture coordinates, old handoff labels and untyped test render helper. Corrected test fixtures rather than weakening production behavior. Native export b6ac8f5f4 passed; latest full gate b72daa905 passed on final runtime/test source.
- Active LSP 5-path probe: inferred-project missing SDK/Bun modules and style advisories, not authoritative. Added explicit string[] render-test return type; mapped compiler remains the type gate.
- Scope includes new tests/settings-hub-omp-layout.test.ts and lifecycle.test.ts assertion/fixture updates, plus offline setup-review/render-settings-hub-layout.ts. No index/state/contracts or owner behavior edits.
- Visual refinement RED→GREEN: required heading underline and model Authentication/owner labels; row reorder controls now appear only on selected/hovered row to avoid a full-height visual column. Full suite includes their tests.
- MCP warning fix: adapter migration check emits no mcpScript warning, +codemode already enabled. Before encrypted save, decrypted managed source/live comparison confirms scriptMode deletion is the ONLY data change; servers/credentials unchanged.
- Final self-review found no unresolved functional blocker. Physical terminal/IME/mouse/theme behavior remains a human check after human-issued reload. No actual settings values, credentials, policies or model settings edited.
