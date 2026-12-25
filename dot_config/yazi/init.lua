require("git"):setup({ order = 1500 })
require("full-border"):setup({ set = "rounded" })

-- Local plugins, kept in the dotfiles
require("folder-rules"):setup()
require("current-size"):setup({
	equal_ignore = { "~", "/", "/home" }, -- full path match
})

-- Show where symlinks point in the status bar
function Status:name()
	local h = self._current.hovered
	if not h then
		return ""
	end

	local linked = h.link_to and (" -> " .. tostring(h.link_to)) or ""
	return " " .. ui.printable(h.name .. linked)
end
