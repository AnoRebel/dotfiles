-- ──────────────────────────────────────────────────────────────────────────────
-- Personal general overrides for Ano + Hyprland.
-- This file is sourced after Ano's defaults, so anything here wins on conflict.
-- ──────────────────────────────────────────────────────────────────────────────

-- Examples (uncomment / adapt):
--
-- hl.config({ general = { border_size = 1, gaps_in = 6 } })

-- ══ Carried over from ~/.config/hypr/hyprland.lua ════════════════════════════
-- Your look wins over AnoShell's defaults. Where the bundled config sets a
-- value your hyprland.lua left alone, it is put back to Hyprland's default
-- (marked "default") so the result looks like your old setup.

-- ── Look: gaps, rounding, blur, shadow, dim ─────────────────────────────────
hl.config({
	general = {
		gaps_in = 3, -- from your hyprland.lua:209 (bundled 4)
		gaps_out = 5, -- from your hyprland.lua:210
		gaps_workspaces = 0, -- default (bundled 50)
	},

	decoration = {
		rounding = 3, -- from your hyprland.lua:236 (bundled 18)
		rounding_power = 2.0, -- default (bundled 2.4)

		blur = { -- from your hyprland.lua:238-246
			enabled = true,
			size = 7,
			passes = 3,
			xray = true,
			brightness = 1.0,
			noise = 0.02,
			popups = true,
			contrast = 0.8916, -- default (bundled 0.89)
			vibrancy = 0.1696, -- default (bundled 0.5)
			vibrancy_darkness = 0.0, -- default (bundled 0.5)
		},

		shadow = { -- from your hyprland.lua:249-261
			enabled = true,
			offset = { 0, 2 },
			range = 4,
			render_power = 3,
			color = "rgba(00000027)",
		},

		dim_inactive = false, -- default (bundled dims inactive windows by 0.05)
		dim_special = 0.2, -- default (bundled 0.07)
	},

	misc = {
		disable_splash_rendering = false, -- from your hyprland.lua:228
	},
})

-- ── Animations (your whole set, hyprland.lua:264-318) ───────────────────────
-- Curves, from your hyprland.lua:272-282
hl.curve("myBezier", { type = "bezier", points = { { 0.10, 0.9 }, { 0.1, 1.05 } } })
hl.curve("best", { type = "bezier", points = { { 0.34, 1.56 }, { 0.64, 1 } } })
hl.curve("wind", { type = "bezier", points = { { 0.05, 0.9 }, { 0.1, 1.05 } } })
hl.curve("winIn", { type = "bezier", points = { { 0.1, 1.1 }, { 0.1, 1.1 } } })
hl.curve("winOut", { type = "bezier", points = { { 0.3, -0.3 }, { 0, 1 } } })
hl.curve("liner", { type = "bezier", points = { { 1, 1 }, { 1, 1 } } })
hl.curve("specialWorkSwitch", { type = "bezier", points = { { 0.05, 0.7 }, { 0.1, 1 } } })
hl.curve("emphasizedAccel", { type = "bezier", points = { { 0.3, 0 }, { 0.8, 0.15 } } })
hl.curve("emphasizedDecel", { type = "bezier", points = { { 0.05, 0.7 }, { 0.1, 1 } } })
hl.curve("standard", { type = "bezier", points = { { 0.2, 0 }, { 0, 1 } } })

-- Animations, from your hyprland.lua:285-316
hl.animation({ leaf = "layersIn", enabled = true, speed = 5, bezier = "emphasizedDecel", style = "popin 93%" })
hl.animation({ leaf = "layersOut", enabled = true, speed = 4, bezier = "emphasizedAccel", style = "popin 94%" })
hl.animation({ leaf = "fadeLayers", enabled = true, speed = 5, bezier = "standard" })
hl.animation({ leaf = "windowsIn", enabled = true, speed = 5, bezier = "emphasizedDecel" })
hl.animation({ leaf = "windowsOut", enabled = true, speed = 3, bezier = "emphasizedAccel" })
hl.animation({ leaf = "windowsMove", enabled = true, speed = 6, bezier = "standard" })
hl.animation({ leaf = "workspaces", enabled = true, speed = 5, bezier = "standard" })
hl.animation({ leaf = "specialWorkspace", enabled = true, speed = 4, bezier = "specialWorkSwitch", style = "slidefadevert 15%" })
hl.animation({ leaf = "fade", enabled = true, speed = 6, bezier = "standard" })
hl.animation({ leaf = "fadeDim", enabled = true, speed = 6, bezier = "standard" })
hl.animation({ leaf = "border", enabled = true, speed = 6, bezier = "standard" })
hl.animation({ leaf = "borderangle", enabled = true, speed = 30, bezier = "liner", style = "loop" })
-- The bundled config sets these child leaves itself, and a child that was set
-- keeps its own values when its parent changes: give them your parent's values
-- (fade → fadeIn/fadeOut, fadeLayers → fadeLayersIn/Out,
-- specialWorkspace → specialWorkspaceIn/Out).
hl.animation({ leaf = "fadeIn", enabled = true, speed = 6, bezier = "standard" })
hl.animation({ leaf = "fadeOut", enabled = true, speed = 6, bezier = "standard" })
hl.animation({ leaf = "fadeLayersIn", enabled = true, speed = 5, bezier = "standard" })
hl.animation({ leaf = "fadeLayersOut", enabled = true, speed = 5, bezier = "standard" })
hl.animation({ leaf = "specialWorkspaceIn", enabled = true, speed = 4, bezier = "specialWorkSwitch", style = "slidefadevert 15%" })
hl.animation({ leaf = "specialWorkspaceOut", enabled = true, speed = 4, bezier = "specialWorkSwitch", style = "slidefadevert 15%" })

