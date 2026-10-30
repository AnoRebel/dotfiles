# Native Settings Hub Implementation Plan

> **For agentic workers:** Use `executing-plans`, directly in this session. No subagents. User explicitly approved this plan: “Approve and implement directly.” Proceed through its native tests-first gates.

**Goal:** Build the approved responsive, clickable settings hub without replacing existing settings owners.
**Architecture:** New isolated `extensions/settings-hub/` component/controller with fixed typed tabs. Two narrow, session-qualified process-local owner bridges expose Atelier appearance preview and Pringled helper settings; native General defaults use public SettingsManager. Existing command owners are reached only through explicit empty-draft command preparation.
**Tech stack:** Pi1.4.0 SDK/TUI (`Input`, `ScrollView`, normalized mouse, theme/cell-width helpers), TypeScript and Bun. No new framework/dependency.
**Spec:** `docs/superpowers/specs/2026-10-28-settings-hub-design.md` (approved).
**Impact:** `specs/IMPACT_LATEST.md` (High: new ephemeral preview touches shared rendering/config reads).

## Global constraints

- Work in the existing live `~/.pi/agent` tree, as with prior setup work; no Git worktree/commits/pushes.
- No npm/core edits, new dependencies, model/provider calls, coding agents, chezmoi apply/init/regenerate, automatic command submission or new global shortcuts.
- Keep `/settings`, `/atelier display`, permission policy, editor/activity/sidebar, canonical TODO/Lens and workspace tool owners intact.
- Active Pi theme; adaptive split A / compact B; mouse/keyboard parity where the host supplies mouse input.
- Pi1.4.0 normalized mouse routing is fullscreen-only. Its default is fullscreen; regular mode retains keyboard operation and terminal-owned scrollback. Do not force regular-mode mouse capture or silently change TUI mode.
- Theme selection remains a native `/settings` handoff. `ui.setTheme(name)` persists, so it is not an unsaved preview API.
- User defaults and Session opt-ins stay distinct. No writes before explicit Save/Apply. No secrets/global configuration dumps in the UI, tests or logs.
- Human terminal checks remain unproven by automated tests/browser mockups.

## Files and boundaries

New production files:
- `extensions/settings-hub/contracts.ts`: fixed tab/row/value types and two trusted owner request/response contracts, no registry framework.
- `extensions/settings-hub/state.ts`: typed drafts, per-tab dirty state, focus/search/scroll and save/undo/default transitions; no I/O/TUI/provider calls.
- `extensions/settings-hub/layout.ts`: cell-based layout, pane geometry, clipping and rendered hit rectangles.
- `extensions/settings-hub/view.ts`: rendering and keyboard/normalized mouse behavior using existing TUI primitives.
- `extensions/settings-hub/providers.ts`: native General backend, owner discovery, fixed supported rows and allowlisted handoff commands.
- `extensions/settings-hub/index.ts`: `/settings-hub`, overlay lifetime/UI lease, preview/save/apply orchestration and safe post-close handoff.
- `extensions/settings-hub/README.md`: use, scopes, fullscreen mouse/regular keyboard limit, rollback and verification limits.

Existing production edits are confined to `extensions/atelier/src/{state,menu}.ts`, `extensions/atelier/extensions/index.ts` and `extensions/pringled/helpers.ts`, plus one small Atelier owner-adapter module. Existing settings workspace stays available and behavior-compatible.

Tests: `tests/settings-hub-{state,layout,input,owners,lifecycle}.test.ts`; extend existing placement/helper tests only where shared behavior changes. Use the real managed loader/theme/owner factories and temporary configs. Reuse existing fixture patterns; do not add production methods/options solely for testing.

## Shared interfaces (decide once)

