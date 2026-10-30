# Settings hub layout correction — 2026-10-30

## Result

Native TUI presentation now follows the user-approved browser preview: Settings frame, horizontal categories, narrow section sidebar, grouped headings, aligned label/value columns, contextual help below, explicit actions, and narrow-screen section jump bar.

The approved preview remains at `.superpowers/brainstorm/708988-1793359098/content/omp-layout-first.html` under the agent directory. The browser companion now shows `omp-native-implementation.html`, exported from the real renderer using offline defaults, not live preferences.

- Added Left/Right category navigation and Ctrl+Up/Down section jumps; retained Tab, search, paging, reorder and tiny-screen actions.
- Reorder arrows appear only on the focused/hovered row, avoiding a wall of controls absent from the preview.
- Native colors/fonts remain theme/terminal-controlled; no hardcoded cyan palette or fake footer preview. The default General category is unchanged.
- Existing owner labels/groups match the approved preview. IDs, command allowlist, backends, scopes, persistence, lifecycle and safety ownership remain unchanged.
- Removed obsolete `settings.scriptMode: false` from `mcp-adapter.json`; native +codemode was already enabled. The adapter's actual migration check confirms no mcpScript warning. No other MCP configuration changed.

## Verification

Final full gate **b72daa905** exited 0:

- Full suite: **184 pass / 0 fail / 6510 assertions**, 34 files.
- Three mapped compilers: settings-hub, UI clarity and Pringled, all exit 0.
- Three registration audits: 33 extensions, 15 unique shortcuts; one hub, no new shortcuts/tools; native settings and original owners retained.
- Four actual native frames exported; exact height and terminal-cell width assertions pass. Wide/narrow/light screenshots inspected in Chromium. Use `FORCE_COLOR=1 NODE_PATH=... bun setup-review/render-settings-hub-layout.ts` to reproduce terminal bold/underline in the offline export.
- Author self-review only; no delegated reviewer was requested or launched.

Baseline before runtime edits: 176 pass / 1 unrelated Atelier placement timeout at 5s. The same test separately passed in 659 ms (1 pass / 0 fail / 20 assertions), unchanged. Final full suite used a 15s timeout budget and passed it along with all other tests.

Final active LSP 6-path probe: 1 file confirmed clean, 5 timed out. Earlier inferred-project missing SDK/Bun modules and style advisories are not a global-clean result; mapped compilers provide authoritative type checks.

## Managed save

Scoped chezmoi save b570830d9 exited 0: 11 explicit changed files saved and verified, with MCP source still encrypted. Final notes and the new source manifest are saved separately. No apply or reload has run. Manifest: `settings-hub-layout-verified.sha256`.

Chezmoi warned that its own config template changed. No init, regeneration or unrelated configuration change was performed.

Before encrypted MCP save, decrypted source/live comparison confirmed that deleting the obsolete scriptMode key is the ONLY data difference; credentials and server configuration are unchanged.

## Human check

Run `/reload` yourself, then `/settings-hub`; use Tab/Right to view Appearance. Check the active theme, resize, mouse/selection, native search/IME, and permission/question focus recovery in the real terminal. Automated tests and browser exports cannot prove physical terminal ergonomics.

No actual preference values, provider settings, authentication, permission policies, dependencies, npm/core source, commits or pushes changed. Original commands remain available. Existing `settings-hub-progress.md` and `settings-hub-verified.sha256` describe the prior integration; this correction supersedes their layout-source hashes, not the completed safety integration.
