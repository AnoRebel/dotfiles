# Interactive subagent options — 2026-10-19

## Recommendation

Keep the installed **pi-subagents 0.78.0 + pi-intercom 0.16.0** for now. The requested messaging, steering, follow-up and transcript-inspection primitives mostly already exist. The immediate opportunity is to make those controls discoverable in Atelier, not rebuild the execution engine.

**Pi Shepherd** is the strongest alternative for visible, persistent agents that the human can directly chat with in their own Pi panes. **Everyx pi-subagent** is the smallest-purpose alternative, but has meaningful messaging, resource-limit and compatibility tradeoffs. **Pi Famulus** is worth evaluating if the goal expands to replacing the shell/background-job stack with one reliable daemon. Do not stack competing runners merely to collect their features.

No alternative was installed or run. Feature claims below are documentation/source findings, not compatibility or performance certification. README schema-size and evaluation figures are author claims unless identified as a local observation. Main-branch code and npm releases can differ.

## What is installed now

Local evidence:
- `~/.pi/agent/npm/node_modules/pi-subagents/package.json`: **0.78.0**.
- `~/.pi/agent/npm/node_modules/pi-intercom/package.json`: **0.16.0**.
- `~/.pi/agent/settings.json`: both packages configured, plus **pi-background-tasks** and **context-mode**.
- `~/.pi/agent/extensions/subagent/config.json`: `toolActivation: auto`, `toolDescriptionMode: compact`, machine/session async limits **2**, parallel concurrency **2**, max tasks **8**, completion batching enabled, missions disabled.
- `extensions/subagent/` is a configuration directory, not a custom `index.ts` runner. The lazy activation feature belongs to the installed pi-subagents package itself.
- Current managed Pi is **1.3.0**.

The installed package already offers:
- Native child `contact_supervisor` and parent `subagent_supervisor` replies, scoped to the exact spawning session.
- Acknowledged live steering, separate follow-up delivery, retained-child continuation, and stop controls. A delivery acknowledgement is not proof that a model complied.
- `/subagents-fleet`: human transcript inspection; `s` composes guidance; Tab switches steer/follow-up/auto; **Enter/H** opens an available child inspector plugin; **D** stops with confirmation.
- In an opened child-specific inspector, ordinary text + Enter sends acknowledged guidance. This is an inspection/steering surface, not automatically a full raw child Pi TUI takeover.
- Native tmux, Herdr and macOS Ghostty inspector integrations, subject to host availability. Neither `herdr` nor `tmux` resolved on this agent process's PATH; this does not establish what is available in the user's GUI host. Inspector opening needs a host-specific check before promising it works here.
- Async completion, structured/file-only outputs, fresh/fork/pruned-fork context, named agents/models, worktrees, workflows, nested ownership, capability ceilings, watchdogs, evidence gates and optional scheduling/missions.
- pi-intercom adds same-machine peer-session send/ask/reply, discovery and handover. The native supervisor channel does not require it.
- pi-background-tasks already covers shell jobs, inspect-only delegation and Fusion. Its `bg_delegate` is not a replacement for a human-steerable mutation worker.

**Current context savings:** auto activation uses only the small enable loader on compatible fresh sessions; compact prose does not shrink the eventual full parameter schema. Provider-sensitive activation avoids trading a smaller declaration for a large prompt-cache miss. Existing sessions retain their recorded tool declarations. Disabling mission behavior alone does not prove that every related schema field disappears.

