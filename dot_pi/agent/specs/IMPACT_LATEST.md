# Settings hub impact — 2026-10-28

## Target

Approved `docs/superpowers/specs/2026-10-28-settings-hub-design.md`. New isolated `extensions/settings-hub/` UI plus narrow Atelier appearance-preview and Pringled helper-settings owner bridges. No implementation performed during this analysis.

## Existing dependents

Scoped source/text search, module outlines and body reads were used. LSP references reported only the declaration for a known cross-file method, so that result is incomplete; the scoped source search is the explicit cross-file evidence. Word-index building is refused at cwd /home/ano; no home-wide index was forced.

- `extensions/atelier/src/state.ts`: canonical config/display layers, session overrides, persisted user patches, render invalidation. `getConfig` feeds footer/sidebar/TODO/diagnostics placement. New preview must never mutate saved/project/session layers.
- `extensions/atelier/extensions/index.ts`: constructs runtime, existing menus and session lifecycle. Runtime config mutations at tool-name toggle and dynamic diagnostics panel insertion must read canonical config, not copy a preview into the base.
- `extensions/atelier/src/menu.ts`: `createMenuActions` and old `/atelier display` own existing mutation/save paths. Existing preference mutation must also read canonical config when a preview exists. Keep old menu behavior and signatures coherent.
- `extensions/atelier/src/settings-workspace.ts`: existing save/undo/default/session-preview consumer; leave its UI/behavior intact, test compatibility with new preview lease.
- `extensions/atelier/src/config.ts`: validation and atomic user-file merge. Reuse existing writer, do not fork persistence or rewrite unrelated keys.
- `extensions/atelier/src/sidebar.ts` / `split-pane.ts`: render effective preview config, preserve all-off collapse and width preference. Width is currently session/controller state, not an existing persisted config key; initial hub may show width and offer existing resize handoff rather than add persistence.
- `extensions/pringled/helpers.ts`: manual commands, session opt-in Set, cancellation and provider-request guards. Bridge must delegate the same setter/reset rules; reading/applying settings must not make a model call.

Scoped identifier hits (include definitions and tests, not exact call counts): `AtelierRuntime`4 files; `applySavedUserDisplayPatch`4; `replaceSessionDisplayOverride`4; `saveUserConfigPatch`4; `createSettingsWorkspace`3. No generic plugin framework is needed.

## Coverage and gaps

Existing regression suite baseline:134 tests/5489 assertions, both mapped Pi1.4.0 compilers/audits passed (`bb952563c`). Existing coverage includes `tests/sidebar-placement{,-owner}.test.ts`, `tests/atelier-startup.test.ts`, `tests/sidebar-{panels,host-input}.test.ts`, `tests/diagnostics-widget.test.ts`, `tests/pringled-helpers.test.ts` and local permission prompt/overlay tests.

New tests needed:
- Pure native-cell layout and hit-map tests for wide/compact/short rendering, mouse/keyboard, text input, scrolling and resize state retention.
- Typed draft/save state: no early writes, per-tab scopes, failure/retry, undo/default, dirty markers, explicit session Apply and close/handoff confirmation.
- Atelier preview lease, canonical/effective separation, asynchronous diagnostics arrival, base changes during preview, owner retirement, save-after-persist only and unrelated state preservation.
- Helper settings bridge shares command policy, stays manual by default, no calls on query/apply; stale session requests cannot mutate flags.
- Owner discovery absence/load order, safe empty-editor-only command handoff, no model submission, existing permission lease/lifecycle abort.
- Real host normalized mouse path in fullscreen, keyboard fallback in regular mode. Pi docs explicitly leave regular-mode mouse to terminal scrollback; do not enable global mouse capture to fake parity.
- Native SettingsManager quietStartup is `false | true | "header"`, not a boolean; retain all3 choices. `flush()` plus `drainErrors()` must surface persistence failures. Unsupported core controls remain honest handoffs.

## Affected stories / history

No release-plan.yaml/epic story registry exists. This live ~/.pi/agent setup is not a Git worktree; use explicit source snapshots and ledgers, not fabricated commits/history. Existing completion records remain historical, not proof of the future hub.

## Risk: High

A new overlay is isolated, but appearance preview touches a shared runtime read by several views and placement owners. The main risks are accidental persistence/materialization of preview state, stale lifecycle callbacks and mouse/focus ownership. Existing tests are strong but do not yet cover those new paths.

## Recommended action

Proceed to the user-confirmed implementation plan with tests-first owner bridges. Add canonical/effective config separation before UI integration; no core/npm patches, second renderer, permission policy changes, duplicate task/diagnostic owner, real provider call or coding agent. Keep `/settings` intact. Obtain plan confirmation before product code. Physical terminal checks remain human-owned.
