# Responsive pi-lens diagnostics

Thin activation adapter around installed **pi-lens 4.4.3**. Upstream:
<https://github.com/apmantza/pi-lens>. The installed engine, tools, commands,
diagnostic store and source files remain unchanged.

Only the `pi-lens` widget's UI factory is wrapped. While an active matching
Atelier sidebar shows its Diagnostics panel, that panel calls the original
renderer and the original bottom slot returns no rows. On narrow screens,
sidebar/Atelier disable, or a hidden Diagnostics panel, the original component
renders in its original below-editor slot. There is no second diagnostic store
or polling loop. Native ANSI colors and OSC-8 source links are retained.

The panel is inserted first for a new session unless its ID already appears in
the configured layout; existing order and visibility are respected. Reorder it
in Atelier Display settings if preferred. Empty source output produces no panel.
`/lens-widget-toggle` remains the canonical show/hide command.

The adapter uses a trusted, session-qualified in-process rendering lease.
Atelier's existing public contribution protocol remains sanitized data-only.
Foreign-session and stale leases cannot move or unregister a newer widget.
This is trusted local integration code, not an authorization or sandbox boundary.

Exactly one activation entry must be enabled: local `extensions/lens/index.ts`,
with `extensions: []` on the installed npm pi-lens package. The package and its
skills remain installed. No engine code is copied here.

Rollback: disable the local lens entry, remove the npm extension filter, and
reload/restart Pi. Do not activate both entries together. Recheck this adapter
when upstream changes its widget key, factory contract or activation entry.

Tests: `tests/diagnostics-widget.test.ts`; isolated registration smoke:
`setup-review/lens-load-smoke.ts`. A real terminal resize/click check after
reload is still required before judging appearance.
