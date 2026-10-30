# Integration ledger — plan: docs/superpowers/plans/2026-10-28-pringled-integration.md

## Approved scope

Design `docs/superpowers/specs/2026-10-28-pringled-integration-design.md` approved by questionnaire. Direct/native implementation only. No installed npm-source edits, dependencies, coding agents, real provider calls, browser launches, commits/pushes or chezmoi apply. Managed version now1.4.0.

User decisions: helpers manual/opt-in only; keep Atelier editor/activity and only compatible polish tools; next suggestion uses widget + explicit empty-draft accept command. Separate new request: unified OMP-style settings hub with mouse/tabs. Explicit priority is finish integration FIRST, then design hub; no hub implementation approved.

## Findings

- pi-away0.1.2, pi-heads-up0.1.2, pi-next-prompt0.1.2 schedule separate current-model requests (up to2000 output tokens/current reasoning). They expose no config. Next expects trailing plain spaces, incompatible with Atelier's framed editor.
- pi-polish0.1.7 chrome forces editor padding and duplicate activity; user chose not to load chrome. Tools guidelines conflict with context-mode; text-only renderers can hide rich reads; write renderer presents overwrites as all-new content. Adapter must preserve original rendering where necessary and never change execution.
- pi-feedback0.1.0 difit adds untracked files to real index and cleanup resets captured names, risking concurrent staging; private index required. Home cwd is not a repository; explicit local repo picker required. Keep loopback-only server/proxy.

## Baseline and repairs

`b15547b09` failed before product integration:116 pass/3 fail/1 module error. Confirmed permissions extension SDK symlink targeted removed managed1.2.0. Repointed only local `extensions/permissions/node_modules/@earendil-works/pi-coding-agent` link to existing1.4.0; no installed package source changed. Repaired baseline `bcbf5d32c`:121 pass/0 fail/5411 assertions; registration37 extensions/15 shortcuts passed. Ruling: repair stale local dependency resolution before compatibility work — prevents misattributing pre-existing failures — link will need refreshing on future managed upgrades unless installer handles it.

## Execution checkpoint

- Expected missing-adapter RED observed for helpers (`b4ebc14aa`), polish (`be04f6d85`) and feedback (`b044d2dc8`); those early runs also reported the pre-existing SDK resolution error, subsequently repaired.
- Helpers implemented: `b04cc47ef`6 pass/0 fail/35 assertions. Polish imports actual installed tools, no chrome: `b839096cc`1/0/12 assertions.
- Feedback private-index/blocked-mode tests: `bcf35ffd1`3/0/9 assertions. Real local difit + loopback proxy (browser opening intercepted): `bffd2185a`2/0/18 assertions; sends owning-session comments, preserves concurrent staging and suppresses stale tree delivery.
- Active source/test/audit10-path LSP error probe:10 confirmed clean/0 diagnostics. Initial mapped compiler found one tuple inference (`sessionId` accidentally widened with nullable leafId); corrected with readonly tuple, later runs supersede that initial failure.
- Added linked-worktree index test; final suite pending. Local `extensions/pringled/index.ts` now owns integration. Five package entries changed to `extensions:[]`, packages retained. Shared previous typecheck mapping updated from removed1.3.0 to managed1.4.0; own project maps1.4.0 as well. No installed npm source edits. Settings NOT saved yet and no reload issued.
- Full verification `be8f75072` launched (suite, both compilers, old/new registration audits). During self-review found exact-leaf feedback binding would reject normal assistant/tool progress on the same branch while review is open. Added same-branch progress to real difit regression; `b0e7bfd2b` expected RED pending. Fix after observing RED: allow descendant leaf on same branch, retain session/tree/shutdown guards. This intermediate checkpoint is superseded by the final proof below.

Ruling: local loopback proxy follows upstream MIT protocol but handles startup/HTTP errors and lifecycle ownership locally; upstream's exported proxy has no startup error rejection. Included third-party license notice. No browser or provider call executed in verification.

## Complete — verified and saved

`bb952563c` final secured run: **134 tests / 0 failures / 5489 assertions**, both existing UI/permissions and new integration mapped compilers exit0 on managedPi1.4.0. Existing registration audit32 extensions/15 unique shortcuts/one TODO-question-lens owner passed. New audit proves five unique local commands, no direct Pringled upstream/chrome activation, and unchanged pi-remote-workspace write/edit ownership. Latest source/test/audit10-path active LSP error check clean; final feedback/test2-path check clean. No claim all stylistic hints were audited away.

Final feedback fixes: `b0e7bfd2b` same-branch-progress regression observed RED (browser Send ignored after ordinary leaf advance). Minimal ancestor-membership guard fixed it; `b6f257404` full134/0 +both compilers/audits passed. A direct foreign-Origin request with the send header observed RED204 instead of403; proxy now requires matching Origin when present. Final secured suite above includes both fixes.

Self-review complete against design/plan. No reviewer agent authorized. Checked manual default, session-only opt-in/reset, settled/user-work gating, request cancellation/identity, empty-draft-only acceptance, custom-UI/permission exclusion, original rich/write rendering, unchanged tool executors and guidelines, private index with linked worktrees/unborn repos/concurrent staging, session/branch ancestry, post-cleanup identity recheck, loopback/Host/Origin/header guards, process/proxy cleanup, explicit local repo selection and reference validation. All original UI/workers/permissions remain unchanged except mapped compiler paths and repaired local SDK dependency link.

Known minor/limit: remote mode is the latest branch notice, not a live query (upstream exposes none); after `/remote stop` one normal prompt may be needed before feedback is allowed. It fails closed and is documented in code/README. Index staging is a snapshot at review open; reopen for newly changed staging. Copy unsent comments before branch/session switches/reload; stale delivery is discarded. No new dependency, framework, installed npm-source edits, coding agent, real provider call or desktop browser launch.

All20 explicit integration source/test/doc/config files saved and scoped verified exit0. Settings explicitly saved with `chezmoi add --encrypt`; source remains `dot_pi/agent/encrypted_settings.json.age`, and absence of plaintext source was checked. Initial `bdabc9e8a` mixed plain-add attempt stopped at confirmation that settings would lose encryption; no plaintext conversion occurred. Retried settings with explicit encryption, then non-settings add +all20-path verify passed. Final status notes saved/scoped verified separately. Hash manifest `setup-review/pringled-verified.sha256` covers16 immutable source/test/plan/audit paths, not settings or evolving notes. Known chezmoi config-template warning left alone: no apply/init/regenerate. No reload issued. Harness tasks4/5/6 complete; settings-hub design is next.

## Next request — settings hub

Follow-up hub implementation and automated checks are complete: native `/settings-hub`, existing Pi TUI, responsive tabs, supported owner bridges and safe command handoffs. Final177/0/6469 +all3 compilers+3 registration audits passed. Final source-save status/human follow-ups: `setup-review/settings-hub-progress.md`. The helper source now also exposes a strictly session-qualified settings capability without model calls; the shared `/helpers` setter/manual defaults are preserved. Earlier Pringled hashes remain historical checkpoint bytes, superseded by the final hub source manifest for deliberately changed files. No package activation, credentials or live preference values changed. Do not redo this integration.

## Limits

Physical terminal/browser and real model consumption remain unchecked. Do not launch agents. Preserve encrypted settings source. No logs, private reviews or runtime/session data are saved.
