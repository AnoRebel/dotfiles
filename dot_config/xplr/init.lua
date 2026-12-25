-- Only what differs from xplr's defaults (/usr/share/xplr/examples/init.lua)
version = "1.0.0"
local xplr = xplr

xplr.config.general.enable_mouse = true

-- Preview pane: text files, folder contents, or the file's details
-- (from "Text preview pane" in xplr's docs, with folders and non-English text added)
local function read(path, height)
	local f = io.open(path)
	if not f then
		return nil
	end
	local lines = {}
	for line in f:lines() do
		if line:find("[%z\1-\8\14-\26\28-\31]") then -- binary
			f:close()
			return nil
		end
		lines[#lines + 1] = line:sub(1, 500)
		if #lines >= height then
			break
		end
	end
	f:close()
	return table.concat(lines, "\n")
end

local function list(path, height)
	local names = {}
	for i, n in ipairs(xplr.util.explore(path)) do
		if i > height then
			break
		end
		names[i] = n.relative_path .. (n.is_dir and "/" or "")
	end
	return #names > 0 and table.concat(names, "\n") or "(empty)"
end

xplr.fn.custom.preview = function(ctx)
	local n = ctx.app.focused_node
	n = n and (n.canonical or n)
	if not n then
		return { CustomParagraph = { ui = {}, body = "" } }
	end
	local path, h = n.absolute_path, ctx.layout_size.height
	local body = n.is_dir and list(path, h) or n.is_file and read(path, h)
	return {
		CustomParagraph = {
			ui = { title = { format = " " .. path .. " " } },
			body = body or xplr.util.to_yaml(xplr.util.node(path)),
		},
	}
end

xplr.config.layouts.builtin.default = xplr.util.layout_replace(xplr.config.layouts.builtin.default, "Table", {
	Horizontal = {
		config = { constraints = { { Percentage = 60 }, { Percentage = 40 } } },
		splits = { "Table", { Dynamic = "custom.preview" } },
	},
})

-- d t: move to the trash (d d deletes for good)
xplr.config.modes.builtin.delete.key_bindings.on_key.t = {
	help = "trash",
	messages = {
		{ BashExecSilently0 = [===[
			while IFS= read -r -d '' p; do
				if trash-put -- "$p"; then "$XPLR" -m 'LogSuccess: %q' "Trashed $p"
				else "$XPLR" -m 'LogError: %q' "Couldn't trash $p"; fi
			done < "${XPLR_PIPE_RESULT_OUT:?}"
			"$XPLR" -m ExplorePwdAsync
		]===] },
		"PopMode",
	},
}

-- Z: jump with zoxide
xplr.config.modes.builtin.default.key_bindings.on_key.Z = {
	help = "zoxide jump",
	messages = {
		{ BashExec0 = [===[ p=$(zoxide query -i) && "$XPLR" -m 'ChangeDirectory: %q' "$p" ]===] },
		"PopMode",
	},
}
