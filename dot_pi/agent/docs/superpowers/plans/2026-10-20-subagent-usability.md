# Lightweight subagent usability implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Native/direct execution only; no reviewer agents.

**Goal:** Make existing owned native children reusable and understandable without replacing their runner or expanding model-facing tool schemas.

**Architecture:** A local `extensions/workers/` adapter contributes a display-only Atelier panel and one human `/workers` menu. Native RPC owns continuation/guidance; native Fleet owns inspector/reply/stop. Session-branch journal entries hold only aliases, exact ownership references and unresolved operation receipts; reports/transcripts remain in native artifacts.

**Tech Stack:** TypeScript, managed Pi 1.3.0 public extension API/event bus, installed pi-subagents 0.78.0 RPC, existing Atelier contribution API, Bun regression tests, existing mapped TypeScript check.

**Spec:** `docs/superpowers/specs/2026-10-19-subagent-usability-design.md`.
**Contract evidence:** `setup-review/subagent-usability-contracts.md`.

## Global constraints

- Native/direct implementation, no additional agents, npm-source edits, dependencies, commits, pushes or chezmoi apply.
- Work directly in `~/.pi/agent`, not a Git worktree. Do not redo completed UI.
- No new launcher, broker, scheduler, transcript store, model tool or automatic delegation policy.
- Exact session-owned canonical native run identities only; Fleet reconciliation keys are display-only.
- Native resume alone retains context/model/tools/budgets/extensions/permission routing and exclusive leases. Missing identity/ownership/route/contract fails closed.
- Never auto-retry a mutation after a lost RPC response; no native idempotency guarantee exists.
- Queued/accepted/consumed evidence stays distinct. Answered requires a correlated native reply; never infer compliance.
- No polling loop. Use explicit refresh and native lifecycle hooks; any file watcher is bounded to an already-owned native artifact and disposed on lifecycle change.
- Friendly names/evidence belong to current parent session and active branch. No arbitrary-file input or copied transcripts.
- Save only verified local source/tests/docs to chezmoi; no task/session/report/auth data or logs.

## File responsibilities

- Create `extensions/workers/rpc.ts`: small abortable version1 RPC client. Exact reply correlation, parent ping identity, teardown, timeout and uncertain mutation outcome; no retry loop or spawn method.
- Create `extensions/workers/state.ts`: current-branch ownership/alias projection, immutable binding, explicit continuation transitions and operation journal records. No file I/O or process management.
- Create `extensions/workers/evidence.ts`: bounded exact native status/mailbox/report reads, provenance aliases and structured handoff projection. Reuse existing bounded-file helper; never parse terminal display strings for identity/path.
- Create `extensions/workers/index.ts`: command/menu, lifecycle and panel wiring using those three modules; no new terminal renderer.
- Create `extensions/workers/workers.test.ts`: real state/projection/filesystem/event-bus tests; real installed native RPC bridge with an executor double only at the process-launch boundary (no child process/model calls).
- Modify `extensions/permissions/index.ts` only to emit an opaque session-qualified human-wait start/end observation at existing owned interactions. No approval behavior changes.
- Extend `extensions/permissions/permissions.test.ts` for wait observation teardown/privacy; `tests/ui-clarity-typecheck.json` for new adapter coverage; `tests/run.sh` for adapter suite inclusion.
- Create `extensions/workers/README.md`: menu/native Fleet usage, optional panel enablement, honest state vocabulary and limits.

## Review focus

1. Lost resume reply followed by repeat input must not launch a duplicate continuation; preserve uncertain outcome and require explicit reconciliation/native inspection.
2. Branch/session/reload changes during an awaited RPC/menu/file read must discard stale results and release subscriptions/leases.
3. A friendly name/report alias must never confer authority over another worker or accept a substituted symlink/file outside recorded provenance.
4. Expired/withdrawn supervisor requests, progress updates and idle timestamps must not appear as waiting for an owner; unknown stays unknown.
5. Failed/stopped/partial runs and unreported handoff fields must never become a successful completion or invented claims.

---

### Task 1: Session-owned names and exact native continuation

**Files:** `extensions/workers/{rpc,state}.ts`, `extensions/workers/workers.test.ts`.

**Interfaces:**
- `createWorkerRpc(events, identity, signal)` returns `call(method, params)` and `dispose()`. `method` permits ping/status/steer/resume only. Mutations are sent once; timeout after emission is a typed uncertain result, not a retry instruction. Ping sessionId/sessionFile must match captured owner before each mutation.
- `WorkerRegistry` consumes current owner identity and the active branch's typed native evidence/journal records. Produces bounded named worker records `{name, runId, agent, asyncDir?, sessionId, source}` and operation receipts; names match `[A-Za-z][A-Za-z0-9_-]{0,31}`.
- `bind(name, exactRunId)` requires exact already-proven branch ownership. `continue(name, message)` uses only native resume `{id,message,output,outputMode:'file-only'}` and may update the target only from its correlated canonical response plus verified native lineage. Uncertain outcome locks further mutations for that worker until explicit reconciliation. Never use raw child session files.

- [ ] Write tests: bind a recorded owned run; reject name collision/rebinding, foreign/unproven run, prefix/display-key identities, stale owner, empty message, unsupported bridge and missing continuation contract. Assert no outbound spawn/model/tools/budget overrides and no operation after teardown.
- [ ] Write lost-response test: real RPC bridge accepts one resume at executor boundary but reply is lost; a second continue is refused and executor sees one call. Late/foreign/replayed responses cannot rebind the worker. Reloaded unresolved receipt remains uncertain, not retried.
- [ ] Run targeted Bun tests and observe RED for missing behavior, then implement minimal client/registry and rerun GREEN.
- [ ] Verify native bridge strips forbidden resume overrides and steer disables recovery; native errors are preserved as errors. Do not run a real child to test this.

