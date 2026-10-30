# Settings hub ledger — plan: docs/superpowers/plans/2026-10-28-settings-hub.md

## COMPLETE — implemented, verified and saved

User approved the design and implementation plan (“Approve and implement directly”). All6 native implementation tasks are complete; no additional approval is needed. Do not redo the completed hub, Pringled integration, UI, permissions or workers.

Final **bd6cd351c PASSED:177 tests /0 failures /6469 assertions**, all3 mapped Pi1.4.0 compilers, and all3 UI/Pringled/hub registration audits. Log: `setup-review/settings-hub-release-verified.log` (local verification log, not saved to chezmoi). Expanded hub compiler includes the new registration audit. Separate b60a76d91 also passed expanded compilation and3 audits.

Effective registration: **33 extensions /15 unique shortcuts**, exactly1 `/settings-hub` command,0 hub shortcuts/tools. Native `/settings` stays native. Original TODO/question/Lens and routed write/edit owners retained; no upstream helper/chrome duplicates. Audits register factories only: no session start, tool/model execution or coding agents.

**Save proof:**20 source/test/config/audit/README hashes matched; all28 explicit paths (source20 +approved planning/context docs7 +manifest1) saved and scoped verified exit0. Manifest: `setup-review/settings-hub-verified.sha256`. Dynamic planning/status notes are excluded from source hashes and resaved separately after recording completion. Unchanged live settings verified against `dot_pi/agent/encrypted_settings.json.age`; no plaintext settings.json source. Chezmoi git autoCommit/autoPush were false. The existing config-template warning was left unchanged.

No actual preference values, package activation or permissions changed during setup. No automatic reload, chezmoi apply/init/regenerate, commits/pushes, dependencies, npm/core source edits or agents. Current Pi still needs a **human-issued `/reload`**, then `/settings-hub`.

## Scope and use

README: `extensions/settings-hub/README.md`. Approved spec: `docs/superpowers/specs/2026-10-28-settings-hub-design.md`; plan above; impact: `specs/IMPACT_LATEST.md`; design context: `.impeccable.md`.

- Five tabs: General / Appearance / Models / Tools & safety / Helpers; follow the active Pi theme.
- Split A only at actual component viewport >=120 columns and24 rows; compact B below that. Native Input/ScrollViews, per-tab drafts/focus/search/scroll, short-screen Details/actions, cell-width-safe Unicode.
- General stages User startup defaults (`quietStartup` false/true/header and collapseChangelog). Save is explicit, startup-only, preserves unknown keys and Project precedence. Defaults are in `read().defaults`, not a separate defaults() method.
- Appearance uses an exclusive ephemeral preview, separate from canonical layers. User Save persists supported edits; Undo/discard preserves unrelated base changes and new panels. Existing mutation callers use `getBaseConfig()` rather than spreading effective preview values into base.
- Helpers remain manual until explicit Session Apply; reset on reload/session replacement. Query/apply makes no model request. Settings capability identity is separate from request-cancellation generation, so the hub lease does not invalidate it.
- Model/auth/theme/native extras are readonly or exact **Prepare /command** handoffs. Theme name setters persist, so theme stays with `/settings`. SidebarStatus has no numeric width: show owner-managed Session status and existing resize controls, not fabricated persistence. Unavailable namespaced panel placement remains configurable with explicit help.
- Handoffs resolve drafts, close through native done, release the lease, then recheck session, owner/allowlist, idle/pending messages and EMPTY editor. Human presses Enter. Existing drafts are preserved; no model/process dispatch or private core handler. Host-close failure suppresses insertion.
- Approvals/questions/foreign modal leases take priority, including canonical human-wait ownership when permission prompting is disabled. Lifecycle cancellation is idempotent. Normal accounting metadata does not retire preferences; actual session_tree/session/input/shutdown/agent-start does.

## Task evidence