-- ── Layouts ─────────────────────────────────────────────────────────────────
hl.config({
	master = {
		new_on_top = false, -- from your hyprland.lua:328
	},
	scrolling = { -- from your hyprland.lua:332-337
		fullscreen_on_one_column = true,
		column_width = 0.6,
		follow_focus = true,
	},
})

-- ── Devices ─────────────────────────────────────────────────────────────────
-- from your hyprland.lua:544-547
hl.device({
	name = "epic mouse V1",
	sensitivity = -0.5,
})

-- ── Touchpad gestures ───────────────────────────────────────────────────────
-- Yours (hyprland.lua:518-533, 709): 3-finger horizontal = workspace swipe,
-- 4-finger left/right = scroll the columns on a scrolling workspace, else
-- move focus. The bundled 3-finger swipe (move window, any direction) and
-- 4-finger horizontal (workspace) would catch those swipes first, so they are
-- unset here. The bundled 3-finger pinch (float) and 4-finger up/down
-- (AnoShell overview) stay.
hl.gesture({ fingers = 3, direction = "swipe", action = "unset" })
hl.gesture({ fingers = 4, direction = "horizontal", action = "unset" })

-- Layout-aware dispatch helper, from your hyprland.lua:500-507 (the shared
-- binds' copy is local to their file).
local function layout_bind(bind_table)
	return function()
		local ws = hl.get_active_special_workspace() or hl.get_active_workspace()
		if not ws then return end
		local msg = bind_table[ws.tiled_layout] or bind_table.default
		if msg then hl.dispatch(msg) end
	end
end

-- from your hyprland.lua:518-533, corrected: "focus l/r" exists only on the
-- scrolling layout (an error elsewhere), and "move +col" scrolled past the last
-- column onto empty space.
-- Reversed: the windows follow your fingers (swipe left = the window on the right).
hl.gesture({
	fingers = 4,
	direction = "right",
	action = layout_bind({
		scrolling = hl.dsp.layout("focus l"),
		default = hl.dsp.focus({ direction = "left" }),
	}),
})
hl.gesture({
	fingers = 4,
	direction = "left",
	action = layout_bind({
		scrolling = hl.dsp.layout("focus r"),
		default = hl.dsp.focus({ direction = "right" }),
	}),
})
-- from your hyprland.lua:709
hl.gesture({ fingers = 3, direction = "horizontal", action = "workspace" })

-- ── Plugins (each guarded: skipped while the plugin isn't loaded) ───────────
-- dynamic_cursors and the hyprgrass settings block are identical in the
-- bundled config; scrolloverview.configure too, except the shadow colour.

-- hyprexpo, from your hyprland.lua:371-386 (bundled: 3 columns, "first 1", no gesture)
if hl.plugin and hl.plugin.hyprexpo then
	hl.config({
		plugin = {
			hyprexpo = {
				columns = 2,
				gap_size = 5,
				bg_col = "rgb(111111)",
				workspace_method = "center current",
				enable_gesture = true, -- laptop touchpad, 4 fingers
			},
		},
	})
end

-- overview, from your hyprland.lua:388-412 (not in the bundled config)
if hl.plugin and hl.plugin.overview then
	hl.config({
		plugin = {
			overview = {
				gapsIn = 3,
				gapsOut = 5,
				onBottom = false,
				panelBorderWidth = 0,
				workspaceMargin = 20,
				workspaceBorderSize = 0,
				centerAligned = true,
				disableGestures = false,
				showEmptyWorkspace = true,
				hideBackgroundLayers = false,
				hideRealLayers = true,
				panelBorderColor = "rgb(cdd6f4)",
				workspaceActiveBorder = "rgb(cdd6f4)",
				workspaceInactiveBorder = "rgba(595959aa)",
			},
		},
	})
end

-- scrolloverview: 3-finger vertical touchpad swipe = overview, from your hyprland.lua:431
if hl.plugin and hl.plugin.scrolloverview then
	hl.plugin.scrolloverview.gesture({ fingers = 3, action = "overview", direction = "vertical" })
end

-- hyprgrass touchscreen binds, from your hyprland.lua:462-469: 4-finger pinch
-- in/out = float / unfloat (no bundled bind on 4 fingers).
if hl.plugin and hl.plugin.hyprgrass then
	hl.plugin.hyprgrass.bind({
		pattern = { kind = "pinch", fingers = 4, direction = "pinchin" },
		action = hl.dsp.window.float({ action = "set" }),
	})
	hl.plugin.hyprgrass.bind({
		pattern = { kind = "pinch", fingers = 4, direction = "pinchout" },
		action = hl.dsp.window.float({ action = "unset" }),
	})
	-- Not active: your 3-finger binds (hyprland.lua:470-489) sit on the same
	-- patterns as the bundled ones (3-finger pinchin = float, pinchout =
	-- fullscreen, 3-finger swipe down = overview on), and hyprgrass has no
	-- unbind, so both would fight. Uncomment if you remove the bundled ones.
	-- hl.plugin.hyprgrass.bind({
	-- 	pattern = { kind = "pinch", fingers = 3, direction = "pinchin" },
	-- 	action = hl.dsp.window.fullscreen({ mode = "fullscreen", action = "set" }),
	-- })
	-- hl.plugin.hyprgrass.bind({
	-- 	pattern = { kind = "pinch", fingers = 3, direction = "pinchout" },
	-- 	action = hl.dsp.window.fullscreen({ mode = "maximized", action = "set" }),
	-- })
	-- if hl.plugin.scrolloverview then
	-- 	hl.plugin.hyprgrass.gesture({
	-- 		pattern = { kind = "swipe", fingers = 3, direction = "vertical" },
	-- 		action = hl.plugin.scrolloverview.overview("toggle"),
	-- 	})
	-- end
end
