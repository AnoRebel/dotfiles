# Pringled compatibility integration

Local integration for installed pi-away, pi-heads-up, pi-next-prompt, pi-polish and pi-feedback. Direct package entrypoints are disabled in Pi settings; this directory owns their integrated commands. Installed npm files are not edited. Tested against managed Pi1.4.0.

## Model helpers: manual by default

- `/recap`: recap the current session.
- `/heads-up`: flag one important missed caveat, or show nothing.
- `/next`: suggest a next prompt above the editor.
- `/next accept`: fill an **empty** draft with the suggestion. Never submits it. Existing drafts, approvals and active dialogs are not replaced.
- `/helpers`: show the policy.
- `/helpers next on` (or `recap` / `heads-up`): opt that helper into automatic requests for this session. `off` restores manual behavior. Reload/session replacement resets all three to manual.

Each request uses the current model and reasoning level, with up to2000 output tokens and a60-second deadline. Provider usage still applies; prompt-cache reuse or zero cost is not guaranteed. There is no separate coding agent. No helper result is sent as a user message automatically.

Opt-in helpers run after settled eligible user work, not intermediate/background wake replies. Heads-up requires at least three tool results; recap requires three user messages and three idle minutes. New input/work, branch/session changes, active custom-UI leases and shutdown cancel pending results. No editor factory or shortcut is installed; Tab/right remain owned by the existing editor.

## Polish without competing chrome

Keep Atelier's existing editor, phase/permission activity row, sidebar and themes. Only upstream polish tools are imported, through a local rendering adapter. Tool executors, schemas, active sets and workspace routing are unchanged. No extra file-tool instructions are injected over context-mode.

Compact supported text tool rows use polish. Expanded output and rich results retain native renderers. Writes retain their original renderer because upstream polish treats overwrites as wholly new files. Edits without supported diff metadata also fall back. Renderer output is bounded at narrow widths.

## Browser feedback

Run `/feedback [base]`; repeat `/feedback`, or press **Send to Pi** in the browser, to send comments as one follow-up message. This can trigger the normal assistant turn, unlike a helper widget. No coding agent is launched.

When cwd is not a Git repository, choose a local directory explicitly. Its path and loopback URL appear above the editor. Selection is session-only and does not change session cwd. Remote workspace mode is rejected; use `/remote stop` before selecting a local repository. Mode detection uses the remote extension's latest branch notice, so after switching back you may need one normal prompt to refresh that notice; the viewer fails closed meanwhile. `/diff` remains the independent terminal viewer; Plannotator remains unchanged.

The installed difit runs with a private temporary copy of the Git index. Its untracked-file intent-to-add updates and cleanup cannot reset real staging changes made during review. The index is a snapshot at open: reopen the review to include newly changed staging. Ordinary worktree changes are still difit's live view. The service and Send-to-Pi proxy bind only to127.0.0.1; foreign Host/Origin headers and sends without the explicit browser header are refused.

Copy any unsent comments before changing branch/session or reloading. Those operations close the review and discard delivery rather than send comments to a different context. Closing a browser tab alone does not send comments. Private temporary indexes are deleted when the child exits. A review that cannot be safely parsed says so instead of silently sending partial comments.

## Verification limits

Tests use fake providers, temporary repositories and a real local difit process with browser opening intercepted. Real provider consumption, physical terminal appearance and desktop browser interaction remain human checks. No package-source edits, dependencies or alternative TUI framework are needed.
