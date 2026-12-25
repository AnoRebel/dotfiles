local plug = (function()
	if not pcall(require, "plugins/vis-plug") then
		os.execute(
			"git clone --quiet https://github.com/erf/vis-plug "
				.. (os.getenv("XDG_CONFIG_HOME") or os.getenv("HOME") .. "/.config")
				.. "/vis/plugins/vis-plug"
		)
	end
	return require("plugins/vis-plug")
end)()

-- configure plugins in an array of tables with git urls and options
local plugins = {

	-- load a plugin given a repo (https://github.com/ can be omitted and expects a 'init.lua' file)
	{ "erf/vis-cursors" },
	{ "erf/vis-sneak" },
	{ "vis-editorconfig-options" },
	{ "ste1ee-dot/vis-cursormode" },
	-- Fork
	{ "lutobler/vis-commentary" },
	-- OG
	{ "Nomarian/vis-commentary" },
	{ "kupospelov/vis-ctags" },
	{ "peaceant/vis-fzf-mru" },

	-- first parameter is a shorthand for 'url'
	{ url = "https://git.symlinx.net/vis-modal" },
	{ "https://codeberg.org/muhq/vis-lspc" },
	{ "https://repo.or.cz/vis-goto-file.git" },
	{ "https://codeberg.org/muhq/vis-inotify" },
	{ "https://codeberg.org/luxanna/vis-autoclose" },
	{ "https://repo.or.cz/vis-pairs.git" },
	{ "https://repo.or.cz/vis-surround.git" },

	-- specify the lua file to require (or theme to set) and give a ref (commit, branch, tag) to checkout
	-- { 'erf/vis-test', file = 'test', ref = 'some-branch' },

	-- specify an alias to later use to access plugin variables (see example below)
	{ "erf/vis-highlight", alias = "hi" },

	-- configure themes by setting 'theme = true'. The theme 'file' will be set on INIT
	{ "samlwood/vis-gruvbox", theme = true, file = "gruvbox" },
}

-- local plug = require('plugins/vis-plug')

-- require and optionally install plugins on init
plug.init(plugins, true)

require("goto-file")

local inotify = require("plugins/vis-inotify")
inotify.add_recreate_watch("/home/ano/.config/vis/themes/theme.lua", function(msg)
	vis:command("set theme " .. theme) -- reload vis theme
end, "-P")

local modal = require("plugins/vis-modal")

modal.MODES = {
	[vis.modes.NORMAL] = " NORMAL ",
	[vis.modes.INSERT] = " INSERT ",
	[vis.modes.VISUAL] = " VISUAL ",
	[vis.modes.REPLACE] = " REPLACE ",
	[vis.modes.VISUAL_LINE] = " VISUAL_LINE ",
	[vis.modes.OPERATOR_PENDING] = " OPERATOR_PENDING ",
}

modal.STYLES = {
	[vis.modes.NORMAL] = {
		REGULAR = "fore:default,back:yellow",
		INVERTED = "fore:yellow,back:black",
	},
	[vis.modes.INSERT] = {
		REGULAR = "fore:default,back:green",
		INVERTED = "fore:green,back:black",
	},
	[vis.modes.VISUAL] = {
		REGULAR = "fore:default,back:magenta",
		INVERTED = "fore:magenta,back:black",
	},
	[vis.modes.REPLACE] = {
		REGULAR = "fore:default,back:blue",
		INVERTED = "fore:blue,back:black",
	},
	[vis.modes.VISUAL_LINE] = {
		REGULAR = "fore:default,back:magenta",
		INVERTED = "fore:magenta,back:black",
	},
	[vis.modes.OPERATOR_PENDING] = {
		REGULAR = "fore:default,back:blue",
		INVERTED = "fore:blue,back:black",
	},
	UNFOCUSED = {
		REGULAR = "fore:default,back:white",
		INVERTED = "fore:white,back:black",
	},
}

local plugin_vis_mru = require("plugins/fzf-mru")

-- Path to the fzf executable (default: "fzf")
plugin_vis_mru.fzfmru_path = 'grep "^' .. os.getenv("PWD") .. '" | fzf'

-- Arguments passed to fzf (default: "")
plugin_vis_mru.fzfmru_args = "--delimiter / --nth -1" -- Search only by file names

-- File path to file history (default: "$HOME/.mru")
plugin_vis_mru.fzfmru_filepath = "$HOME/.config/vis/.mru"

-- The number of most recently used files kept in history (default: 20)
plugin_vis_mru.fzfmru_history = 10

-- Mapping configuration example (<Space>b)
vis.events.subscribe(vis.events.INIT, function()
	vis:map(vis.modes.NORMAL, " b", ":fzfmru<Enter>")
end)
