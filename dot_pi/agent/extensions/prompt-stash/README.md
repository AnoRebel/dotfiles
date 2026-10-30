# Local Prompt Stash

Save drafts without replacing Atelier or the queue editor. Run `/reload` when idle after installing or changing this extension.

## Use

- **Alt+S** saves a nonempty draft and clears the composer. With an empty composer, it opens the picker.
- **`/stash`** opens the picker. Type words to filter the full prompt text; all words must match, regardless of case.
- **↑ / ↓** selects a prompt. **Enter** restores it. A different unfinished draft is saved first; a failed save leaves the composer unchanged. Restored prompts remain reusable.
- **Ctrl+N** adds a multiline prompt. **Ctrl+D** removes the selected result. **Ctrl+X** asks before clearing all saved prompts. **Esc** closes the picker.
- **`/stash add [text]`** saves text, or opens a multiline editor when text is omitted.
- **`/stash remove <id>`** removes one prompt by its displayed ID.
- **`/stash clear`** asks before deleting prompts. Prompts another session saves after the confirmation opens are retained.
- **`/stash shortcut`** changes the binding and reloads Pi. Pi must be idle. Plain typing keys and core/fullscreen shortcut conflicts are rejected; Pi reports extension-level conflicts.

The status rail shows only a count when the stash is nonempty. The picker adapts from side-by-side list/preview to a stacked layout. On extremely small terminals it asks you to enlarge the terminal; Esc still closes it.

## Storage and safety

`~/.pi/agent/prompt-stash.json` (or `$PI_CODING_AGENT_DIR/prompt-stash.json`) uses the upstream file format. It is plain text with mode `0600`: **do not stash secrets**. The stash and its lock/temporary files are excluded from chezmoi.

Each write acquires an exclusive lock, reads the latest file, and replaces it atomically. Contention fails without clearing your draft; try again. A crashed process can leave `prompt-stash.json.lock`: remove it only after checking that no process is writing the stash. Invalid files are not silently replaced.

Counts refresh when this session interacts with the stash; there is no background file watcher. Clipboard image paths are saved as text, not copied image data, so temporary attachments can expire.

The permissions extension waits for active stash dialogs to close before opening a new approval. It otherwise prompts after the configured typing-idle timeout, even with an unfinished draft.

## Provenance

Adapted from [pi-prompt-stash](https://github.com/utpalsinghdev/pi-extensions/tree/main/packages/pi-prompt-stash), version 0.1.0, commit `d56c5cd94d296843e8710f257800fca77707126d`. Upstream copyright and MIT license are retained in `LICENSE`.

Local changes: searchable picker, safe restore/clear, locked storage, status-only UI, lifecycle cancellation, and coordination with the local permission guard. No npm dependencies were added. Tests run through `~/.pi/agent/tests/run.sh`.
