# Local Atelier sidebar

Managed local snapshot of **pi-atelier 0.16.0**, copied from
`~/.pi/agent/npm/node_modules/pi-atelier/{extensions,src}` on 2026-10-16.
Upstream: <https://github.com/michaelmjhhhh/pi-atelier>. MIT attribution is
retained in `LICENSE`. The installed npm source is unchanged.

## Controls

- In fullscreen Pi, click a panel header to expand it. Click again to return it
  to a compact summary with a complete frame. Each panel has its own state.
- Use the wheel over a panel body to scroll its details. At its limits, the
  wheel scrolls the sidebar. Modified mouse gestures remain available to the host.
- Run `/atelier panels` for keyboard navigation in either fullscreen or regular
  mode: Up/Down selects, Enter/Space expands or folds, PageUp/PageDown scrolls,
  and Escape/Ctrl+C returns input to the composer.
- Use the existing `/atelier sidebar off` command to hide the sidebar.

Ordinary clicks do not take composer focus. Keyboard navigation starts only
through `/atelier panels` and releases its input listener and permission UI
lease when it exits, hides, narrows out of view, or is disposed.
Panel expansion and scroll state stay in memory; they are not saved to disk.
The initial view retains upstream automatic compact layout. Compact TODOs show
up to two ongoing/pending items, ongoing first; expanded TODOs expose all retained
items. Panel body height follows its content up to the terminal viewport rather
than an arbitrary five- or sixteen-row cap, preserving natural graph/workspace/context height.

## Activity and permissions

On hosts with the working-row API, one above-editor row replaces the native
loader and the composer's random activity phrase. It shows Ready, Working,
Thinking, Replying, or Running tools. Thinking/Replying require actual provider
stream events; providers without those events keep Working. Overlapping tools
stay Running tools until the last one finishes.

The permission badge reads the permission gate's live keyed status: Strict,
Ask risky, Allow all (session), or Unknown. Ask risky is the `destructive` policy:
routine work may run, but risky operations still need approval. It is not Allow all.
This label changes presentation only, not policy. Available contextual command hints align right and disappear before the
badge when space is tight. Model, workspace and context information stay in the
composer/footer. Disable, session replacement and shutdown remove the row and
restore the native loader. Older hosts retain the original activity UI.

## Responsive diagnostics

The local `extensions/lens` activation adapter leases the original pi-lens
widget renderer to a Diagnostics panel. It keeps native colors and source links,
without copying the diagnostic store or using the capped diagnostic event feed.
When the sidebar is narrow, hidden, disabled, or its Diagnostics panel is hidden,
pi-lens renders below the editor instead. The two locations do not render together.
Use `/lens-widget-toggle` to hide/show the original widget in either location.
A new Diagnostics panel starts first; an existing saved order/visibility wins.

## Local changes and limits

- `src/sidebar-panel-view.ts` owns panel state, geometry and scrolling.
- `src/sidebar.ts` integrates that state with upstream panel data and rendering.
- `extensions/index.ts` exposes keyboard navigation and its permission UI lease,
  and owns the event-driven activity-row lifecycle.
- `src/activity-row.ts` renders bounded activity, live permission mode and hints.
- `src/diagnostics-widget.ts` owns the trusted, session-scoped rendering lease;
  public sidebar contributions remain sanitized data-only.
- `src/split-pane.ts` forwards `OverlayHandle.getBounds()` for Pi 1.2.0 compatibility
  and gives intentional keyboard navigation scoped priority over transcript paging.
- Expanded panels expose retained data only; upstream retains three recent tools.
- Fully visible Kitty charts remain native images. When scrolling would clip a
  native placement, the chart uses the existing text plot instead. Pi 1.2.0 does
  not publicly export image-cropping helpers. Non-Kitty terminals use text plots.
- Regular mode does not enable terminal-wide mouse reporting for panel controls;
  use `/atelier panels` there.
- This is a snapshot, not an automatic fork updater. npm upgrades do not update
  this local copy. Reconcile local changes before adopting a newer upstream.

Configuration remains `~/.pi/agent/pi-atelier.json`. Regression tests are in
`~/.pi/agent/tests/{atelier,atelier-startup,sidebar-panels,sidebar-host-input,diagnostics-widget}.test.ts`; run
`~/.pi/agent/tests/run.sh` using the managed Pi loader and peer mappings.
Physical terminal appearance still requires a visual check after restart.

## Roll back

1. Move this entire `atelier` directory outside `~/.pi/agent/extensions` so the
   loader no longer discovers its `index.ts`.
2. In `~/.pi/agent/settings.json`, replace
   `{ "source": "npm:pi-atelier", "extensions": [] }` with `"npm:pi-atelier"`.
3. Restart Pi. Do not activate both copies at once.

The npm package remains installed for this rollback. Reconcile chezmoi source
before running `chezmoi apply`, or it can overwrite local activation settings.
