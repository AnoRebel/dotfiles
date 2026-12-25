-- ──────────────────────────────────────────────────────────────────────────────
-- Personal rules overrides for Ano + Hyprland.
-- This file is sourced after Ano's defaults, so anything here wins on conflict.
-- ──────────────────────────────────────────────────────────────────────────────

-- Examples (uncomment / adapt):
--
-- hl.window_rule({ match = { class = "^(Spotify)$" },           workspace = "5" })
-- hl.layer_rule({ match = { namespace = "^(notifications)$" }, blur = true })

-- ══ Carried over from ~/.config/hypr/hyprland.lua ════════════════════════════
-- In your file's order. Left out because the bundled config has the same rule:
-- blueman-manager (784), nm-connection-editor / nm-applet float (785, 840),
-- btop (793), stacer (836), qt5ct|qt6ct (841), polkit-kde (843),
-- polkit-gnome opacity (856), kitty nmtui (881-883), GNOME Settings (884-886),
-- nwg-look (890-893), Choose Files / Save As / xdg-desktop-portal-gtk float
-- (1008, 1009, 1012), and the scrolling layout on workspace 4 (1119-1127).

-- ── Window rules ────────────────────────────────────────────────────────────

-- pavucontrol volume scratchpad, from your hyprland.lua:776-782 (replaces the
-- bundled centred 45% window: it opens hidden on special:scratch_volume)
hl.window_rule({
	match = { class = "^(pavucontrol)$" },
	float = true,
	size = "(monitor_w*0.4) (monitor_h*0.9)",
	move = "((monitor_w*2)) ((monitor_h*0.05))",
	workspace = "special:scratch_volume silent",
})

hl.window_rule({ match = { class = "^(chromium)$" }, float = true, animation = "popin" }) -- from your hyprland.lua:786
hl.window_rule({ -- from your hyprland.lua:787-792
	match = { class = "^(thunar)$" },
	float = true,
	animation = "popin",
	opacity = "0.8 0.8",
})
hl.window_rule({ match = { title = "^(update-sys)$" }, float = true }) -- from your hyprland.lua:794

-- pypr dropdown terminal (kitty-dropterm), from your hyprland.lua:800-806.
-- AnoShell's own drop terminal now has SUPER+SHIFT+T; this only matters if
-- pypr still opens kitty-dropterm.
hl.window_rule({
	match = { class = "^(kitty-dropterm)$" },
	float = true,
	workspace = "special:scratch_term silent",
	size = "(monitor_w*0.75) (monitor_h*0.6)",
	move = "((monitor_w*0.12)) (-(monitor_h*2))",
})

-- Windows with no class and no title, from your hyprland.lua:813-818
hl.window_rule({
	match = { class = "^()$", title = "^()" },
	no_blur = true,
	float = true,
	center = true,
})
-- Transparency, from your hyprland.lua:819-822
hl.window_rule({ match = { class = "^(kitty)$" }, opacity = "0.8 0.8" })
hl.window_rule({ match = { class = "^(kitty)$", title = "^(update-sys)$" }, animation = "popin" })
hl.window_rule({ match = { class = "^(VSCodium)$" }, opacity = "0.8 0.8" })
hl.window_rule({ match = { class = "^(VSCode)$" }, opacity = "0.8 0.8" })
-- Rofi, from your hyprland.lua:827-834
hl.window_rule({
	match = { class = "^(Rofi|rofi)$" },
	stay_focused = true,
	rounding = 1,
	dim_around = true,
	float = true,
	center = true,
})

-- from your hyprland.lua:838-842
hl.window_rule({ match = { class = "^(io.missioncenter.MissionCenter)$" }, float = true, opacity = "0.80 0.80" }) -- MissionCenter-Gtk
hl.window_rule({ match = { class = "^(org.pulseaudio.pavucontrol)$" }, float = true, opacity = "0.80 0.70" })
hl.window_rule({ match = { class = "^(vlc)$" }, float = true, size = "640 400" })

