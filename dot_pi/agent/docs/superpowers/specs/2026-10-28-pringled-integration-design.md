# Pringled extension integration

## Intent and constraints

Make the five installed extensions coexist with the local Pi setup. Current managed Pi is1.4.0. Preserve Atelier, permissions, workspace routing, canonical TODO/lens ownership, and existing context-mode guidance. No installed npm edits, dependencies, coding agents, commits/pushes or chezmoi apply. Extra model requests are tested with fakes, not real provider calls.

## Decisions confirmed by the user

- Model helpers are manual or explicitly opt-in, not automatic by default.
- Keep Atelier editor/activity/chrome. Use compatible polish tool rendering only.
- Next-prompt uses a suggestion widget and explicit acceptance into an empty draft, not editor replacement or Tab/right interception.

## Approaches

Unmodified packages are incompatible with those decisions: three schedule automatic model calls; polish chrome overlaps Atelier; native next-prompt assumes an unframed editor. Editing installed packages is fragile on update. Recommended: filter their direct extension activation in settings, then load small local integrations using installed capabilities where safe. Retain upstream polish tools behind a presentation-only adapter; do not load polish chrome. Implement the model-helper presentation/policy locally because upstream exposes no configuration and next-prompt requires a different UI.

## Proposed behavior

- `/recap`, `/heads-up`, `/next` each make one explicit current-model request and show a bounded widget. `/next accept` fills only an empty editor, never submits it. `/helpers` shows status; `/helpers <recap|heads-up|next> <on|off>` enables/disables that helper for this session only. Reload/session replacement returns to manual. Model calls still incur provider usage; no cache/cost guarantee.
- Optional automatic helpers run only after settled eligible user work, not intermediate/background-task wakes. Recap keeps its three-minute idle delay. New input, work, branch/session changes and shutdown cancel timers/requests and suppress late widgets. Permission/custom-UI ownership prevents acceptance and competing interactions.
- Polish groups supported ordinary text tool output, but rich results (especially images) retain their original expanded renderer. Keep original tools, schemas and execution paths. Do not add polish's blanket tool-guideline changes over context-mode. Original/context-specific renderers remain available where polish would misrepresent a result.
- `/feedback [base]` remains manual and browser-based, separate from `/diff` and Plannotator. When cwd is not a repository, ask for an explicit local repository; never assume the chezmoi repository. Show the selected path. Review uses a private temporary copy of the Git index so untracked-file support cannot reset concurrent real staging. Both review server and proxy stay loopback-only. Close/discard stale-session callbacks on branch/session/shutdown; no comments injected into another session. No long-lived permission UI lease while a browser tab is open.
- Keep the installed packages for upgrades; activate exactly one local owner for each integrated feature. Settings stay encrypted in chezmoi. Save only verified sources/tests/docs/config, not reviews, session data or logs.

## Verification

Registration audit: unique commands/shortcuts/owners and disabled upstream duplicates. Behavioral tests: zero default model calls, per-helper opt-in, cancellation/late-result suppression, bounded widget widths, empty-draft-only explicit acceptance, no editor/working-row ownership changes, original rich renderers and workspace tool execution preserved. Temporary Git repository proves feedback leaves the real index byte-identical, including concurrent staging. Test loopback proxy lifecycle and late session callbacks without opening a real browser. Run existing suite, managed1.4.0 mapped compiler and active LSP probes; document inferred-project limits. Physical terminal/browser and real model consumption remain human checks.
