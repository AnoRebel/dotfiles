# Pringled Integration Implementation Plan

> Execute natively in this session; no subagents. User approved design and implementation.

**Goal:** Integrate five installed packages without duplicate UI owners, unwanted model calls or Git-index mutation.
**Architecture:** One local `extensions/pringled/index.ts` entrypoint; separate helpers, polish adapter and feedback modules. Disable direct upstream extension activation in settings only after tests pass. Reuse installed polish renderers and feedback proxy; leave installed packages untouched.
**Tech stack:** TypeScript, Pi1.4.0 SDK/TUI, Node filesystem/process APIs, existing difit, Bun tests.
**Spec:** `docs/superpowers/specs/2026-10-28-pringled-integration-design.md`.

## Global constraints

Preserve Atelier/permission/workspace owners. No dependencies, npm edits, coding agents, real provider requests, browser launches, commits/pushes or chezmoi apply. Settings source remains encrypted. Work in existing live extension tree as in prior setup tasks, not a Git worktree.

## Review focus

- Queued callbacks after session/branch/shutdown cannot show widgets or send feedback (tasks1/3 tests).
- Manual commands and opt-in must not overwrite editor drafts or act during permission/custom UI ownership (task1 tests).
- Images, remote reads and write-over-existing must not be misrepresented by compact polish rendering (task2 tests).
- Git worktrees/unborn repos/index-copy failures must not mutate real index (task3 tests).
- Browser/proxy failures and child termination must close resources without stale publication (task3 tests).

## Task1: Manual/opt-in helpers

Files: `extensions/pringled/helpers.ts`, `tests/pringled-helpers.test.ts`.
Interface: default factory registers recap/heads-up/next/helpers commands; no editor factory/shortcut/tool ownership. Current-model requests use SDK streamSimple; cancellation and identity binding gate results. Widgets bounded through TUI wrapping/truncation. Defaults manual; per-helper session toggles reset at session_start. Use settled lifecycle for optional helpers and three-minute recap timer.
- [ ] Add tests for zero default requests, explicit commands, opt-in, empty draft acceptance, permission blocking, stale responses and narrow widths; run `sh tests/run.sh -t 'Pringled helpers'` and observe RED.
- [ ] Implement helper policy/presentation and run GREEN. Fake provider only.

## Task2: Compatible polish

Files: `extensions/pringled/polish.ts`, `tests/pringled-polish.test.ts`.
Interface: default factory imports upstream tools module through wrapped ExtensionAPI; never chrome. Renderer-only wrapper preserves native expanded rich results. Do not register upstream before_agent_start file guidelines. Do not use polish write-as-new rendering; original workspace result stays truthful. Read metadata/path output is preserved when special rendering is needed.
- [ ] Test original executor identity, no chrome/editor/activity/extra instructions, rich results and write fallback. Run `sh tests/run.sh -t 'Pringled polish'` for RED.
- [ ] Implement adapter and run GREEN using actual installed module.

## Task3: Safe feedback and activation/save

Files: `extensions/pringled/{feedback,index}.ts`, `tests/pringled-feedback.test.ts`, `tests/pringled-typecheck.json`, `settings.json`, `setup-review/pringled-integration-progress.md`, extension README.
Interface: `/feedback [base]` with session-qualified local repository choice, isolated index env for spawned difit, upstream loopback proxy. Cleanup only owns temp index and child/proxy, never reset real paths. Resolve difit through installed pi-feedback dependency context. Explicit lifecycle cancellation invalidates generation before stopping child. No global env mutation. Remote workspace tools detected via existing marker/notice; never reinterpret a remote cwd locally.
- [ ] Test actual temporary Git index isolation (including concurrent staging), repo validation, lifecycle discard and proxy loopback host protection; observe RED.
- [ ] Implement feedback module and integrated entrypoint; run GREEN.
- [ ] Filter all five package extension entries to `[]`, retaining installed packages; local entrypoint activates helper policy, polish tools and safe feedback exactly once.
- [ ] Add managed1.4.0 mapped typecheck based on existing mapping; run full `sh tests/run.sh`, compiler, registration audit and active changed-path LSP. All runtime tests/compiler/audit must pass; inferred LSP issues documented, not hidden.
- [ ] Self-review connected ownership/lifecycle/security paths. Save only verified explicit sources/tests/docs plus encrypted settings in chezmoi; scoped verify. Update progress and final handoff. Physical terminal/browser/provider behavior remains unchecked.
