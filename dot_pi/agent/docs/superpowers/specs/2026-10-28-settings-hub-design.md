# Unified Pi settings hub

Status: **IMPLEMENTED — approved design, native implementation and automated checks complete; human reload/terminal checks remain.**

## Intent

One discoverable, OMP-inspired place to configure this local Pi setup. The user explicitly wants tabs and mouse interaction, likes split-pane layout A on larger terminals and single-pane B on smaller ones, and chose the active Pi theme rather than a fixed palette. Browser reference opened in Zen (Firefox-based); Helium is their Chromium-based alternative. The finished hub is a native terminal UI, not a web application.

## Decisions confirmed by the user

- Unified hub rather than only restyling Atelier or native /settings.
- Finish the five-extension integration first; it is complete, verified and saved.
- Use one responsive layout: A for large terminals, automatically B for small terminals.
- Follow the active Pi theme (currently system).
- Safe appearance changes preview live; explicit Save persists them, with Undo.
- Native dialogs without a public opening API can use honest command preparation: close the hub, fill an empty editor, human presses Enter. Never replace an existing draft or dispatch a command to the model.

## Approach

**Recommended and only sensible approach for the existing setup:** use Pi1.4.0's own TUI/custom-overlay and mouse primitives. Add `/settings-hub`; retain native `/settings` and current owner commands as fallbacks. Do not shadow a builtin (Pi reports command conflicts), install a second terminal renderer/framework, patch npm/core, or replace Atelier's editor/activity/sidebar.

Considered alternatives: a second TUI framework adds competing terminal/input lifecycle; replacing native /settings depends on private core internals and complicates rollback. Neither is needed for tabs, mouse, search or contextual help. Local owner bridges expose only the existing supported settings operations; this is not a general plugin framework or a second settings store.

## Layout and navigation

Five tabs: **General · Appearance · Models · Tools & safety · Helpers**.

- Large terminal: setting list and contextual help side by side.
- Smaller terminal: one list, selected-row help below. Short terminals reduce help to a summary with an explicit details action rather than hide controls.
- Proposed initial split breakpoint: at least120 columns and24 rows. Final boundary must be verified against real rendered cell widths; this is an engineering proposal, not a measured hardware claim.
- Resize preserves tab, focus, search, draft values and scroll position where possible. Offscreen focused controls scroll into view.
- Tabs, rows, selectors and actions are clickable with hover/focus feedback. Keyboard parity: category navigation, row arrows, Enter/Space, search, page keys and Escape; text fields retain normal typing/editing semantics.
- Wheel scrolls the pane under the pointer. Modified clicks, drags and terminal selection gestures are not treated as toggles.
- Use active theme tokens and existing rounded-frame visual language. No custom hardcoded palette or web-only effects.

## First-version scope

Direct controls only where a supported backend or small local owner bridge exists. Unavailable settings are clearly unavailable, not pretend-working controls.

| Tab | Direct controls / information | Honest handoffs |
| --- | --- | --- |
| General | Quiet-startup and changelog-collapse user defaults through native SettingsManager; clearly mark startup-only effects | Native /settings for other core options; workspace owner controls |
| Appearance | Existing Atelier display preset/density, supported footer/display layout and panel visibility, independent TODO/diagnostics fallback flags; existing sidebar sizing remains session-scoped unless its owner already supports persistence | Native theme selection through /settings; advanced existing Atelier controls remain accessible via /atelier display |
| Models | Read-only current model/thinking information | /model, native /settings, /login and /logout; no credentials displayed or stored |
| Tools & safety | Read-only ownership/availability and clear scope/authority descriptions | Existing /permissions, Lens controls when registered, /diff, /feedback and other existing owner commands; never silent permission changes |
| Helpers | Current session-only automatic recap/heads-up/next opt-ins through the existing local helper owner; defaults stay manual and reload/session replacement resets them | Manual /recap, /heads-up and /next via explicit command handoff; no helper/provider request while browsing the hub |

