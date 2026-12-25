-- ──────────────────────────────────────────────────────────────────────────────
-- Personal keybinds for Ano + Hyprland, loaded after AnoShell's shared binds.
-- To change a shared bind, use Settings → Keybinds: it changes it on every
-- compositor. Hyprland runs every bind on a chord, so a bind here on a chord
-- the shared set uses runs as well as it; to have only yours on Hyprland,
-- unbind the chord first (same "MODS + KEY" format as the generated file).
-- ──────────────────────────────────────────────────────────────────────────────

-- Examples (uncomment / adapt):
--
-- hl.unbind("SUPER + T")
-- hl.bind("SUPER + T", hl.dsp.exec_cmd("kitty"))
-- hl.bind("SUPER + BackSpace", hl.dsp.window.close())

-- ── Carried over from ~/.config/hypr/hyprland.lua ────────────────────────────
-- Every other bind in your hyprland.lua (lines 560-764) is on a chord the
-- shared set uses, so the shared bind wins and yours is not carried (e.g.
-- SUPER+R, SUPER+SHIFT+W, SUPER+CTRL+arrows, SUPER+CTRL+R, the media keys).

-- pypr expose, from your hyprland.lua:620 (was SUPER+SHIFT+W, now the shared
-- weather panel). SUPER+SHIFT+E is free in the shared set and in the bundled config.
hl.bind("SUPER + SHIFT + E", hl.dsp.exec_cmd("/usr/bin/pypr-client expose"))

-- Left out: XF86TouchpadToggle (your hyprland.lua:759-762) ran `toggleTouchpad`,
-- which is not on PATH, and ~/.config/hypr/scripts/touchpad-toggle.sh does not
-- exist either. Add a bind here once you have a working script.