-- Transparency, from your hyprland.lua:849-867
hl.window_rule({ match = { class = "^(net.davidotek.pupgui2)$" }, opacity = "0.80 0.80" }) -- ProtonUp-Qt
hl.window_rule({ match = { class = "^(yad)$" }, opacity = "0.80 0.80" }) -- Protontricks-Gtk
hl.window_rule({ match = { class = "^(com.github.tchx84.Flatseal)$" }, opacity = "0.80 0.80" }) -- Flatseal-Gtk
hl.window_rule({ match = { class = "^(hu.kramo.Cartridges)$" }, opacity = "0.80 0.80" }) -- Cartridges-Gtk
hl.window_rule({ match = { class = "^(com.obsproject.Studio)$" }, opacity = "0.80 0.80" }) -- Obs-Qt
hl.window_rule({ match = { class = "^(gnome-boxes)$" }, opacity = "0.80 0.80" }) -- Boxes-Gtk
hl.window_rule({ match = { class = "^(nm-connection-editor|nm-applet)$" }, opacity = "0.80 0.70" })
hl.window_rule({ match = { class = "^(org.freedesktop.impl.portal.desktop.gtk)$" }, opacity = "0.80 0.70" })
hl.window_rule({ match = { class = "^(org.freedesktop.impl.portal.desktop.hyprland)$" }, opacity = "0.80 0.70" })
hl.window_rule({ match = { class = "^([Ss]team)$" }, opacity = "0.70 0.70" })
hl.window_rule({ match = { class = "^(steamwebhelper)$" }, opacity = "0.70 0.70" })
hl.window_rule({ match = { class = "^(zen|firefox)$" }, opacity = "0.90 0.90" })
hl.window_rule({ match = { class = "^(Google-chrome)$" }, opacity = "0.90 0.90" })
hl.window_rule({ match = { class = "^(Brave-browser)$" }, opacity = "0.90 0.90" })
hl.window_rule({ match = { class = "^(code-oss)$" }, opacity = "0.80 0.80" })
hl.window_rule({ match = { class = "^([Cc]ode)$" }, opacity = "0.80 0.80" })
hl.window_rule({ match = { class = "^(code-url-handler)$" }, opacity = "0.80 0.80" })
hl.window_rule({ match = { class = "^(code-insiders-url-handler)$" }, opacity = "0.80 0.80" })

-- Caja properties, from your hyprland.lua:870
hl.window_rule({ match = { class = "^(caja)$", title = "^(.* Properties)$" }, float = true, center = true })

-- Picture-in-picture, from your hyprland.lua:874-877 (on top of the bundled
-- float + pin + 25% size: starts bottom-right and keeps its aspect ratio)
hl.window_rule({ match = { title = "Picture(-| )in(-| )[Pp]icture" }, move = "100%-w-2% 100%-w-3%" })
hl.window_rule({ match = { title = "Picture(-| )in(-| )[Pp]icture" }, keep_aspect_ratio = true })
hl.window_rule({ match = { title = "Picture(-| )in(-| )[Pp]icture" }, float = true })
hl.window_rule({ match = { title = "Picture(-| )in(-| )[Pp]icture" }, pin = true })

-- pavucontrol / yad icon browser 60% x 70%, centred, from your hyprland.lua:887-889
hl.window_rule({ match = { class = "org\\.pulseaudio\\.pavucontrol|yad-icon-browser" }, float = true })
hl.window_rule({ match = { class = "org\\.pulseaudio\\.pavucontrol|yad-icon-browser" }, size = "60% 70%" })
hl.window_rule({ match = { class = "org\\.pulseaudio\\.pavucontrol|yad-icon-browser" }, center = 1 })

-- Dialogs, from your hyprland.lua:896-902
hl.window_rule({ match = { title = "(Select|Open)( a)? (File|Folder)(s)?" }, float = true })
hl.window_rule({ match = { title = "File (Operation|Upload)( Progress)?" }, float = true })
hl.window_rule({ match = { title = ".* Properties" }, float = true })
hl.window_rule({ match = { title = "Export Image as PNG" }, float = true })
hl.window_rule({ match = { title = "GIMP Crash Debug" }, float = true })
hl.window_rule({ match = { title = "Save As" }, float = true })
hl.window_rule({ match = { title = "Library" }, float = true })

-- Screen-sharing indicators out of the way, from your hyprland.lua:905-907
hl.window_rule({ match = { title = "^(Firefox - Sharing Indicator)$" }, workspace = "special silent" })
hl.window_rule({ match = { title = "^(Zen - Sharing Indicator)$" }, workspace = "special silent" })
hl.window_rule({ match = { title = "^(.*is sharing (your screen|a window)\\.)$" }, workspace = "special silent" })

-- Idle inhibit while watching videos, from your hyprland.lua:910-928
hl.window_rule({ match = { class = "^(celluloid|vlc|mpv|.+exe)$" }, idle_inhibit = "focus" })
hl.window_rule({ match = { class = "^(firefox)$", title = "^(.*Youtube.*)$" }, idle_inhibit = "focus" })
hl.window_rule({ match = { class = "^(firefox)$" }, idle_inhibit = "fullscreen" })
hl.window_rule({ match = { class = "^(brave)$", title = "^(.*Youtube.*)$" }, idle_inhibit = "fullscreen" })
hl.window_rule({ match = { class = "^(brave-browser)$", title = "^(.*Youtube.*)$" }, idle_inhibit = "fullscreen" })
hl.window_rule({ match = { class = "^(zen)$", title = "^(.*Youtube.*)$" }, idle_inhibit = "focus" })
hl.window_rule({ match = { class = "^(zen)$" }, idle_inhibit = "fullscreen" })

