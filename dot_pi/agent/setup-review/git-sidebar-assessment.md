# Git diff sidebar assessment

## Recommendation

Keep the existing Git viewer as the full interactive surface. Do not embed its full file list and diff body in a sidebar without separate approval.

If a sidebar entry is wanted later, the smallest useful addition is the selected repository path, changed-file count and an open-review action. Reuse the existing viewer's last refresh; do not run Git during rendering or add a second polling engine.

## Evidence

- `extensions/diff-review/git.ts` already owns bounded staged/unstaged discovery and file diffs: `listWorkingChanges`, `readFileDiff`, `readWorkingDiff`. It resolves the repository root, disables external diff/textconv helpers and bounds subprocess time/output. Untracked contents are deliberately not read.
- `extensions/diff-review/index.ts` owns independent file/detail scrolling, hunk selection, refresh and explicit Ask follow-ups. The viewer is terminal-sized; its mouse geometry and keyboard focus are not a sidebar component contract.
- Atelier's public sidebar contributions are sanitized data rows. The diagnostics bridge is a trusted native **row renderer**, not a general interactive component host. It does not expose arbitrary per-row mouse/keyboard handlers for a nested DiffView.
- The current viewer now shows its checked path and permits `/diff [directory]`, d or header click to choose a repository. The choice is viewer-local and session-only, not a session cwd or permission change.
- Approval/question ownership and diff UI leases must remain intact. The user reproduced an inaccessible permission prompt when Git diff took focus; any future sidebar action must pass the same guard.

## Explicitly not implemented

No Git sidebar panel, nested interactive DiffView, Git watcher, new subprocess loop, duplicate Git parser, chezmoi comparison mode or permission-policy change. The existing bottom launcher and `/diff` remain the supported entry points.
