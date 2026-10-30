## Design Context

### Users

The owner of this local Pi setup, configuring Pi, Atelier and integrated extensions from the terminal. The user wants one settings hub rather than scattered configuration menus.

### Brand Personality

Reference supplied by the user: OMP (oh-my-pi), particularly tabs and mouse interaction. Working interpretation for exploration: native, clear, organized. These adjectives are a proposal, not additional user requirements.

### Aesthetic Direction

User confirmed: follow the active Pi theme, not a separate fixed palette. Use the mockup's A split-pane layout on larger terminals and automatically switch to B single-pane layout on smaller terminals; these are responsive states of one UI, not a permanent user choice. User's browsers are Zen (Firefox-based) and Helium (Chromium-based); do not change their browser defaults. Current theme setting is system. Keep Atelier/editor/permission styling coherent; borrow OMP's organization and discoverability. Browser mockups represent a terminal UI, so terminal monospace and cell-aligned layouts are appropriate rather than marketing-page typography.

### Design Principles

1. One hub, honest ownership: edit only supported settings and clearly link to other owners.
2. Mouse and keyboard parity: tabs, rows, help and actions remain usable without a pointer.
3. Follow Pi theme tokens and adapt to light/dark and narrow terminals.
4. Make persistence scope and pending changes clear; never silently broaden permission grants.
5. Preserve existing editor, sidebar, permission and tool execution ownership.

The settings-hub design and implementation plan are approved for direct/native implementation. Safe appearance preview with explicit Save/Undo and honest native command handoffs were confirmed. Follow the approved plan's tests-first and ownership-preservation gates; no agents or new framework. Baseline accessibility (visible focus, readable contrast, labels beyond color) is the assistant's proposal, not a separately specified user standard.