The browser reference uses illustrative values. A selectable Theme row or persistent sidebar width in that reference is not a promise of a new backend: native theme selection stays with its owner, and width scope must reflect the existing controller honestly.

Pi's public `ui.setTheme(name)` also persists, so it must not be used as an unsaved global preview. Theme selection remains a native-settings handoff in this first version. Following the active theme means the hub redraws with Pi's actual theme.

## Editing, preview and persistence

- Show **User default**, **Session**, or **Owner-managed** beside each row, plus effective source when the backend exposes it reliably. Never invent provenance.
- Safe supported Atelier appearance drafts preview through an ephemeral owner-controlled layer; no config file writes before Save. Undo/discard restores the pre-preview state without replacing unrelated settings.
- General startup settings stage until explicit user-default Save; they do not pretend to change an already-running startup.
- Helpers stage until **Apply to session**; enabling costs is never hidden behind a visual preview. Show “extra current-model requests” and the reset-on-reload rule.
- Save/Apply acts on the current tab's scope. A hub-level pending indicator and tab markers keep changes in other tabs visible. Switching tabs retains drafts.
- Restore defaults stages documented product defaults; it does not silently save or broaden permissions.
- Failed persistence keeps the draft and error visible; do not show “saved” or discard retry state. Cross-owner writes are not falsely described as one atomic transaction.
- Closing with uncommitted drafts asks to keep editing or discard. Discard rolls back only unsaved previews; already-applied session choices and successful saves remain intentional. Resolve pending drafts before an owner-command handoff.

## Owner handoffs and safety

A handoff row says **Prepare /command**, not “Open” if it cannot truly open the dialog. After resolving drafts, close the overlay, release its UI lease, and recheck session lifetime and editor state. If the editor is empty, place the exact allowed command there; never auto-submit. If a draft exists, preserve it and show command guidance instead. An ownership check rejects unavailable commands. No sendUserMessage workaround, main-model request or coding agent is used to launch settings.

Use the existing permission prompt-state and UI-lease protocol: do not open over an active approval/question, and keep the hub's lease only while its overlay is active. Abort-aware nested selectors and idempotent teardown must release focus, listeners, preview layers and leases on Escape, reload, branch/session change, shutdown or owner removal.

Keep the canonical task store, Lens engine/renderers, workspace routing, explicit-deny rules, native authentication and existing confirmation flows intact. No private sessions/auth/reviews/logs in saved source.

## Verification contract

- Tests for keyboard/mouse parity, tab/list hit regions, search, scrolling, modified/drag selection, narrow/short screens and wide→narrow→wide state retention.
- Real rendering/cell-width assertions for both layouts; no “looks correct” claim from HTML alone.
- Owner-path tests for appearance preview/save/undo/discard/default/failure/retry; ensure no early disk writes, no lost drafts and no silent scope changes.
- Helpers remain manual unless the human explicitly applies session opt-in; no actual provider requests in tests.
- Existing draft preservation, unavailable-owner handling, exact command preparation without submission, and permission/session/lifecycle cancellation tests.
- Full existing suite, Pi1.4.0 mapped typechecks, command/shortcut/owner audit and active LSP probes. Direct implementation/self-review only; no agents authorized.
- Save only verified explicit source/tests/docs and deliberately changed config; settings remain encrypted in chezmoi. No apply/init/regenerate, npm/core edits, dependency installs, commits or pushes.
- Human physical-terminal mouse/focus/appearance checks remain required. Browser mockup and local tests do not prove terminal ergonomics.

## Not included

No full rewrite of native authentication/model dialogs, arbitrary config editor, generic extension-plugin framework, new task/diagnostic store, permanent warm worker, web control panel or second terminal framework. No new shortcuts by default. The design and implementation plan are approved; follow the plan's native tests-first execution and verification gates.
