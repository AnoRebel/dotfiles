# Adopt six lightweight subagent features

## Approval and constraints

User: “If possible, adopt the 6 features you mentioned.” This accepts the six capabilities in the 2026-10-19 comparison, not installation of a competing runner. Keep pi-subagents 0.78.0, pi-intercom and the current human permission gate. Native/direct implementation, no additional agents, npm-source edits, dependencies, commits, pushes or chezmoi apply.

Use a thin integration with existing owners, not another launcher/broker/process manager. Prefer a human command/menu and Atelier panel to extra model-facing schemas. Existing `/subagents-fleet` and native controls remain available.

## Exact behavior

| Feature | Adoption boundary |
|---|---|
| Reusable named workers | Give an owned native run/session a friendly session-scoped name. Continue through the native resume path, preserving the child's saved context and contract. Do not promise a permanently resident process or independently reopen a live session file. Reused names must not silently point to another worker. |
| Honest delivery state | Preserve native queued/accepted/consumed evidence and request correlation. Show answered only for an actual correlated reply; never infer it from agent activity. Unsupported/unknown states stay visibly unknown. A receipt is not proof of model compliance. |
| Visible waiting-for-answer state | Surface native outstanding supervisor requests and actual human questionnaire/permission waits. Distinguish Waiting for owner from Waiting for human. An idle process or stale timestamp alone is not evidence of either. |
| Concise artifact-backed results | Prefer native output binding and file-only results for large reports. A short completion preserves success/failure, changes, caveats, unchecked/open items and evidence location. Full logs/transcripts remain accessible on demand; never turn a failed run into a success summary. |
| Permissions/loadout preserved | All launch/steer/resume actions go through native owned-run APIs and the current required-child-extension integration. Revalidate exact identity on each operation. Do not override resumed tools/model/budgets or reconstruct a child unrestricted. Missing ownership/route/contract fails closed. |
| Readable evidence and handoffs | Friendly evidence labels alias canonical native artifacts within the owning session/branch. Keep original IDs/paths/provenance behind them, avoid collisions and arbitrary file access, and retain the structured changed/learned/decided-rejected/open/where handoff fields. No new global transcript store or automatic context rewriting. |

## Integration evidence

The installed public in-process RPC supports ping/status/spawn/steer/stop/resume/cost. Resume validates current-session ownership, persisted recovery metadata, stopped/live state, capability ceilings and an exclusive session lease. RPC steer deliberately disables pause-and-revive recovery so it cannot silently target a replacement child.

The public fleet DTO's keys are display-only and cannot be treated as run IDs. The separate async snapshot contains native async run IDs. Public completion notices put previews in model-visible content and identity/artifact metadata in details. Use exact typed identity, not parsed display text.

Native fleet already provides guidance/reply/control surfaces; inspector plugins are host-dependent. A new integration must not claim full child Pi TUI takeover. Native supervisor questions are for the direct owner, which can be an agent rather than the human.

## Implementation sequence and tests

1. Map the exact installed RPC/status/notification/supervisor contracts and existing Atelier contribution/action seams. Record unsupported capabilities before coding.
2. Add red regressions for owned named continuation, name collision, immutable launch/permission contract, stale-session rejection and no duplicate launch after a lost response.
3. Add the smallest command/menu adapter using native calls. Do not add a model tool unless an essential operation cannot otherwise be reached.
4. Add honest delivery/wait-state projections and a bounded sidebar view; test message correlation, queued versus consumed, reply completion and session/reload teardown. No polling loop.
5. Bind native artifact outputs and session-local evidence aliases; test short success/error notices, readable full reports, alias/provenance collision handling and unsafe path rejection.
6. Run full local suite and managed-Pi typecheck, source/shortcut/ownership audit and LSP probes. A real human host check is needed for inspector/pane behavior. Save verified local files/settings to chezmoi without applying.

Adoption is complete only when each capability is either exercised through its existing native path or implemented and tested. Do not report a design or a configured option as a tested live feature. No context/token savings claim without an actual measurement.

## Explicit non-goals

No replacement runner, machine-wide daemon, automatic delegation policy, unlimited nesting, new project hierarchy, automatic fold/compaction, archive duplication, external session sharing, weakened approval rules, or global worker/evidence authority.
