# Pi UI implementation completion — 2026-10-16

Supersedes the implementation status in `handoff-2026-10-16-pi-ui.md`.

## Controls

- **Alt+S** saves a draft to Prompt Stash, or opens the searchable picker when the editor is empty. `/stash` also opens it.
- **Alt+Shift+A** or `/permissions toggle` toggles session-wide approvals. Enabling requires human confirmation; disabling restores the configured strict/destructive policy. Explicit denies always remain effective. No allow-all grant is persisted.
- Fullscreen sidebar: click a visible panel header to expand/fold, and wheel over details to scroll.
- `/atelier panels`: Up/Down select, Enter/Space toggle, PageUp/PageDown scroll, Escape/Ctrl+C return to the composer. This is also the regular-mode path.

## Verification

Post-review run `bf7ecf49c`:

- `~/.pi/agent/tests/run.sh`: **62 pass, 0 fail, 4300 assertions**.
- `tsc -p /tmp/pi-sidebar-typecheck.json`: passed, including all local Atelier source and both sidebar test files.
- `tsc -p /tmp/pi-atelier-typecheck.json`: passed for permissions/preview/stash and existing UI tests.
- Final Alt+Shift+A audit: exactly local permissions owns it among 28 loaded extensions; no core, active Hyprland, or Kitty conflicts or loader errors.
- Real fullscreen tests use raw SGR press/release/drag and raw page/wheel input through the host pipeline. Graphics tests cover native Kitty placements, partial-clipping text fallback, restoration, and non-Kitty output.
- Active LSP probe was not clean: missing Pi/Bun types under inferred-project settings and timeouts. The explicit host-mapped tsc checks above passed.

## Fresh review disposition

One fresh read-only review: `pi-ui-fresh-review.md`.

- Fixed two Important findings: fullscreen page-key precedence, and retained text truncated before expansion wrapping. Each reproduced RED and passed GREEN; full suite passed afterward.
- Rejected the header-click finding: the reviewer omitted Pi's native selection-release click synthesis at `tui-alt-screen.js:1120–1128`. Real host tests pass without a production mouse change.
- Deferred minor: removing a selected contributed panel can leave the replacement selected header offscreen until the next navigation action. No data loss.
- No second reviewer was launched. The reviewer inspected source/tests but did not independently execute tests; execution evidence is from the parent session.

## Operational limits

- Local Atelier 0.16.0 source is in `~/.pi/agent/extensions/atelier`; npm Atelier remains installed but extension-filtered off. See its README for provenance and rollback.
- Native graphs fall back to text when partially clipped; upstream retains only three recent tools. No extra history or private image-cropping imports.
- Navigation uses a temporary input listener and permission UI lease, not a capturing overlay; the composer cursor can remain visible.
- Physical terminal appearance, image deletion/refresh artifacts, and physical rollback have not been tested. Restart Pi and visually check keyboard, click/wheel, resize, and graph behavior.
- Private settings/stash/auth contents were excluded from review. Prompt Stash data remains excluded from chezmoi; settings must stay encrypted in its source.
- No installed npm source edits, `chezmoi apply`, commits, pushes, or dependency additions.

## Managed persistence

Local Atelier, permission changes, encrypted settings, tests, design/plan and review records were saved to chezmoi. `chezmoi verify` exited 0; decrypted source settings match live settings, and no private stash files are managed. Chezmoi warned that its own config-file template changed; no unrelated `chezmoi init` or configuration regeneration was attempted.

The progress ledger records the full decisions and review rulings: `sidebar-panel-progress.md`.
