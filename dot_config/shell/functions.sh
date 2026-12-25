# shellcheck shell=bash
# Functions shared by zsh and bash. nushell has its own in ~/.config/nushell/scripts.

function nvims() {
  configs=("default" "AstroNvim" "LazyVim" "NormalNvim" "NvIDE")
  config=$(printf "%s\n" "${configs[@]}" | fzf --prompt=" Neovim Config  " --height=50% --layout=reverse --border --exit-0)
  [[ -z $config ]] && echo "Nothing selected" && return 0
  [[ $config == "default" ]] && config=""
  NVIM_APPNAME=$config nvim "$@"
}

mdr() { pandoc "$1" | lynx -stdin; }

rga-fzf() {
  RG_PREFIX="rga --files-with-matches"
  local file
  file="$(FZF_DEFAULT_COMMAND="$RG_PREFIX '$1'" fzf --sort --preview="[[ ! -z {} ]] && rga --pretty --context 5 {q} {}" --phony -q "$1" --bind "change:reload:$RG_PREFIX {q}" --preview-window="70%:wrap")" &&
  echo "opening $file" && xdg-open "$file"
}

# # ex - archive extractor
# # usage: ex <file>
ex ()
{
  if [ -f "$1" ] ; then
    case "$1" in
      *.tar.bz2)   tar xjf "$1" ;;
      *.tar.gz)    tar xzf "$1" ;;
      *.bz2)       bunzip2 "$1" ;;
      *.rar)       unrar x "$1" ;;
      *.gz)        gunzip "$1" ;;
      *.tar)       tar xf "$1" ;;
      *.tbz2)      tar xjf "$1" ;;
      *.tgz)       tar xzf "$1" ;;
      *.zip)       unzip "$1" ;;
      *.Z)         uncompress "$1" ;;
      *.7z)        7z x "$1" ;;
      *)           echo "'$1' cannot be extracted via ex()" ;;
    esac
  else
    echo "'$1' is not a valid file"
  fi
}

function yz() {
	local tmp="$(mktemp -t "yazi-cwd.XXXXXX")" cwd
	yazi "$@" --cwd-file="$tmp"
	if cwd="$(command cat -- "$tmp")" && [ -n "$cwd" ] && [ "$cwd" != "$PWD" ]; then
		builtin cd -- "$cwd"
	fi
	rm -f -- "$tmp"
}

function mkcd() {
	command mkdir -p "$1" && cd "$1"
}

# oh-my-zsh git helpers that the shared aliases call, for bash (and nushell through bash).
git_current_branch() { git symbolic-ref --quiet --short HEAD 2>/dev/null || git rev-parse --short HEAD 2>/dev/null; }
_first_branch() { # fallback ref... -> short name of the first that exists
    local fallback=$1 r; shift
    for r; do git show-ref -q --verify "$r" && { echo "${r##*/}"; return; }; done
    echo "$fallback"
}
git_main_branch() {
    local p b refs=()
    for p in heads remotes/origin remotes/upstream; do
        for b in main trunk mainline default stable master; do refs+=("refs/$p/$b"); done
    done
    _first_branch master "${refs[@]}"
}
git_develop_branch() { _first_branch develop refs/heads/dev refs/heads/devel refs/heads/develop refs/heads/development; }
