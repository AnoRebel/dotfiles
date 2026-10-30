# Permission prompt styling regression — 2026-10-19

User interrupted subagent-usability continuation with screenshot `/tmp/pi-clipboard-b07dabb8-e4f6-4f64-9006-fb5b9117afb4.png`. Confirmed via questionnaire: permission menu and note input only; the floating bordered questionnaire is correct. Subagent work remains pending; no implementation started.

## Scope and diagnosis

`extensions/permissions/prompt.ts` uses a bare custom SelectList/Editor render with no surrounding frame, title hierarchy or themed guidance. `extensions/permissions/index.ts` invokes it without overlay options. Native select/input/confirm components and installed questionnaire already provide framing. Root cause is custom rendering bypassing those presentation defaults, not permission policy or a global theme failure.

Smallest fix: use the existing custom prompt, native Editor/SelectList/ScrollView and active theme. Add one consistent rounded frame with padding and semantic title/help colors to menu/note/inspector; center as an overlay using questionnaire's 92% width / 85% height / margin 1. Preserve abort ownership, notes, action order, input, mouse coordinate translation, inspector and RPC fallback. No changes to working questionnaire/native Yes/No or permission rules.

## Plan / checks

- [x] Inspect screenshot and call paths; confirm affected scope with user.
- [x] Observe RED for real rendered frame/bounds/focus tests (`bcc88195f`, missing frame) and registered overlay options (`bcd698eab`, options undefined).
- [x] Fix the shared permission view and its custom UI call only. First full run `bf36c1be3`: 87 pass / 1 fail; failure is fixture title capture now including the entire padded box, not excessive request preview. Restored title-only capture (skip the new top border); full screen remains independently captured. Typecheck not reached because the suite failed.
- [x] Pin short-screen cancel hint and long-note cursor before final verification. RED `bfd3a3207` showed missing cancel help; after reserving the native SelectList scroll-info row, a focused rerun showed a missing cursor marker for long notes. Native Editor reserves at least five content rows; adapter now crops around its active cursor and translates mouse coordinates/width into that viewport. Focused prompt suite: 10 pass / 0 fail.
- Verification executable: `node npm/node_modules/typescript/bin/tsc -p tests/ui-clarity-typecheck.json` (peers mapped to managed Pi 1.3.0). Host release has no `.bin/tsc`.
- User reported stale TODO icon. Renderer already prioritizes in_progress; create does not apply update-only status. Explicitly updated task 1 to in_progress; user confirmed it shows. No TODO renderer changes.
- [x] Full local suite `bd036e80c`: 89 pass / 0 fail / 4901 assertions. Its chained tsc command used a nonexistent host `.bin/tsc` (exit127 after suite success). Corrected `baa7aeb65`: mapped managed-Pi 1.3.0 typecheck exit0, registration audit exit0 (28 extensions / 15 unique shortcuts / one TODO/question/lens owner). No source changes after this proof.
- [x] Active LSP probes: two files confirmed clean, one unconfirmed, prompt inferred-project findings caused by unresolved pi-tui peer (and derived any parameters). Not a clean LSP claim; explicit mapped tsc is authoritative. Self-review covered cancellation, focus/IME marker, frame width/height, native mouse selection pass-through, cursor crop translation, unchanged policies and RPC fallback.
- [x] `b6e19f867`: saved four verified source/test files plus progress/handoff to chezmoi; scoped verify exit0. No apply. Final notes resaved separately.

No agents, npm edits, dependencies, commits or pushes. Physical-terminal visual check remains human-owned. Completed UI checkpoint is not being reimplemented; this is the newly reported styling defect.
