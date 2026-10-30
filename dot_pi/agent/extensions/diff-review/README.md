# Git diff review

Use `/diff` or the **Git diff** button to inspect staged and unstaged changes. Select a file, then scroll its diff. The existing Git engine bounds output and does not read untracked file contents.

The header shows the directory being checked. The initial directory is the session working directory; a non-repository error is not a clean repository.

- `/diff /path/to/repository` opens a specific directory.
- Press **d** or click the viewer header to choose another directory. Relative paths resolve from the current viewer directory; `~` is supported. Cancel keeps the previous directory.
- The selected viewer directory lasts for this session only. It does not change the session working directory or permission policy.
- **Tab** switches files/diff, arrows and wheel scroll, **r** refreshes, and **Esc** closes.
- **a** or **Ask** collects an explicit question about the selected file/hunk. The follow-up identifies the repository and asks for explanation without editing files.

Git review does not open while a human approval or questionnaire owns the dialog slot. While Git review or its Ask/directory input is open, new permission prompts wait rather than compete for focus.

This is a Git repository viewer, not a live-vs-chezmoi comparison. Live `~/.pi/agent` edits outside a Git worktree are not an ordinary Git diff.
