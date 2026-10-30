# Named native workers

Run `/workers` to name an existing owned native worker, continue its saved context, send guidance, or read evidence. This extension does not launch workers. Launch through the existing pi-subagents controls only when authorized.

## Use the menu

1. Run `/workers` → **Name existing owned worker**.
2. Select an exact native run recorded on the active session branch. Enter a name of 1–32 letters, digits, `_` or `-`, starting with a letter.
3. Run `/workers` again and select that name.
   - **Continue** calls native resume. Native ownership, original model/tools/budgets, required permission extensions and exclusive lease remain authoritative. A live or otherwise ineligible child can be refused by the native owner.
   - **Send guidance** uses native acknowledged steering with recovery disabled. It never silently starts a replacement.
   - **Evidence / handoff** opens a read-only view. Evidence labels retain original run IDs and canonical native paths.
   - **Native Fleet** points to `/subagents-fleet` for its existing inspector, supervisor reply and stop controls. A nonempty editor draft is never replaced. Host-specific inspector availability is not guaranteed.

Naming currently supports standalone native async children with readable owned status artifacts. Workflow roots, foreground-only children, unknown provenance, display-only Fleet keys, inherited/foreign ownership or missing artifacts are not promoted into controllable workers. Use native Fleet for those cases. An idle child is not a permanently resident worker process.

## Show workers in the sidebar

After `/reload`, open `/atelier display` → **Sidebar Editor** and enable **Workers** (`workers:owned`). Use `/atelier panels` to navigate and expand panels. The panel is an optional contribution; it does not change existing panel layout preferences.

The panel shows at most six named workers, an overflow count and `/workers`. Detailed delivery request IDs and native evidence remain in the menu/handoff and original artifacts.

- **Waiting for owner** requires a current, owned, blocking native supervisor request. Progress updates, expired/withdrawn asks and idle timestamps do not qualify.
- **Session · Waiting for human** means the original human permission/question UI is active. The current permission relay does not prove a native worker ID, so this is not falsely attached to one worker.
- **queued / delivered / scheduled / failed / …** retain native delivery vocabulary. Delivered is not answered or proof of compliance. Only a correlated native supervisor reply is an answer.
- **unknown** means evidence is missing or unsupported, not success.

Refreshes follow native lifecycle/session events and explicit **Refresh status**. A pending request deadline has a one-shot expiry refresh. There is no periodic status polling loop.

## Recover an uncertain continuation

A lost response or an unavailable lineage file does not trigger a retry. The worker stays **uncertain**, including after reload.

Use native Fleet to inspect it, then choose **Reconcile continuation**. The adapter requires one exact native candidate with matching parent ownership, agent and `revivedFrom` identity. Reconciliation reads evidence; it does not launch again. If no unique candidate is proven, continue inspecting through native Fleet rather than relaunching. Uncertain guidance also remains blocked in this adapter; use the native owner to inspect/control it rather than resending blindly.

## Evidence and handoffs

Aliases such as `Ada/report#1` point to original native files. Alias snapshots retain paths/provenance on the owning session branch, so reload or continuation cannot silently reuse a label for a different file. They do not contain copied transcripts. Each branch keeps at most 32 worker names, 64 cached run references and 128 evidence aliases. When alias capacity is reached, use native Fleet for later artifacts; native files are not deleted.

Artifact reads reject unsafe paths, symlinks, directories and files larger than 2 MiB. The UI preview is capped at 64 KiB / 10,000 source lines with an explicit notice; the displayed canonical file retains the full report. Keyboard: arrows, PageUp/PageDown, Home/End, Esc; wheel scrolling is supported. The viewer does not send report contents to the model.

A structured handoff retains **changed**, **learned/caveats**, **decided/rejected**, **open/unchecked**, and **where**. It reads native structured output fields `changed`, `learned`, `decidedRejected`, and `open` when supplied. Missing fields say **not reported**; failure/partial/stopped status is not rewritten as success. No summarizer model or context rewrite runs automatically.

Continuation asks native output binding for a distinct file-only report path. Existing independent launches keep their native output/completion behavior. No second completion dispatcher or wake is installed.

## Verification limits

Local tests exercise real state, filesystem, presentation and installed native RPC/output helpers without launching a child. Real child resume, live model consumption, permission propagation during that live continuation, physical terminal layout and inspector/pane opening still need a separately authorized human check. No context/token savings have been measured.