`contracts.ts` defines:
- `HubTab = 'general' | 'appearance' | 'models' | 'tools' | 'helpers'`; `EditableTab = 'general' | 'appearance' | 'helpers'`.
- General draft fields `quietStartup` (the SDK setter's exact `false | true | 'header'` type) and `collapseChangelog: boolean`. Three startup choices: Full / Header only / Quiet; never coerce `header` to a boolean.
- Appearance values are the existing DisplayPatch keys: preset, density, segmentLayout, sidebarPanelLayout and the two inline-fallback flags. No arbitrary config object or new persistent width field.
- Helper IDs `recap | heads-up | next`; `HelperFlags = Record<HelperId, boolean>`.
- `HubSnapshot` contains only supported values, defaults, availability and honest scope/provenance metadata. `HubEdit` is a discriminated per-tab partial patch.
- `HubState = createHubState(initial: HubSnapshot, defaults: HubDefaults)` exposes `change(edit)`, `undo(tab)`, `restoreDefaults(tab)`, `markApplied(tab, snapshot)`, `isDirty(tab)` and read-only current/saved values. It does not perform side effects.
- `AtelierSettingsOwner`: `isCurrent()`, `read()` and `beginPreview()`. `read()` returns effective appearance, scoped stored User values/provenance, current panel metadata and read-only sidebar status. The preview handle has `isCurrent()`, `update(patch)`, `save(): Promise<AppearanceSnapshot>` and idempotent `discard()`.
- `HelperSettingsOwner`: `isCurrent()`, `read(): HelperFlags`, `apply(flags: HelperFlags): void`. Applying flags must call the same setter logic as `/helpers`, not schedule requests.
- Query events: `local-settings-hub:atelier:v1` and `local-settings-hub:helpers:v1`, carrying `{version:1, sessionId, result?}`. Respond only to valid current-session queries with unset result; callbacks validate their owned values and current lifetime. Contracts are process-local, not model tools or cross-process grants.

## Review focus / regression risks

1. Diagnostics/contributed-panel registration while appearance is previewed must not materialize the preview into canonical config or lose a newly registered panel.
2. User-default Save may remain overridden by Project/Session settings. Preserve precedence and report that honestly, rather than rewriting those scopes.
3. Async save/owner retirement and overlay teardown must not affect a replacement session or leave a preview/UI lease behind.
4. Mouse geometry must use the last actual render; resizing, modified selection and press/release/click must not toggle the wrong row or toggle twice.
5. Core SettingsManager can record persistence errors without rejecting flush; inspect `drainErrors()` and do not report false success or overwrite a malformed file.

---

## Task1: Typed state and native General backend

**Files:** new `contracts.ts`, `state.ts`, initial native portion of `providers.ts`, `tests/settings-hub-state.test.ts`.
**Consumes:** SDK SettingsManager and approved scopes.
**Produces:** the interfaces above, pure state transitions and a General backend with `read()/save(draft)/defaults()`; construction alone never writes.

- [x] Write tests: drafts in Appearance survive a tab switch; Undo affects only that tab; pending markers cover other tabs; marking General saved does not clear Helpers; helper defaults are all false; read-only/handoff rows cannot become editable.
- [x] Native temporary-file tests: preserve unknown config keys, all3 quietStartup values round-trip, changes wait for Save, startup effects are labeled, malformed input remains byte-identical, flush-recorded errors keep retry state. Use public `SettingsManager.create/inMemory`, `getGlobalSettings/getProjectSettings`, `flush` and `drainErrors`; never print full settings.
- [x] RED: `sh tests/run.sh -t 'settings hub state'` → missing state/backend assertions fail. Implement only the typed state and General I/O boundary; rerun GREEN.
- [x] No global atomic-transaction promise: this backend owns one tab/one settings owner. On failure reread only supported persisted fields, report any partial write accurately, retain unsaved fields.

## Task2: Canonical/effective Atelier separation and appearance owner

**Files:** `atelier/src/state.ts`, `atelier/src/menu.ts`, `atelier/extensions/index.ts`, new `atelier/src/settings-hub-owner.ts`, `tests/settings-hub-owners.test.ts`, affected existing placement fixtures.
**Consumes:** appearance contract, existing config validator/writer/lifecycle guard.
**Produces:** session-qualified owner capability and an ephemeral preview lease; no config disk writes from preview.

- [x] Tests first: preview changes actual footer/sidebar/TODO/diagnostic placement without changing User/Project/Session layers or invoking persistence; discard restores only preview; all-off collapses the rail and restores width on undo.
- [x] Add explicit canonical `getBaseConfig()` alongside effective `getConfig()`. Keep a single ephemeral preview patch/lease and derived effective config; recompute only on base/preview changes, not on every render. Effective display getters stay consistent, while canonical provenance remains truthful and the hub marks Preview separately. Preserve existing default behavior when no lease exists.
- [x] Read-before-edit all mutation callers: tool-name toggle and dynamic diagnostics insertion in `atelier/extensions/index.ts`, and existing preference mutation/rollback in `atelier/src/menu.ts`, must derive base writes from `getBaseConfig()`, not spread preview-bearing `getConfig()`. Update their typed picks/fixtures coherently.
- [x] Tests mutate base while previewed and register an actual diagnostics/contributed panel. New base entries must survive preview/discard/save; merge only edited keys/IDs, not an obsolete whole snapshot. Unrelated base updates survive rollback. Existing workspace remains independent and functional.
- [x] `beginPreview` is exclusive and current-owner-bound. Validate appearance patches with existing normalization, preserving unavailable namespaced panel IDs, ordering and all-off semantics. Source metadata stays canonical; mark preview explicitly rather than invent User/Session provenance.
- [x] `save()` freezes the current patch, awaits existing `lifecycleGuardedSavePatch`, then applies only a successfully saved User patch, removes its preview and returns fresh scope-aware snapshot. Failed save retains preview/draft for retry. A save accepted before shutdown may finish its already-started disk write, but cannot apply into a replacement runtime. Discard/dispose is idempotent and invalidates stale handles.
- [x] Test Project/Session precedence, failed-save/retry, lifecycle retirement and current-owner-only event response. RED→GREEN: `sh tests/run.sh -t 'settings hub appearance'`, then existing placement/diagnostics/startup tests. No footer/editor replacement or panel renderer rewrite.

## Task3: Helper bridge and fixed owner-backed rows

**Files:** `pringled/helpers.ts`, remaining `settings-hub/providers.ts`, `tests/settings-hub-owners.test.ts`, existing `tests/pringled-helpers.test.ts`.
**Consumes:** fixed contracts and real current helper owner.
**Produces:** helper capability, complete row lists for the five tabs, owner availability and allowlisted handoffs.

- [x] Refactor the existing helper-enable/disable operation into one internal setter shared by `/helpers` and the bridge. Keep timers/abort/reset behavior unchanged. Owner publication lifetime is separate from request cancellation generation (the hub's UI lease cancels requests but must not invalidate its settings handle).
- [x] Tests: query/apply flags makes zero model requests; a bridge change is reflected by `/helpers` status and vice versa; off cancels pending optional work; defaults/manual reset after session replacement; malformed/foreign/stale queries cannot mutate settings.
- [x] Build only fixed supported rows. Models/auth/theme/native extras are information or `Prepare /command` rows, not fake editable controls. Theme uses the active Pi theme without changing it. Sidebar width/status is read-only with the existing resize/control handoff; no new width persistence.
- [x] Panel/segment rows reuse owner metadata; retain original order and unavailable contributions honestly. Enable reorder only for the same supported layouts, with mouse Move up/down actions and Shift+arrows rather than drag hijacking.
- [x] Resolve extension handoffs from actual registered commands. Native allowlist is `/settings`, `/model`, `/login`, `/logout`; extension targets include exact supported `/atelier display`, `/atelier panels`, `/permissions`, `/helpers`, `/recap`, `/heads-up`, `/next`, `/diff`, `/feedback`, `/remote` and Lens control commands only when present. No free-form command execution input.
- [x] RED→GREEN: `sh tests/run.sh -t 'settings hub owners'`; rerun all Pringled helper regressions. Missing/disabled owners show explicit availability guidance and never create fallback stores.

## Task4: Responsive native view and input

**Files:** `layout.ts`, `view.ts`, `tests/settings-hub-{layout,input}.test.ts`.
**Consumes:** HubState, rows, live theme/viewport getters and injected controller callbacks; no direct persistence/provider calls.
**Produces:** `computeHubLayout(width, height)` geometry and `createSettingsHubView(options): Component & Focusable`, including normalized `handleMouse`.

- [x] Start with General tab. Split only when **available component viewport** is at least120 columns and24 rows; compact otherwise. Keep focus/tab/search/drafts through wide→compact→wide. Selected-row help moves below; very short screens use a summary/details action. Scroll instead of clipping away controls.
- [x] Test literal layout boundary cases:119×30 compact;120×23 compact;120×24 split. Render tests include width0/1/8/40/80/120/180, short heights, long Unicode labels, unavailable panels and empty search results; every row fits visible cell width and frame height. No fresh data is fetched from render.
- [x] Compose existing `Input`, `ScrollView`, theme and width helpers; propagate focus/cursor markers to search input. Do not hand-roll an editor or enable another terminal renderer. Build hit rectangles while rendering actual clipped rows; stale geometry after resize cannot activate old positions.
- [x] Keyboard: Tab/Shift+Tab categories outside text editing; arrows/PageUp/PageDown/Home/End rows; Enter/Space controls; `/` search; Shift+arrows reorder supported rows; visible Save/Apply/Undo/Default/actions reachable without a mouse. Nested text/selectors retain normal key semantics.
- [x] Mouse: click tabs, rows/values and footer actions; hover highlight without taking keyboard focus; wheel scroll appropriate pane. Toggle on one unmodified normalized left click only, not press/release/drag. Modified input and terminal selection pass through. Use real fullscreen host dispatch fixtures, not only direct synthetic component calls; regular mode keyboard tests must also pass.
- [x] Footer shows per-tab pending state plus markers for dirty tabs. User tabs say Save user defaults; Helpers says Apply to session + cost/reset note. Inputs/actions in the saving tab are disabled until its operation finishes; do not clear drafts in other tabs. RED→GREEN: `sh tests/run.sh -t 'settings hub (layout|input)'`.

## Task5: Command, overlay lifetime and safe handoff

**Files:** new `settings-hub/index.ts`, `tests/settings-hub-lifecycle.test.ts`; use existing owner/permission lifetime patterns.
**Consumes:** providers, state/view, preview/helper capabilities, exact allowlisted commands.
**Produces:** one `/settings-hub` registration, no global shortcut/tool/editor/footer/activity replacement.

- [x] Test initial open refuses active approval/question, acquires one existing `local-permissions:ui-lease` only during the overlay, and rejects reentrant opens. Do not open over another owned modal UI. All unavailable owner actions stay safe.
- [x] Use abort-owned `ctx.ui.custom` and existing completion semantics, responsive overlay options and current theme. Close through `done`, not hiding a custom overlay handle. Idempotently discard unsaved previews/release subscriptions/leases on normal exit, input abort, tree/session change, reload/shutdown or owner retirement.
- [x] Appearance change invokes preview, General change remains draft, Helpers requires explicit Apply and never calls a model while the hub is open. Save only the current editable tab and refresh its supported values/provenance. Test failure and late callbacks after replacement.
- [x] Closing/handoff with dirty tabs offers Keep editing or Discard pending changes. Discard only unsaved previews/drafts, never successful saves/applied session choices. An in-flight save cannot be mistaken for a successful close.
- [x] Handoff resolves drafts and closes the overlay first; after lease release recheck current session, allowed command availability, idleness/pending messages and `getEditorText()`. Only an empty draft gets exact `setEditorText(command)`. Existing draft stays unchanged and gets a command hint. Never call sendUserMessage/sendMessage to dispatch; never auto-submit or invoke private core handlers.
- [x] Tests assert zero agent/model/process execution, one command owner, native `/settings` untouched, no draft overwrite, exact command preparation, missing-command guidance and no stale insertion. RED→GREEN: `sh tests/run.sh -t 'settings hub lifecycle'`, then permission/focus regressions.

## Task6: Full verification, documentation and explicit save

**Files:** `extensions/settings-hub/README.md`, `tests/settings-hub-typecheck.json`, `setup-review/settings-hub-progress.md`, `setup-review/settings-hub-load-audit.ts`, `setup-review/settings-hub-verified.sha256`, `setup-review/handoff-ui-clarity.md`; retain confirmed design context in `.impeccable.md`. Include the approved spec/plan and impact report in the explicit documentation save.

- [x] Add mapped Pi1.4.0 compiler coverage for new source/tests and all touched owner code. Do not retarget managed versions or add dependencies silently.
- [x] Full gates: `sh tests/run.sh`; both existing mapped compiler projects plus the new hub project; existing UI/Pringled audits plus a hub registration audit. Expected: all pass, one settings-hub command, no new shortcuts/tools, original TODO/question/Lens/workspace owners unchanged.
- [x] Active LSP error probes for all changed TS paths; report unsupported/inferred findings rather than claiming clean from an empty cache. Confirm there are no unexpected effective npm/core/settings changes.
- [x] Separate self-review against the five Review Focus items; no reviewer agent authorized. Fix important findings with regressions and full green gates; record minor deferred limits. User performs actual terminal mouse/resize/selection/permission-focus checks after human-issued reload.
- [x] Save only explicit verified source/tests/docs/config. Any settings save uses a separate `chezmoi add --encrypt` command, not plain add; verify encrypted source and absence of plaintext settings. No logs/session/auth/reviews/companion token files saved. Scoped verify must pass. No apply/init/regenerate, commit or push.
- [x] Update completion/handoff, state physical-terminal limits, and leave native menus available for rollback. No automatic reload. Stop the temporary browser companion when visual design work is finished; retain only chosen nonprivate reference/design artifacts if useful.

## Execution checkpoint

Native implementation and automated verification are complete; exact evidence and source-save status are in `setup-review/settings-hub-progress.md`. Human-issued reload and physical-terminal checks remain. No agents, extra review dispatch, commits or pushes were performed.
