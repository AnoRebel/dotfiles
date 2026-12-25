#!/usr/bin/env bash
# Neovim setups that come from GitHub. Only your own changes to them are in these dotfiles;
# this fetches the rest, at the version they were made for. Does nothing once they're there.
# Your main setup, AnoNvim (avim), has its own installer: https://github.com/AnoRebel/AnoNvim
base() { # folder repository commit
    local dir=$HOME/.config/$1 tmp
    [[ ! -d $dir/.git ]] || return 0
    tmp=$(mktemp -d)
    if git clone -q --no-checkout "https://github.com/$2" "$tmp/r" && git -C "$tmp/r" reset -q --soft "$3"; then
        mkdir -p "$dir" && mv "$tmp/r/.git" "$dir/" && git -C "$dir" reset -q --hard
    else
        echo "Couldn't download the $1 Neovim setup. It's tried again at the next chezmoi apply." >&2
    fi
    rm -rf "$tmp"
}
base nvim NvChad/starter e3572e1f5e1c297212c3deeb17b7863139ce663e
base AstroNvim AstroNvim/template 49a7161b776f8bc6c23508819ea1ad4e7b359bee
base LazyVim LazyVim/starter 803bc181d7c0d6d5eeba9274d9be49b287294d99
base NormalNvim NormalNvim/NormalNvim 7ad6040be0efcbcdafe475f669dd184ff57dc5a0
base NvIDE crivotz/nv-ide 63cc94b7c202531c7feb274221d42b097dd658bb
