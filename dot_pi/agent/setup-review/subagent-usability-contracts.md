# Subagent usability — installed contract map

Inspected 2026-10-20, read-only; installed pi-subagents 0.78.0 / Pi 1.3.0. No agents launched. Source paths below are under `npm/node_modules/pi-subagents/`. This is source evidence, not a live-child compatibility claim.

## Native owner boundaries

- `src/extension/rpc.{d.ts,js}`: process-local request `subagents:rpc:v1:request`, ready `subagents:rpc:v1:ready`, exact reply `subagents:rpc:v1:reply:<requestId>`; envelope version1/requestId/method/params. Methods ping/status/manage/spawn/steer/interrupt/stop/resume/cost. Ping reports current session id/file/cwd, capabilities and event names. There is no documented RPC idempotency cache: never retry a mutation after a lost response.
- `handleRequest`: untargeted status returns bounded `fleet` and `asyncSnapshot`. Fleet `key` explicitly is NOT a run id. Async snapshot root ids are canonical async run ids; step ids must not be interpreted as independent resume targets. Targeted native status often returns human text plus `details.runId`, not raw status/contracts. Do not parse human text or assume raw metadata is present.
- `steerParams`: nonempty message, exact target, optional steer/follow_up/auto; native bridge forces `steeringRecovery:false`. `resumeParams`: nonempty message and target; optional output path forces file-only mode. No model/tools/budget overrides are forwarded. Native executor owns eligibility, persisted contract, capability ceilings, required extensions and exclusive session lease.
- `src/runs/background/async-resume.js`: retained descriptor validates persisted identity/loadout. Adapter must never independently open the child session or reconstruct a child. Fail closed on unknown ownership, unresolved previous continuation, unavailable bridge, stale parent session or native rejection.
- Parent ownership must come from current branch native launch/tool-result evidence or explicitly session-qualified native lifecycle events. A successful status lookup or a Fleet row alone does not grant authority. New adapter will NOT expose spawn or revive-by-session-file.

## Delivery and waits

- `src/shared/types.d.ts` SteeringActionResult: requestId/sourceRunId/state/deliveryStatus/targets. Native target states: scheduled, pending, routed, queued, delivered, late, failed, recovered. Keep these states and correlation, not generic success. Delivered is not answered/complied. `src/runs/background/steering.d.ts` distinguishes accepted input from a later matched user message and unconsumed settlement; only preserve a finer state if its native evidence exists.
- `src/extension/steering-notices.*`: failure/partial/recovered notices have runId/requestId and optional currentSessionId; successful consumption is not a universal separate public event. Reconcile bounded native steering records on explicit refresh and authoritative lifecycle changes, without a polling timer.
- `src/intercom/supervisor-ui.d.ts`: `subagent_supervisor_request` details id/requestId/runId/agent/childIndex/expectsReply/reason, native `subagent_supervisor_reply` journal requestId/runId/agent/childIndex. A journal alone can be stale after expiry/withdrawal.
- `src/intercom/native-supervisor-channel.*`: native mailbox path resolver is exported; pending request/reply files have correlated identity and deadlines. Native owner checks and lifecycle decide whether a request is pending. There is NO pending-list/reply RPC. Do not instantiate a second channel or write its files. Use the existing native Fleet UI for reply controls; adapter may read bounded exact owned mailbox evidence and must show unknown if it cannot prove current pending state. Blocking reason need_decision/interview_request differs from progress_update. Expired, withdrawn or wrong-owner requests are not Waiting for owner.
- Human waits currently belong to `extensions/permissions/index.ts` withPrompt / human / humanQuestion; `local-permissions:prompt-state` is an ownership QUERY, not a child-correlated wait event. Add a small session-qualified start/end observation event at those exact owned interactions, including a unique opaque wait id; never expose request arguments/notes/route tokens. For child identity not established by the existing bridge, display a session-level human wait without falsely assigning it to a named worker. No permission semantics change.

## Results and evidence

- Native async-started events (`src/shared/types.d.ts`) include sessionId, id, asyncDir, sessionRoot, launchContractDigest and resolved/acknowledged extensions. These are typed launch references, not terminal display strings.
- `src/runs/shared/single-output.*`: native output binding, file-only validation and output claims already exist. Paths are selected from recorded run artifacts, never an `Output saved to:` line supplied by model prose. Native settlement preserves fatal output-write/claim failures. Adapter continuation uses a distinct file-only report path in an owned artifact directory; existing independent launches remain unchanged.
- Completion success/failure and artifact paths come from native result details. Do not suppress native failure evidence or replace existing completion wakes with a competing dispatcher. New concise completion is a HUMAN view / explicit handoff, not an extra automatic model message.
- Evidence aliases are presentation-only names over exact owned native artifacts. Require current parent session + branch evidence, realpath validation, regular files, fixed allowlisted artifact kinds and bounded reads. No arbitrary path input, no global transcript store, no transcript copies. Structured handoff fields: changed; learned/caveats; decided/rejected; open/unchecked; where. Unreported fields remain explicitly unreported, never guessed.

## Existing UI seam

`extensions/atelier/src/sidebar-panels.ts`: public registerSidebarPanel publisher, structured rows/keyValues, revision ordering and discovery replay. Contributions are display-only and new ids are hidden until enabled through `/atelier panels`. Do not modify completed sidebar internals just to add a panel. Use a namespaced Workers panel and `/workers` menu; existing `/subagents-fleet` remains the actual inspect/reply/stop surface. Do not claim host-specific child-pane takeover.

## Unsupported / deliberately not promised

No live child Pi TUI takeover verified; no public Fleet-key control; no public supervisor reply/list RPC; no universal successful-consumption push event; no automatic answered/compliance inference; no warm resident worker guarantee; no mutation RPC retry/idempotency guarantee; no actual token savings benchmark. Real launches/continuations and host inspector checks require separate human authorization, since this task explicitly forbids agent launches.
