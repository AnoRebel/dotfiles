# Human permission prompts

The existing policy remains authoritative: explicit denies override remembered or session grants. Managed children ask the original human UI through an authenticated private relay; no model approves another model's request.

## Controls

- **Allow once** is first; **Deny** is second.
- **Tab** or **N** edits a note for the highlighted action. Enter saves the note, then Enter on the action confirms it. Esc discards an unfinished note.
- **Other…** collects an instruction and blocks the pending call for agent revision. Text never implies approval.
- **V** or **View full request** opens a read-only inspector. Use arrows, PageUp/PageDown, Home/End or the wheel; Esc returns to the choices.
- Remembered permissions and session-wide approval retain their separate confirmations. Cancelling or aborting does not grant permission.

Notes are guidance, not a sandbox or enforceable restrictions. Allow once with a note authorizes the exact pending call, including its current arguments. To request different arguments, choose Deny or Other instead. Notes over 8192 characters must be shortened; the prompt does not silently cut them.

RPC clients use native selection and note-input dialogs; the custom inspector requires TUI mode.

## Ownership and feedback

Approval, confirmation and question UI advertise their ownership. Git diff does not open over them; an open Git review leases the dialog slot so approvals wait until it closes. Typing-idle scheduling and nonempty editor drafts remain unchanged.

Decisions and notes are request-scoped. Child notes return to the requesting child, not the parent model. Native blocked calls carry instructions in their block reason; allowed calls and MCP broker decisions send guidance to the owning session's next model request. Session lifetime checks suppress stale delivery. The relay validates decision envelopes while retaining the legacy boolean `forward()` API.
