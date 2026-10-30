# Subagent usability execution ledger

Plan: `docs/superpowers/plans/2026-10-20-subagent-usability.md`
Spec: `docs/superpowers/specs/2026-10-19-subagent-usability-design.md`
Contract evidence: `setup-review/subagent-usability-contracts.md`

## Current state

Active harness task 2; Task 1 permission styling complete/saved (89 tests, mapped tsc0, 28 extensions/15 shortcuts audit0, explicit source save/verify0). User confirmed active TODO icon corrected after explicit in_progress update; no sidebar renderer change.

Human approved plan via questionnaire: Yes—implement directly. Native/direct method remains selected; no reviewer agents authorized. Task1 implemented test-first: six initial regressions RED (missing registry/client) then GREEN (6 tests/35 assertions). Added capability/contract rejection coverage. Task1 initially created rpc.ts/state.ts/workers.test.ts only; no agents launched at any stage. Task1 complete: `b62d7b386` full suite 96 pass / 0 fail / 4943 assertions, mapped tsc0. Initial run `b7128b934` had all tests green but tsc rejected a restoration cast; replaced it with explicit named construction before the clean retry. Task2 complete: `b5d1be600` full suite 101 pass / 0 fail / 5008 assertions, mapped tsc0. Six initial wait-state regressions observed RED after correcting a bad relative preload command; focused GREEN17/0. Additional live-mailbox-vs-full-history regression RED then corrected live-first projection. Task3 complete: `bc1ae9cb8` full105/0 / 5046 assertions, mapped tsc0. Three alias/handoff regressions RED then GREEN4/0. Native file-only characterization corrected to test its exit0/saveError branch (exit1 intentionally preserves original failure output); conflicting native claim helper also exercised. Task4 active.

## Self-review / decisions

- Spec coverage: named owned workers (Task1); honest delivery and waits (Task2); concise artifact-backed results and evidence/handoff (Task3); permission/loadout retention native-only (Task1) plus human-wait observation (Task2); command/panel and verification/save (Task4).
- Preflight: Task1 supplies exact owned worker/run/operation identity to Tasks2–4. Task2 supplies evidence facts to Task3, not parsed native display text. Tasks2–3 supply bounded human rows/handoff to Task4. All share current parent session/branch lifetime; mutation is prohibited until that identity is verified.
- Ruling: no new spawn surface — naming an existing owned native run and native resume cover approved reuse without another launcher or duplicate launch after a lost response. Cost: launching still uses existing native controls; adapter cannot retroactively authorize unknown runs.
- Ruling: no supervisor reply RPC exists; native Fleet remains reply owner. Pending wait labels require bounded exact native mailbox evidence (or unknown), not stale journal/activity. Cost: not every run/host will expose enough current evidence; unknown is honest.
- Ruling: current permission relay has no native run correlation. Expose a session-level Waiting for human observation, not a fabricated per-worker assignment. Cost: may require later native correlation support for a more specific label.
- Ruling: concise handoff/completion is an explicit human view; do not add a competing automatic model completion wake or rewrite native result history. Cost: existing independent launches retain their native completion verbosity.
- Ruling: include adapter tests/mapped typecheck in Task1 instead of waiting for Task4 — each task needs a real full-suite gate; cost: verification config changes earlier, not runtime behavior.
- Ruling: bounded artifact reads need O_NOFOLLOW on the opened descriptor; Atelier's existing bounded helper follows links. Use a small descriptor-bounded reader in evidence.ts with canonical-root validation rather than weakening symlink rejection or changing shared readers. Cost: a few local filesystem lines, not a new store.
- Ruling: no Git workspace/commit/reviewer dispatch for this plan — explicit handoff authority requires direct live configuration work, no commits and no agents. Durable ledger lives here rather than Git-dependent SDD scripts.

## Task4 / final self-review