-- XWayland fixes, from your hyprland.lua:931-941
hl.window_rule({ match = { xwayland = true, float = true }, rounding = 0 })
hl.window_rule({
	match = { class = "^(.*jetbrains.*)$", title = "^(Confirm Exit|Open Project|win424|win201|splash)$" },
	center = true,
})
hl.window_rule({ match = { class = "^(.*jetbrains.*)$", title = "^(splash)$" }, size = "640 400" })
hl.window_rule({ match = { xwayland = true, title = "win[0-9]+" }, no_dim = true })
hl.window_rule({ match = { xwayland = true, title = "win[0-9]+" }, no_shadow = true })
hl.window_rule({ match = { xwayland = true, title = "win[0-9]+" }, rounding = 10 })

-- XWayland video bridge, from your hyprland.lua:944-951
hl.window_rule({
	match = { class = "^(xwaylandvideobridge)$" },
	opacity = "0.0 override 0.0 override",
	no_anim = true,
	no_initial_focus = true,
	max_size = "1 1",
	no_blur = true,
})

-- File pickers, from your hyprland.lua:954-988
hl.window_rule({ match = { class = "Xdg-desktop-portal-gtk" }, center = true, size = "900 600" })
hl.window_rule({ match = { class = "claudia", title = "Open File" }, center = true, size = "900 500", float = true })
hl.window_rule({ match = { class = "Brave-browser", title = "Open Files" }, center = true, size = "900 500" })
hl.window_rule({ match = { class = "^(zen)$", title = "About Zen Browser" }, size = "900 500", float = true, center = true })
hl.window_rule({ match = { class = "xdg-desktop-portal-gtk" }, center = true, float = true, size = "900 600" })
hl.window_rule({
	match = { class = "xdg-desktop-portal-gtk", title = "Save Image File" },
	center = true,
	float = true,
	size = "900 500",
})
hl.window_rule({ match = { class = "engrampa", title = "Extract" }, center = true, float = true })

-- Brave PWAs, from your hyprland.lua:991-997
hl.window_rule({
	match = { class = "Brave-browser", title = "^(Element)|^(Reddit)" },
	center = true,
	float = true,
	size = "(monitor_w*0.9) (monitor_h*0.85)",
})
hl.window_rule({ match = { class = "Brave-browser", title = "^(Outlook)|^(Microsoft)" }, tile = true })

-- Common modals, from your hyprland.lua:1007, 1010, 1011, 1013
hl.window_rule({ match = { title = "^(Open)$" }, float = true })
hl.window_rule({ match = { title = "^(Confirm to replace files)$" }, float = true })
hl.window_rule({ match = { title = "^(File Operation Progress)$" }, float = true })
hl.window_rule({ match = { class = "^(yad)$" }, float = true })

-- albert, from your hyprland.lua:1018-1019
hl.window_rule({ match = { class = "^(albert)$" }, float = true, border_size = 0, stay_focused = true, focus_on_activate = true })
hl.window_rule({ match = { class = "^(albert)$" }, no_blur = true, no_shadow = true })

-- ── Layer rules ─────────────────────────────────────────────────────────────
-- Left out: the quickshell.* rules (AnoShell's bundled config has its own,
-- newer set), and the rules for what AnoShell replaces: waybar, swaync,
-- deadd and `notifications` (1074-1079), wlogout's logout_dialog (1080, 1083),
-- the old no_anim list (1089). rofi (1073) is the same in the bundled config.

-- Non-AnoShell layer surfaces (GTK menus such as nm-applet's, eww, anyrun),
-- from your hyprland.lua:1039, 1045, 1053, 1068 with quickshell and waybar
-- taken out of your LAYER_NAMESPACES.
hl.layer_rule({ match = { namespace = "^(eww-.+|bar|system-menu|anyrun|gtk-layer-shell|lockscreen)$" }, blur = true, ignore_alpha = 0.0 })
hl.layer_rule({ match = { namespace = "^(gtk-layer-shell)$" }, ignore_alpha = 0.2 }) -- transparent padding would halo at 0
hl.layer_rule({ match = { namespace = "^(eww-.+|bar|system-menu|anyrun|gtk-layer-shell|lockscreen)$" }, blur_popups = true })
hl.layer_rule({ match = { namespace = "^(bar|gtk-layer-shell)$" }, xray = true })

-- Fade out, from your hyprland.lua:1082, 1084
hl.layer_rule({ match = { namespace = "hyprpicker" }, animation = "fade" }) -- colour picker
hl.layer_rule({ match = { namespace = "selection" }, animation = "fade" }) -- slurp

-- A layer-shell launcher named `launcher`, from your hyprland.lua:1091-1092
hl.layer_rule({ match = { namespace = "launcher" }, animation = "popin 80%" })
hl.layer_rule({ match = { namespace = "launcher" }, blur = true })

-- vicinae, from your hyprland.lua:1096-1108
hl.layer_rule({
	name = "vicinae-blur",
	match = { namespace = "vicinae" },
	blur = true,
	ignore_alpha = 0,
})
hl.layer_rule({
	name = "vicinae-no-animation",
	match = { namespace = "vicinae" },
	no_anim = true,
})
