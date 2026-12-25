-- ──────────────────────────────────────────────────────────────────────────────
-- Personal execs overrides for Ano + Hyprland.
-- This file is sourced after Ano's defaults, so anything here wins on conflict.
-- ──────────────────────────────────────────────────────────────────────────────

-- Examples (uncomment / adapt):
--
-- hl.on("hyprland.start", function()
--     hl.exec_cmd("blueman-applet")
-- end)

-- ── Carried over from ~/.config/hypr/hyprland.lua ────────────────────────────
-- Hyprland-only startup commands. Apps for every compositor (vicinae server,
-- the GeoClue agent, shelly-notifications) are in Settings → Services →
-- Autostart instead. Not carried: anything AnoShell's bundled config already
-- starts (dbus/systemd env, cursor, iio, nm-applet, awww-daemon, pypr, cliphist,
-- kdeconnectd) or replaces (waybar, swaync, swayosd-server, hyprpolkitagent,
-- hyprsunset.sh → Night Light, awww_randomize_multi.sh → wallpaper rotation).
hl.on("hyprland.start", function()
	hl.exec_cmd("~/.config/hypr/scripts/xdg-portal-hyprland") -- from your hyprland.lua:77 (make sure the correct portal is running)
	-- from your hyprland.lua:101. The bundled config also runs a plain `hyprpm reload`;
	-- -n adds a notification when a plugin fails to load.
	-- hl.exec_cmd("hyprpm reload -n")  -- off: the bundled config already reloads plugins
end)
