--[[
    open-file.lua - Linux file/URL picker for mpv, using zenity.

    Replaces the Windows-only open-file.lua from ModernZ's extras.
    Bindings (also used by menu.conf):
        script-binding open_file/open            open files (replace playlist)
        script-binding open_file/append          append files
        script-binding open_file/open_url        type/paste a URL or magnet
        script-binding open_file/open_torrent    open a .torrent file
        script-binding open_file/open_clipboard  play whatever is in the clipboard
        script-binding open_file/add_subtitle    load a subtitle file
        script-binding open_file/add_subtitle_url  load a subtitle from a URL
        script-binding open_file/add_audio       load an audio track
]]

local mp = require "mp"
local utils = require "mp.utils"

local MEDIA_FILTER = "Media | *.mkv *.mp4 *.m4v *.webm *.avi *.mov *.wmv *.flv " ..
    "*.mpg *.mpeg *.ts *.m2ts *.ogv *.3gp *.mp3 *.m4a *.aac *.flac *.opus " ..
    "*.ogg *.oga *.wav *.wma *.mka *.m3u *.m3u8 *.pls *.jpg *.jpeg *.png " ..
    "*.webp *.gif *.avif"
local SUB_FILTER = "Subtitles | *.srt *.ass *.ssa *.sub *.vtt *.smi *.txt"
local AUDIO_FILTER = "Audio | *.mp3 *.m4a *.aac *.flac *.opus *.ogg *.oga *.wav *.wma *.mka"

local function current_dir()
    local path = mp.get_property("path")
    if path and not path:find("://") and not path:find("^magnet:") then
        local dir = utils.split_path(path)
        if dir and dir ~= "" then return dir end
    end
    return mp.get_property("working-directory") or ""
end

local function zenity(args)
    local cmd = { "zenity" }
    for _, arg in ipairs(args) do cmd[#cmd + 1] = arg end
    -- playback_only=false: the dialog must not be killed when playback ends
    local res = mp.command_native({
        name = "subprocess",
        args = cmd,
        playback_only = false,
        capture_stdout = true,
    })
    if not res or res.status ~= 0 then return nil end
    return (res.stdout or ""):gsub("[\r\n]+$", "")
end

local function file_picker(title, filter, multiple)
    local args = {
        "--file-selection",
        "--modal",
        "--title=" .. title,
        "--file-filter=" .. filter,
        "--file-filter=All files | *",
    }
    if multiple then
        args[#args + 1] = "--multiple"
        args[#args + 1] = "--separator=\n"
    end
    local dir = current_dir()
    if dir ~= "" then args[#args + 1] = "--filename=" .. dir end
    return zenity(args)
end

local function load_lines(out, mode)
    local first = true
    for file in out:gmatch("[^\n]+") do
        mp.commandv("loadfile", file, first and mode or "append")
        first = false
    end
end

local function open_files()
    local out = file_picker("Open Media", MEDIA_FILTER, true)
    if out then load_lines(out, "replace") end
end

local function append_files()
    local out = file_picker("Append Media", MEDIA_FILTER, true)
    if out then load_lines(out, "append") end
end

local function open_url()
    local out = zenity({
        "--entry",
        "--modal",
        "--title=Open URL",
        "--text=URL, magnet link or .torrent:",
    })
    if out then
        out = out:gsub("%s+$", "")
        if out ~= "" then mp.commandv("loadfile", out, "replace") end
    end
end

local function open_torrent()
    local out = file_picker("Open Torrent", "Torrents | *.torrent", false)
    if out then mp.commandv("loadfile", out, "replace") end
end

local function open_clipboard()
    -- the clipboard property is only refreshed by this command
    mp.commandv("update-clipboard", "text")
    local text = mp.get_property("clipboard/text")
    if not text then
        mp.osd_message("Clipboard is not available", 3)
        return
    end

    local first = true
    for line in text:gmatch("[^\r\n]+") do
        local entry = line:gsub("^%s+", ""):gsub("%s+$", "")
        if entry ~= "" then
            local is_url = entry:find("^%a[%w+.-]*://") or entry:find("^magnet:")
            if is_url then
                mp.commandv("loadfile", entry, first and "replace" or "append")
                first = false
            else
                local path = mp.command_native({ "expand-path", entry })
                if path and utils.file_info(path) then
                    mp.commandv("loadfile", path, first and "replace" or "append")
                    first = false
                end
            end
        end
    end

    if first then mp.osd_message("Clipboard does not contain a playable path or URL", 3) end
end

local function add_subtitle()
    local out = file_picker("Add Subtitle", SUB_FILTER, false)
    if out then mp.commandv("sub-add", out, "select") end
end

local function add_subtitle_url()
    local out = zenity({
        "--entry",
        "--modal",
        "--title=Add Subtitle from URL",
        "--text=Subtitle URL (http/https):",
    })
    if out then
        out = out:gsub("%s+$", "")
        if out ~= "" then mp.commandv("sub-add", out, "select") end
    end
end

local function add_audio()
    local out = file_picker("Add Audio Track", AUDIO_FILTER, false)
    if out then mp.commandv("audio-add", out, "select") end
end

mp.add_key_binding(nil, "open", open_files)
mp.add_key_binding(nil, "append", append_files)
mp.add_key_binding(nil, "open_url", open_url)
mp.add_key_binding(nil, "open_torrent", open_torrent)
mp.add_key_binding(nil, "open_clipboard", open_clipboard)
mp.add_key_binding(nil, "add_subtitle", add_subtitle)
mp.add_key_binding(nil, "add_subtitle_url", add_subtitle_url)
mp.add_key_binding(nil, "add_audio", add_audio)