References: installed `docs/configuration.md`, `docs/observability.md`, `docs/tool-reference.md`, `docs/workflows.md`; [upstream](https://github.com/nicobailon/pi-subagents); installed pi-intercom skill.

## Comparison

| Option | Messaging / human interaction | Main selling points | Context and migration tradeoffs |
|---|---|---|---|
| Installed pi-subagents + intercom | Exact-owner question/reply, acknowledged steering, peer messaging; fleet inspection and host-dependent child inspector | Most complete fit without migration: roles, workflows, worktrees, retained continuation, gates, nested control | Large full schema after activation, but auto activation and compact configuration already enabled. Improve controls before adding a second runner. |
| pi-cciotti | Parent can steer in fleet; child-to-parent dialogue explicitly removed | Three compact tools, fresh/fork/role-summary contexts, artifacts, worktrees, plan-first `/perla` and automated `/perl` loops | Author states about 3,500 characters for descriptions+schemas. Not a fit for required two-way dialogue: child returns terminal `BLOCKED`, not a live question. |
| Pi Shepherd | Parent/peer broker messages, correlated requests/replies, follow-up/steer; direct human chat in visible Herdr Pi sessions | Persistent agent launch separate from assignment, explicit task lifecycle, granular prompt/context control, shared fieldnotes | More tools than the minimalist candidates; Herdr + Node 22 required. Strongest interactive alternative. Existing permission propagation must be integrated/tested. |
| Everyx pi-subagent | `agent_send` down/up; persistent idle workers; saved-session review | Three primitives, no role framework, parallel/nested RPC workers, native cards, minimal structured notices | Author claims about 2–3 KB system-side surface. Sibling/cross-level messages traverse the parent LLM's context; upward delivery best-effort. Session-file resume is not established as live-process attach. No default concurrency/depth caps. |
| brl-subagent | Live background steering; monitor/history; deferred peer message format | Chain/parallel/DAG execution, presets, templates, routing, priority, cost/SLA tracking, compliance views, recovery | `[TO:...]` peer messages are parsed after sender completion and injected before recipient launch, not live duplex chat. Broad schema. Background approval mode has important incompatibilities with a strict human gate. |
| pi-interactive-subagents | Real tmux child panes, human input, named child messaging, parked questions | Visible work, fresh lineage/fork modes, resume with original tool loadout, nested whitelists, activity widget | tmux-only. Package still declares old `@mariozechner/*` and `@sinclair/typebox` peers, not this host's namespace. Requires compatibility work/testing; no measured context advantage. |
| Pi Famulus | Parent↔child messaging, supervisor questions and human `/reply`; documented live RPC attach/takeover | One Rust process supervisor, auto-background shell, push completion, monitor dedup, warm children, global capacity, watchdog/soft deadlines | Replaces `bash`, registers `subagent` and task tools, overlaps current stack. No nested child spawning. Powerful process manager, not the smallest subagent-only replacement. |
| pi-delegator | No documented live send/steer or native child questions; progress/results only | One delegate tool, five useful profiles, explicit capabilities, native usage accounting, optional start/wait | Very small conceptual model but misses primary requirement. Background results are session-local and non-durable; navigation/shutdown cancels and clears them. |
| Pi Herdsman | Direct-owner agent questions/replies, supervisor/staff/peer messaging, visible Herdr agents | Durable branch-based project coordination, Lead/Manager/Chief hierarchy, verified ownership, semantic result references, context retirement | Strongest multi-project architecture, not minimum complexity for a few workers. Herdr topology/authority and extra integration dependencies must be understood before adopting. |

## Candidate-specific findings and useful ideas

### 1. pi-cciotti

[README](https://github.com/a-chris/pi-cciotti) · [configuration](https://github.com/a-chris/pi-cciotti/blob/main/docs/configuration.md)

Source package version: **0.69.0**, git-distributed fork; README warns that `npm:pi-subagents` installs upstream, not this fork.

Useful differentiators:
- Separate launch/workflow/control tools rather than a giant flat action surface.
- `fresh`, `fork`, and **role-directed summary** context selection.
- Summary defaults: 4,096-character brief from up to 100,000 characters of recent raw session history; one extra model call per agent. Thinking and tool-result bodies are excluded. Failure warns and falls back to fresh, so smaller context can also mean lost handoff information.
- `delegationLevel: never` suppresses the advertised catalog while preserving explicit delegation. Its example reports a 2,797→482-byte catalog reduction on 16 agents, not a universal token saving.
- Documentation/schema contract tests, plan-first `/perla`, worktree implementation and review loops.

**Decisive mismatch:** its configuration explicitly states that `intercomBridge`, `contact_supervisor`, `subagent_supervisor`, `instructionFile` and `resultDelivery` were removed. Child questions become terminal `BLOCKED: ...` results. Parent steering remains, but that is not two-way child dialogue.

Borrow the compact tool split, catalog-on-demand and role-shaped handoff ideas; do not replace the current runner just for the marketing footprint.

### 2. @luminascale/pi-shepherd

[package](https://pi.dev/packages/@luminascale/pi-shepherd) · [source](https://github.com/MikkelKappelPersson/pi-shepherd) · [tools](https://github.com/MikkelKappelPersson/pi-shepherd/blob/main/docs/guides/tool-reference.md)

Registry/source version: **0.4.0**. Pi/Herdr/Node 22+.

Useful differentiators:
- Spawn an idle persistent agent once; delegate several tasks to it later.
- Human `/shepherd spawn` launches an interactive specialist in a real Pi session.
- Choose a pane, tab or workspace; no mandatory workflow engine.
- Brokered peer messages avoid requiring the parent model to manually relay every sibling message.
- `expectsReply`, `replyTo`, thread/task identities, explicit `waiting` state and deadlines distinguish a child awaiting a decision from a stuck process.
- `shepherd_done` explicitly settles a tracked assignment; one bounded reminder turn catches forgotten completion. A turn ending is not enough to declare the whole task done.
- Shared fieldnotes and fine-grained prompt shaping.

**Cost to examine:** approximately ten parent-side semantic tool entries including deprecated compatibility paths, persistent processes, and task-completion reminders. No comparable measured token footprint found. It is a good fit if visible human-steerable Pi panes are the priority, not merely a lighter alternative to an already configured runner.

### 3. @everyx/pi-subagent

[package](https://pi.dev/packages/@everyx/pi-subagent) · [README/source](https://github.com/everyx/pi-extensions/tree/master/packages/pi-subagent)

Version **1.4.0**. Published peers specify Pi AI/coding-agent **^0.84.0**; local host is 1.3.0. Compatibility is unverified, not assumed from the shared namespace.

Useful differentiators:
- Exactly `agent_spawn`, `agent_send`, `agent_stop`; no built-in role or workflow framework.
- Same RPC transport for foreground, background and persistent idle workers.
- Persistent idle workers spend no model tokens while waiting, but retain process/memory resources and accrue context when resumed.
- Model/thinking override, tool restriction, session paths and native expandable cards.
- Minimal structured completion content; display decoration lives outside model-visible text.

Limits:
- Upward messages are best-effort without acknowledgement.
- README and source explicitly route sibling/cross-level messages through parent LLM context.
- Returned output can reach 2,000 lines/50 KB: bounded is not necessarily small.
- No default token, concurrency or nesting ceiling; guardrails would need adding/configuring.
- `pi --session <path>` is documented review/resume, not proof of coordinated attach to the same live RPC worker. Avoid two writers independently opening the same active session file.
- Host exit tears down children. One-shot result notifications can be lost to the parent if it exits, though transcripts remain on disk.

### 4. brl-subagent

[README](https://github.com/azmeenafandi/brl-subagent) · [messaging](https://github.com/azmeenafandi/brl-subagent/blob/main/src/messaging.ts) · [prompt contract](https://github.com/azmeenafandi/brl-subagent/blob/main/src/prompt.ts) · [runner](https://github.com/azmeenafandi/brl-subagent/blob/main/src/runner.ts)

Source version **2.5.2**.

Useful differentiators:
- Explicit chain, parallel and dependency-graph execution with per-node model/priority.
- Preset tool scopes and named slot-based task templates.
- Live background steering with delivery failure surfaced, stop and completion wake.
- Cost limits, SLA views, history/retry/recovery, compliance reports, dashboards and an extensive author-reported test suite.
- Optional summary-only result with full findings in a file; optional omission of inherited system prompt.

Important limits:
- The peer-message helper is not a live shared inbox. Source extracts `[TO:...]` from final output after sender completion and injects pending messages before a recipient starts.
- Background mode rejects `approvalMode: always`; `writes` auto-approves with a warning. This must not be mistaken for compatibility with our required interactive permission gate.
- Branch mode is not a worktree-per-writer replacement. It commits changes during teardown and switches/deletes its temporary branch. It refuses a dirty tree and is rejected for background fan-out. This is unsuitable for the live non-Git configuration task and needs deliberate adoption in code repos.

Borrow explicit DAG dependencies, reusable narrow templates and visible delivery errors if needed; avoid adopting the whole dashboard framework for simple conversations.

### 5. pi-interactive-subagents

[README](https://github.com/amosblomqvist/pi-interactive-subagents) · [manifest](https://github.com/amosblomqvist/pi-interactive-subagents/blob/main/package.json)

Source version **3.7.2**; tmux-only fork.

Useful differentiators:
- Real child Pi panes that humans can enter without routing every instruction through the main agent.
- Stable human names and a persisted name→session registry; message a running worker or resume a completed one by name.
- `ask_question` parks a worker; parent replies through child messaging.
- `lineage-only` fresh context versus inherited `fork` context.
- Tool/extension allowlists and a captured loadout replayed on resume, rather than silently resuming unrestricted.
- Explicit allowed-child names at each nesting level and a live activity widget.

Limits: tmux is required; messages are typed into panes with newlines flattened; delivery is picked up at a turn boundary. Human input does not keep an auto-exit worker alive after the turn finishes. Old Pi package/typebox namespaces are a migration risk. Tool whitelists are not an OS sandbox.

Borrow original-loadout resume and simple visible-pane UX, not its legacy transport without compatibility tests.

### 6. Pi Famulus

[README](https://github.com/Leechael/pi-famulus) · [tools](https://github.com/Leechael/pi-famulus/blob/main/docs/tools.md)

Source extension version **0.1.9**, Pi >=1.0.0 and Node >=22.19.0.

Useful differentiators:
- One Rust daemon owns shell/monitor process groups across sessions; auto-background after a foreground budget, no polling, completion wake.
- Child bash stays foreground-owned; child agents cannot spawn nested agents/monitors. Escaped `setsid` or detached shell work is explicitly outside the guarantee.
- Machine-wide capacity and separate test-work concurrency quotas.
- Watchdog pauses during active tools or supervisor waits; soft deadlines ask the parent to extend/steer/stop rather than immediately killing a mutation worker.
- Native `agent_message` send/reply/broadcast, child questions, human `/reply`, retained warm workers and documented live `/attach` / CLI attach or takeover.
- Monitor dedup/rate limits, top-style process dashboard and completion-delivery audit trails.
- Same-version reload survival and daemon re-exec are documented.

Limits: replaces `bash` and collides with `subagent`; overlaps pi-background-tasks and pi-subagents. No nesting. Lifecycle guarantees have explicit process escape/retention limits. Its real-model evaluation figures are reported by the project and predate later prompt changes, not a benchmark run here.

Best considered as an intentional **replacement of the process stack**, not another add-on alongside all existing owners.

### 7. pi-delegator

[README](https://github.com/itmostlyworks/pi-delegator)

Source package `@mostlyworks/pi-delegator` **0.6.6**, Pi ^1.1.0.

Useful differentiators:
- One delegate tool; five roles: scout, reviewer, oracle, tester and worker.
- Fresh subprocess context, model/cwd override, explicit profile tools/skills/extensions.
- Native cost accounting and compact running-profile footer.
- Optional background `start`/`wait`; explicit collection, maximum 32 uncollected runs.
- Codemode/MCP capability loading is opt-in.

Limits: no documented live messaging/steering/child questions. Background state is session-local, results are collected once, and session navigation/shutdown cancels runs and clears results. Useful for simple fire-and-return tasks, not the requested interactive workers.

### 8. Pi Herdsman

[README](https://github.com/boadij/pi-herdsman) · [coordination](https://github.com/boadij/pi-herdsman/blob/main/docs/concepts/coordination.md) · [delegation](https://github.com/boadij/pi-herdsman/blob/main/docs/concepts/delegation.md)

Source version **0.30.0**, Node >=22.19.0, Herdr and additional integration peer dependencies.

Useful differentiators:
- Lead→Agent ownership, optional Manager→Lead and Chief→Manager supervision, durable project assignments keyed by Git branch.
- Native visible agents, parallel/nested execution and human focus controls.
- Explicit owner questions/replies; supervisor/staff/peer messaging with direct-edge authority rather than global control.
- Context and token/cost visibility follows verified ownership; incomplete coverage is reported, not guessed.
- Durable semantic result handles such as `result:review#1`, kept stable across handoffs instead of exposing more UUIDs.
- Optional context retirement before threshold compaction: converge on a self-contained handoff, then use a fresh agent for follow-up. Emergency overflow compaction remains available.
- Cache-conscious stable prompt/tool declarations and progressive disclosure.

Limits: this is a multi-project coordination architecture, not merely a small messaging tool. Direct authority edges constrain arbitrary cross-tree intervention. Herdr topology, branch assignments, human takeover and cleanup need integration tests. Physical pane IDs do not establish permission authority.

Borrow semantic artifact handles, explicit ownership and context-pressure handoff. Adopt the full package only if durable multi-project management is actually desired.

## Arthur's article: what to use and what not to assume

Read the complete [Subagents, forks and collapsing context](https://arthur.place/subagents-forks-collapsing-context) article, including its caveats and cost model.

The article's implementation is **pi-episodes**. It addresses context lifecycle, not fleet messaging or human worker control.

1. **Fresh worker:** a narrow task with an explicit handoff. Prefer for independent lookups and reviewers; do not feed reviewers the implementer's conclusions.
2. **Fork:** inherit the parent's current context for closely related continuation. Useful when a tiny brief would omit crucial prior constraints; not the cheapest default for every worker.
3. **Fold:** after inline work ends, archive that episode and replace only its active-context view with a short note. This is different from starting a subagent and different from waiting for full-window compaction.
4. **Recall/ask:** deterministic archive retrieval first; a model call over archived context only when that is useful. Archive answers describe historical files, not necessarily current code.

A safe note preserves **changed, learned/caveats, decided/rejected, open/unchecked, and archive location**, plus user corrections. The transaction example shows why a tiny note that drops a correctness condition can be worse than a large context. Tool-call/result pairing and original transcripts must remain intact.

Its 43K→160-token diagram and ~$2.14 fork versus ~$1.75 fresh-child input comparison are **hypothetical examples**, not measured savings or demonstrated task-quality improvements. The author explicitly says outcomes need testing. A cached 100K prefix still occupies the context window and is reread each turn. Changing early tools/prompt/history can invalidate caching; cache reuse is never guaranteed.

This session already has `recall` and context-mode retrieval tools. Do not add a second archive/search system without identifying a missing capability. If fold is evaluated, treat it as a separate opt-in context feature with original user messages preserved, not a prerequisite for replacing the subagent runner.

## Useful gaps to address first

| Capability | Current position | Smallest useful next step |
|---|---|---|
| Human guide/reply controls | Native fleet/steer/supervisor exists, but not obvious in the custom sidebar | Add a clear selected-child Inspect / Send guidance / Reply / Stop path that calls existing owners. |
| Full live child UI | Host-dependent inspector exists; not verified in this shell | Test an inspector backend first. If a real native child Pi pane is required, pilot Shepherd or Famulus in isolation. |
| Low-noise parent context | Compact + model-aware activation already configured; file-only output exists | Keep logs/transcripts in artifacts, return a short completion with a pointer; no repeated status dumps. |
| Small, reliable handoffs | Fresh/fork and pruned fork exist; role-summary differs by runner | Default fresh; pass only relevant constraints. Keep fork and summary opt-in; do not lose user corrections. |
| Safe follow-ups | Current resume retains stored contracts | Preserve exact child identity, tool/extension ceiling, permission route and cwd across every resume/takeover. |
| Readable evidence handles | Current artifacts exist; Herdsman shows a cleaner semantic UX | Consider human-readable aliases over existing artifact IDs, without a new store. |
| Process/reload reliability | Existing runners have different lifecycle owners | Test reload, cancellation, pending questions and completion exactly once before switching owners. |
| Context-pressure management | Normal compaction plus existing recall; folding/retirement are separate ideas | Pilot structured handoff/fold only after a measured real workload establishes a benefit. |

## If a custom extension is eventually warranted

Do not build a new scheduler, broker, process supervisor, transcript store and permission system at once. First build a small Atelier-facing adapter to the current runner. Keep launch, inspect, message, reply, stop and resume semantics explicit. Use live session/run IDs for authority and friendly names only for display.

A new runner should be considered only after a small test proves the existing runner cannot meet an essential requirement. Minimum acceptance criteria would include: same live child can receive human guidance and reply; parent/peer delivery cannot leak across sessions; a message is distinguished as queued/accepted/consumed; cancellation and reload do not lose ownership; stored context and permission ceilings survive resume; duplicate completion wakes are prevented; no two writers own one session file; tool schema/results remain bounded; logs/artifacts are retrieved on demand; private data never leaves the machine through session-sharing defaults.

The current local permission extension imports pi-subagents' `registerRequiredChildExtensions` at a fixed installed path. A different runner is **not automatically covered** by that integration. Keep the current gate intact until equivalent child propagation is implemented and tested. No candidate's marketing use of “sandbox” should be treated as OS-level isolation.

## Research artifacts and limitations

Fetched README, manifest, selected source and architecture files are under `setup-review/package-comparison/subagent-research-2026-10-19/`. The article and package pages were also fetched into the context-mode/web caches.

No installs, package source edits, configuration changes for subagents, child launches, commits or pushes were performed for this research. No real workload/token benchmark, terminal attach test, exhaustive source audit or permission migration test was run. Latest main-branch features can differ from published package versions. Do not install several overlapping `subagent`/`bash` owners at once.
