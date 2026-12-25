local utils = require("mp.utils")
require("mp.options")

options = {}
options.down_dir = ""
options.sub_language = "eng"
options.subselect_path = utils.join_path(mp.get_script_directory(), "subselect.py")
options.providers_auth = "{}"
options.python_path = ""

if package.config:sub(1, 1) == "/" then
	ops = "unix"
else
	ops = "win"
end

function fixsub(path)
	f = io.open(path, "r")
	if f == nil then
		return
	end
	content = f:read("*all")
	f:close()
	write = false
	content = content:gsub("%s*%-%->%s*", function(w)
		if w:len() < 5 then
			write = true
			return " --> "
		end
	end, 1)
	if not write then
		return
	end
	f = io.open(path, "w")
	f:write(content)
	f:flush()
	f:close()
end

function set_down_dir(options)
	local ddir = options.down_dir
	if ddir == "" then
		if mp.get_property_native("path", ""):find("://") ~= nil then
			if ops == "win" then
				ddir = utils.join_path(os.getenv("USERPROFILE"), "Downloads")
			else
				ddir = os.getenv("HOME")
			end
		else
			ddir = utils.split_path(mp.get_property_native("path", ""))
			if ops == "win" then
				if ddir:find("^%a:") == nil then
					ddir = utils.join_path(os.getenv("USERPROFILE"), "Downloads")
				end
			else
				if ddir:find("^/") == nil then
					ddir = os.getenv("HOME")
				end
			end
		end
	end
	return ddir
end

local function has_subliminal(path)
	local ret = mp.command_native({
		name = "subprocess",
		args = { path, "-c", "import subliminal" },
		capture_stdout = true,
		capture_stderr = true,
	})
	return ret ~= nil and ret.status == 0
end

-- subliminal lives in its own venv; fall back to any python that has it
function get_python_binary()
	local candidates = {}
	if options.python_path ~= "" then
		candidates[#candidates + 1] = options.python_path
	end
	candidates[#candidates + 1] = mp.command_native({ "expand-path", "~/.local/share/mpv/subselect-venv/bin/python" })
	candidates[#candidates + 1] = "python3"
	candidates[#candidates + 1] = "python"
	for _, path in ipairs(candidates) do
		if path and path ~= "" and has_subliminal(path) then
			return path
		end
	end
	return nil
end

read_options(options)

function search_subs()
	local ddir = set_down_dir(options)
	video = mp.get_property_native("filename/no-ext", "")
	local python = get_python_binary()
	if python == nil then
		mp.osd_message("Subtitle search: no python with subliminal found (see script-opts/subselect.conf)", 6)
		return
	end
	mp.osd_message("Searching subtitles...", 3)
	local ret = mp.command_native({
		name = "subprocess",
		args = {
			python,
			options.subselect_path,
			video,
			ddir,
			options.sub_language,
			options.providers_auth,
		},
		capture_stdout = true,
		capture_stderr = true,
	})
	local name = (ret.stdout or ""):gsub("%s+$", "")
	if name ~= "" then
		mp.osd_message("loading subtitle: " .. name)
		subtitle_path = utils.join_path(ddir, name)
		fixsub(subtitle_path)
		mp.commandv("sub-add", subtitle_path, "select")
	elseif ret.status ~= 0 then
		local err = (ret.stderr or ""):gsub("%s+$", "")
		mp.osd_message("Subtitle search failed: " .. (err ~= "" and err:match("([^\n]+)$") or "unknown error"), 6)
	end
end

mp.add_key_binding("alt+u", "subselect", search_subs)