- Native command `/workers`, optional `workers:owned` panel, lifecycle refresh, read-only native-component report view, unique file-only continuation and UI leases implemented. Four initial menu regressions RED then GREEN; concurrent-start test caught a dropped coalesced refresh, corrected by an event-driven dirty flush (not periodic polling).
- Additional RED→GREEN: delayed native lineage proof now persists a candidate and supports explicit reconciliation without another launch; canonical native completion notices supply artifact paths; alias snapshots preserve old labels on reload; 64KiB report preview is explicitly capped and retains full canonical file path. Test assertions that could be caught by the UI error handler were moved outside that callback.
- Self-review Important fixes RED→GREEN: 80 continuations grew owned cache to81; now cap64 while preserving named/candidate identities, including journal replay. Old-generation wait deadlines could cause 1ms refreshes; expiry now uses current named identities only, prunes old evidence and clamps distant timers to2147483647ms. Focused suite24/0.
- `b60b19edf`: suite111/0 /5093 assertions, tsc rejected overloaded event-union registration. Explicit registrations corrected that. `b4f286bcd`: suite113/0 /5102 assertions, tsc identified nonexistent `session_switch`. Managed1.3.0 uses `session_start` (startup/reload/new/resume/fork); unsupported registration removed, not cast. Fresh complete retry `b362e1260` PASSED: full113/0 /5102 assertions, mapped managed1.3.0 tsc0, registration audit0 (31 active extensions /15 unique shortcuts /one TODO-question-lens owner). No product code changed after this proof.
- Final active LSP probe of10 changed source/tests: zero reported diagnostics,6 confirmed clean and4 unconfirmed (one timeout +three silent-on-clean). Not a clean claim for all paths; mapped tsc passed.
- Final review is self-review only; no reviewer agent authorized or launched. No commits/worktrees/npm edits/dependencies/apply.

### Additional rulings

- Ruling: names initially support standalone async native children with exact branch artifacts; other native shapes remain Fleet-owned — avoids pretending Fleet display keys identify control targets — cost: foreground-only/workflow nodes are not nameable here.
- Ruling: lifecycle events only trigger refresh; branch-recorded native references establish authority — avoids late/foreign-event rebinding — cost: naming may wait for its native receipt on the branch.
- Ruling: read-only report viewing composes native ScrollView/DynamicBorder through abort-owned custom UI — select/input alone cannot show a long report accessibly — cost: one small presentation component, no second terminal renderer or data store.
- Ruling: persist an alias-reference snapshot in the owning branch, not transcripts — prevents label reuse after reload/continuation — cost: bounded local provenance entries.
- Ruling: preserve uncertain continuation until exact native lineage can be read; explicit reconciliation is read-only — avoids duplicate launches when initial metadata lags its receipt — cost: a later human menu visit may be needed.
- Final minor (deferred): alias capacity128 can make later evidence unavailable in the adapter without a dedicated overflow banner; original native artifacts/Fleet remain available, limit documented. No data deleted.

## New user requirement queued

Harness task2 complete; task3 now active, confirmed by questionnaire: persistent independent Sidebar and Inline/fallback switches, at most one visible copy; Sidebar off + fallback on uses inline, both off hides everywhere; screen size never overrides off. Use `/atelier display` → Sidebar Editor for visibility and fallback controls where alternate renderers exist; `/atelier panels` remains navigation (wording corrected during placement verification). Placement implementation not started yet; worker verification/save is complete. User accidentally denied one cache-test edit, then explicitly said continue; no bypass/retry occurred before renewed authorization.

## Tasks

- [x] 1. Exact native RPC / session-owned aliases / continuation / uncertain mutations (RED→GREEN; full 96/0, mapped tsc0).
- [x] 2. Correlated delivery/wait projections and minimal human-wait observation (RED→GREEN; full101/0, mapped tsc0).
- [x] 3. Native artifact aliases and structured handoff (RED→GREEN; full105/0, mapped tsc0).
- [x] 4. Human command / contributed panel / full verification complete; `bfda2c7d4` explicit17-file source save +scoped verify exit0. Final notes resaved separately.

## Limits

No actual child launched/resumed, no live inspector tested, no token-savings measurement. Implementation/path-level verification and explicit source save/verify are complete; live-child/host proof is explicitly not claimed. Permission prompt real-terminal appearance still needs human `/reload` check.
