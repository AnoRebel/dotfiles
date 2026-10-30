# Settings hub

After the completed setup has been verified, issue `/reload` yourself, then run `/settings-hub`. Native `/settings` and the existing owner commands remain available. Setup does not reload Pi or change preference values automatically.

## Change a setting

- **General:** stage User startup defaults, then choose **Save user defaults**. Full / Header only / Quiet preserve all three native startup modes. These choices do not replay startup in the current session. Project overrides remain unchanged.
- **Appearance:** supported Atelier changes preview live. **Save user defaults** persists the edited fields; Project/Session display precedence remains intact. **Undo** discards the preview and rereads canonical values, including newly registered panels. **Default** stages product defaults; it does not save automatically.
- **Helpers:** stage automatic recap, heads-up or next, then choose **Apply to session**. Automatic helpers can make extra current-model requests after future work. Defaults stay manual; reload/session replacement resets opt-ins. Browsing and applying flags makes no model request.
- **Models / Tools & safety:** information and exact owner-command handoffs, not duplicate credential stores, model selectors or permission switches.

Save/Apply affects the selected tab only. Other pending tabs keep their drafts and `*` marker. Closing or preparing a command with pending changes offers **Keep editing** or **Discard pending changes**. Persisted User defaults and applied session choices remain. An in-flight save must finish before normal close.

A failed multi-field General save can persist some fields. The hub rereads native storage and reports only the two supported persisted defaults; it retains the pending draft for retry. **Undo** after such a failure adopts those persisted values rather than pretending they were rolled back. There is no cross-field or cross-owner atomic transaction. If the native file cannot be read, fix it and reopen the hub; malformed content is not replaced with defaults.

## Navigate

| Input | Action |
| --- | --- |
| Tab / Shift+Tab, Right / Left | Next / previous category outside search editing |
| Up / Down, PageUp / PageDown, Home / End | Navigate rows and actions |
| Ctrl+Up / Ctrl+Down | Jump to the previous / next section without changing a value |
| Enter / Space | Change the selected supported control or activate an action |
| `/` | Edit the native search field; Enter/Escape returns to rows |
| Shift+Up / Shift+Down | Move a supported footer segment or sidebar panel |
| Escape | Close, or leave search/details/confirmation first |

In fullscreen mode, click tabs, section names, values and footer actions. Reorder arrows appear on the selected or hovered segment/panel row. Clicking a section reveals its first setting without changing it. Hover never moves keyboard focus.

Wheel scrolls the settings or bottom help pane, not the transcript. Modified mouse input and drag selection stay with the terminal/host.

The layout follows the approved OMP-style preview: a thin frame, horizontal tabs, grouped setting/value columns, bottom help and explicit actions. Colors follow the active Pi theme; no new palette or simulated footer is installed.

At an **available component viewport** of at least 120 columns by 24 rows, sections occupy a narrow left sidebar. Smaller framed viewports use a section jump bar. If names do not fit, its arrows cycle sections.

Press `/` to reveal native search. A retained filter remains visible after leaving search. Very short screens provide **Details** and keyboard-accessible actions; narrow action bars use arrows. Drafts, filter and per-tab navigation survive resize.

Pi 1.4 fullscreen supplies normalized mouse input. Regular mode keeps keyboard access and terminal-owned scrollback; the hub does not force mouse reporting. Physical terminal ergonomics still require a human check.

## Ownership and scope

- Preview is separate from Atelier's canonical User/Project/Session layers. Unrelated base updates and new panels survive preview/discard/save.
- Namespaced unavailable panels retain configurable placement, with explicit availability help. This does not create a replacement panel renderer or store.
- Sidebar width stays with the existing Session/controller resize controls. No numeric width API or new persistent width field is fabricated.
- Theme selection uses native `/settings`: setting a theme name already persists, so it is not offered as an unsaved preview.
- Native model/authentication, permissions, diagnostics, tool execution and workspace routing remain with their existing owners. The hub exposes no credential fields and does not broaden permissions.
- Missing owners show availability guidance instead of fallback settings stores.

An owner row such as **Theme** (`/settings`) or **Advanced display** (`/atelier display`) closes the hub and releases its UI lease, then rechecks session, availability, idleness, pending messages and the editor. An empty editor receives only the exact allowlisted command; you press Enter. A nonempty draft is preserved with guidance. No command is submitted to the model or invoked through a private core handler. If host completion fails, no command is inserted.

Approvals, questions and other owned dialogs take priority. Canonical human-wait ownership is respected even when permission prompting is disabled. Session/tree changes, shutdown, incoming input or agent start retire the overlay and unsaved preview. Ordinary accounting metadata does not discard drafts. A disk write already accepted before retirement may finish, but its callback cannot apply into a replacement view/session.

## Fallback and verification limits

Use `/settings`, `/atelier display`, `/atelier panels` and `/helpers` directly when preferred. Undo/discard affects pending changes, not already persisted defaults. To revert a saved preference, change it explicitly through the hub or its original owner. To return helpers to manual, apply all three off or reload. No permission policy or model/authentication value needs rollback merely because the hub was opened.

Do not delete the shared hub contracts while leaving the Atelier/Pringled bridge imports in place. A source-version rollback must restore the coordinated source set; it has not been performed as a live-terminal test.

Original integration evidence is recorded in `../../setup-review/settings-hub-progress.md` and `../../setup-review/settings-hub-verified.sha256`. The approved layout correction and its current verification are recorded in `../../setup-review/settings-hub-layout-plan.md`; offline frames from the actual native renderer are in `../../setup-review/settings-hub-native-layout.html`. Tests use real native TUI dispatch and owner factories with temporary/in-memory settings. Registration audits do not execute sessions, tools, models or coding agents. When running them directly from a shell, export `NODE_PATH="$HOME/.pi/agent/install/releases/$(cat "$HOME/.pi/agent/install/current-version")/node_modules${NODE_PATH:+:$NODE_PATH}"` first; `tests/run.sh` sets that environment for its own child process only. Mapped compiler checks are authoritative for the managed SDK; incomplete/inferred LSP findings are reported separately.

After a human-issued reload, check active light/dark theme rendering, wide/narrow resize, mouse click/drag/modified selection, tiny-screen help/actions, permission/question focus recovery and empty/nonempty draft handoffs. No actual provider consumption or physical-terminal visual result is claimed by automated tests or the browser mockup.