1. **Typed state/native General:** be596284d138/0/5517 +mapped compiler0; initial missing-module RED, then targeted4/0/28 including private parse-error redaction. Historical13-file checkpoint saved/verified.
2. **Canonical/effective appearance owner:** bd92d1883 full146/0/5601 +all3 compilers0; targeted8/0/86, active5-path LSP errors clean at that checkpoint. Actual footer/sidebar/TODO/diagnostic/all-off width/resize tests; failed save/retry, Project/Session precedence, stale owner, pending-save new panels, no layer leakage. RED→GREEN.
3. **Helper owner/fixed rows:** b6f61cb65 full152/0/5664 +all3 compilers0; targeted12/0/100, active4-path LSP clean at that checkpoint. Shared command setter, strict flags, manual reset, cancellation, unavailable owners, exact registered handoffs, no credentials dump.
4. **Native view:** b19711a0a full160/0/6383 +all3 compilers0; targeted8/0/721. Real fullscreen raw click/modified/drag/stale-resize/footer Undo/reorder/page/wheel-burst/footer-wheel tests; no transcript leak. Native search caret; real regular-mode keyboard without mouse capture. Boundary119×30/120×23/120×24, widths0/1/8/40/80/120/180 and short heights. Footer hit-map, Details-target, full button areas, Preview labels and wheel regressions observed RED→GREEN.
5. **Command/lifecycle/handoffs:** b33e2e3ca full173/0/6453 +all3 compilers0. Native SelectList dirty confirmation, tiny confirmation mouse/wheel, canonical human-wait, foreign leases, async captured-tab Save, reacquired appearance preview, new-panel-preserving Undo, host completion failure and stale delivery. Model/dispatch/process counters0. Earlier missing required fixture `appearance.stored` and TS optional-active guard errors were corrected; superseded failures are not open defects.
6. **Final review/docs/save:** final177/0/6469 +all3 compilers +all3 audits0 as above; all-hub targeted43/0/982. Source manifest20 paths, scoped save28 paths, final metadata notes separately verified.

Task 1: complete. Task 2: complete. Task 3: complete. Task 4: complete. Task 5: complete. Task 6: complete.

## Final self-review and rulings

- Preview vs canonical state, concurrent panels and pending saves: reviewed and regression-tested. Only edited keys/IDs are merged; actual persisted User metadata stays distinct from newer canonical entries.
- Scope precedence/unknown keys: reviewed, native and owner tests pass. No global atomic transaction promise or new width/theme persistence.
- Native partial writes: public `SettingsManager.fromStorage()` reproduced optimistic-cache vs disk mismatch (RED). Backend now uses public async reload before Save and after failed flush, reports only supported persisted fields, preserves draft/unknown keys and retry. General Undo uses actual persisted values. Baseline rebases after failure while preserving draft, so Default can still be saved. RED→GREEN.
- Async lifetime: native done/lease cleanup, host-close failure, captured tab, new preview after Save, stale/replacement callbacks and canonical question ownership reviewed/tested.
- Geometry/selection/focus: native fullscreen/regular-host coverage above; no forced regular-mode mouse reporting. Human visual/IME behavior is not claimed.
- Ruling: bind preferences to Session/lifecycle, not exact leaf. Real public SessionManager accounting append must not silently discard drafts. Explicit session_tree still retires UI; no branch framework added.
- Ruling: existing Nerd Font/completion preference failure behavior remains session-effective; startup visibility is the rollback-enabled menu preference. Rollback restores only touched fields and preserves unrelated concurrent updates.
- The first final audit shell omitted managed NODE_PATH, causing upstream pi-polish SDK import failure AFTER176 tests/all3 compilers passed. Corrected verification environment, not package source; final managed audit gate passed. README documents shell setup.

## Limits and human follow-up

Active LSP18-path sweep timed out/inconclusive; final2-path retry confirmed1 file clean and1 timed out, with0 reported errors. This is **not** a globally clean LSP claim. All3 mapped compilers passed against the managed SDK.

After your `/reload`, check theme/light-dark rendering, wide/narrow resize, physical mouse/drag/modified selection, tiny help/actions, IME caret, permission/question focus recovery and empty/nonempty editor handoffs. No physical-terminal result, actual provider consumption or source-version rollback was tested. Native `/settings`, `/atelier display`, `/atelier panels` and `/helpers` remain available.

Browser companion b1a7d0e09 completed exit0. Cleanup found stale PID metadata and did not signal unrelated processes. Local mockup artifacts retained under `.superpowers/brainstorm/4128355-1793148275/content/`; old keyed URL is not live. No token/runtime files or logs were saved.

Prior Task1/Pringled hash manifests are historical bytes deliberately superseded by the final source manifest for changed files. No callable compaction tool was exposed; a future session should read this ledger, not redo implementation.
