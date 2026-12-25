-- Shows the size of the current folder in the header.
-- Rewritten for yazi 26.9 from https://gitee.com/DreamMaoMao/current-size.yazi

local save = ya.sync(function(st, cwd, size)
	if tostring(cx.active.current.cwd) == cwd then
		st.size = size
		ui.render()
	end
end)

local function setup(st, opts)
	local ignore = {}
	for _, p in ipairs(opts and opts.equal_ignore or {}) do
		ignore[(p:gsub("^~", os.getenv("HOME")))] = true
	end

	local function update()
		local cwd = cx.active.current.cwd
		st.size = nil
		if cwd.scheme.is_virtual or ignore[tostring(cwd)] then
			return
		end
		ya.emit("plugin", { "current-size", ya.quote(tostring(cwd)) })
	end

	Header:children_add(function()
		return st.size and ui.Line(" [" .. st.size .. "]"):fg("#ced333") or ""
	end, 1500, Header.LEFT)

	for _, event in ipairs({ "cd", "tab", "trash", "delete" }) do
		ps.sub(event, update)
	end
end

local function entry(_, job)
	local cwd = job.args[1]
	-- -x: stay on this disk, so opening a parent of a network mount doesn't hang on it
	local out = Command("du"):arg({ "-shx", "--", cwd }):stderr(Command.NULL):output()
	local size = out and out.stdout:match("^%S+")
	if size then
		save(cwd, size)
	end
end

return { setup = setup, entry = entry }