### Task 2: Honest delivery/wait projections

**Files:** `extensions/workers/evidence.ts`, worker tests, `extensions/permissions/{index.ts,permissions.test.ts}`.

**Interfaces:**
- `readWorkerEvidence(worker, signal)` reads only exact allowlisted native artifacts attached to the owned run and returns bounded state/delivery/pending-request/artifact facts with provenance. Validate owner/run/child index/request id and regular real paths. Status lookup text is not a structured contract.
- `projectWorkerRows(worker, evidence)` produces plain bounded semantic rows; delivery retains native request id/state. No reply means not answered; missing evidence means unknown.
- `local-permissions:human-wait:v1` observation contains only version, parent sessionId, opaque waitId, kind (permission/question), active. Child-specific association is OPTIONAL and permitted only with proven native child identity; current bridge does not provide it, so default is a session-level human wait.
- Waiting for owner requires a still-existing native blocking request with exact owner/worker/request identity, no matching reply, unexpired deadline and active run. Missing public pending-list RPC is handled by bounded native evidence reads, not by a second channel. Native Fleet remains reply owner.

- [ ] Write tests for queued versus native delivered/consumed evidence; mismatched request/run/child ids, duplicate/late events and unrelated activity never mark answered. Only correlated native reply evidence can do so.
- [ ] Write filesystem tests for active request, reply, progress update, expiry, deletion/withdrawal and wrong owner; assert waiting/unknown are honest.
- [ ] Write permission observation tests for balanced start/end on allow/deny/cancel/error/shutdown, overlap-safe wait ids and absence of arguments, notes or route secrets. Existing approval/feedback tests must remain unchanged and pass.
- [ ] Observe RED, implement the projections/observation seam, rerun GREEN. No polling timer.

### Task 3: Native evidence aliases and concise structured handoffs

**Files:** `extensions/workers/evidence.ts`, worker tests.

**Interfaces:**
- Session-local evidence labels such as `worker/report#1` alias native recorded output/transcript/metadata paths. Alias collisions reject; an alias never accepts an arbitrary user path. Preserve canonical run id/path/provenance behind every label.
- `formatWorkerHandoff(worker,evidence)` returns bounded human text with status; changed; learned/caveats; decided/rejected; open/unchecked; where. Absent fields say not reported. Full report reading is explicit and bounded; do not silently truncate without indicating it.
- Resume report output is a unique native file-only path under a proven owned artifact directory; native output claim/write failures remain failures. Existing independent launch output settings are untouched.

- [ ] Write tests for short success/failure/partial/stopped notices, unreported fields, canonical path provenance, alias collision, traversal/control-byte/symlink/directory rejection and over-limit report notice. Assert all handoff fields survive and original native result remains accessible.
- [ ] Exercise installed native file-only validation/settlement helpers against temporary fixtures, including failed persistence and conflicting output claims; do not claim a real model produced the fixture.
- [ ] Observe RED, implement minimal aliases/handoff, rerun GREEN. No new global store, transcript copies or model summarization call.

### Task 4: Human menu and Atelier contribution; verification/save

**Files:** `extensions/workers/{index.ts,README.md,workers.test.ts}`, `tests/{run.sh,ui-clarity-typecheck.json}`, handoff/progress docs.

**Interfaces:**
- `/workers` uses native select/input/custom-free UI APIs. Offers current named workers, Name existing owned worker, Continue, Send guidance, Evidence/handoff and Refresh. No Spawn action. Native Fleet is explicitly offered as the existing inspector/reply/stop surface; never inject a model prompt or overwrite a nonempty editor draft to invoke it.
- Publish `workers:owned` via existing `registerSidebarPanel`. Up to six compact worker summaries, overflow count and `/workers` hint; enable through existing `/atelier display` → Sidebar Editor rather than changing completed sidebar layout logic. `/atelier panels` remains panel navigation.
- Refresh on relevant session/tool/native lifecycle boundaries, explicit menu refresh and narrowly scoped owned-artifact watchers if needed. Coalesce refreshes; abort and dispose on session/branch/reload/shutdown. Unknown-session events cannot add authority. No automatic completion message/wake competing with native owner.

- [ ] Write host tests for discovery in either load order, one command/panel owner, bounded rows/width-safe contribution, no new model tool/shortcut, active human wait distinct from owner wait, and disposal/stale-result rejection. Assert native Fleet access never destroys an existing draft.
- [ ] Observe RED, implement minimal menu/publisher/lifecycle and include suite/typecheck coverage. Run targeted GREEN.
- [ ] Run `tests/run.sh` (expect zero failures); `node npm/node_modules/typescript/bin/tsc -p tests/ui-clarity-typecheck.json` (expect exit0); registration audit (expect no collisions, one existing TODO/question/lens owner); active LSP probes on changed paths. LSP unresolved-peer findings are reported, not hidden.
- [ ] Self-review each Review Focus item against connected code and native contracts. No reviewer agent authorized. Record limitations instead of declaring untested host/live-child behavior proven.
- [ ] Save verified explicit files and final handoff/progress to chezmoi; scoped verify exit0. No apply or private runtime/session/report data.

## Completion contract / human-only limits

All six capabilities need passing local path-level tests or an explicitly documented native path; a plan/config option is not completion. Real child launch/resume, delivery-consumption behavior in a real model, permission propagation under that live continuation and host inspector/pane opening remain untested until the human separately authorizes those actions. Do not launch agents under this task's restrictions, claim warm resident workers, or make token/context savings claims.
