#!/usr/bin/env bash
# The two prompt parts Starship has no exact equivalent for, drawn the way the
# Powerlevel10k config (~/.p10k.zsh) draws them. Called from ~/.config/starship.toml.
#   path: first, last and project folders bold; when it is over 80 columns or the line
#         is full, folders are cut from the left to their shortest unique prefix
#   git:  on <host> <branch> ⇣behind⇡ahead *stash action ~conflict +staged !unstaged ?untracked
export LC_ALL=C.UTF-8
e=$'\e[0;'
text="${e}38;5;31m" anchor="${e}1;38;5;39m" short="${e}38;5;103m" plain=$'\e[0m'
clean="${e}38;5;76m" mod="${e}38;5;178m" new="${e}38;5;39m" bad="${e}38;5;196m"

dir() {
    local p=$PWD icon=$'\uf115' prefix='' base='' out='' i seg full cols max len m n s hit
    if [[ $p == "$HOME" ]]; then icon=$'\uf015'; elif [[ $p == "$HOME"/* ]]; then icon=$'\uf07c'; fi
    [[ -w $p ]] || icon=$'\uf023'
    if [[ $p == "$HOME" || $p == "$HOME"/* ]]; then p="~${p#"$HOME"}"; base=${HOME%/*}; else p=${p#/}; prefix=/; fi
    local -a segs show kind; IFS=/ read -ra segs <<<"$p"
    n=${#segs[@]}; full=$base
    for ((i = 0; i < n; i++)); do
        seg=${segs[i]}; [[ $seg == '~' && $i == 0 ]] && full=$HOME || full+=/$seg
        show[i]=$seg kind[i]=text
        if ((i == 0 || i == n - 1)); then kind[i]=anchor; else
            for m in .git .hg .svn .node-version .python-version .go-version .ruby-version .lua-version .java-version \
                .perl-version .php-version .tool-versions .mise.toml .shorten_folder_marker .terraform .bzr .citc CVS \
                Cargo.toml composer.json go.mod package.json stack.yaml; do
                [[ -e $full/$m ]] && { kind[i]=anchor; break; }
            done
        fi
    done
    read -r _ cols < <({ stty size </dev/tty; } 2>/dev/null); ((cols)) || cols=${COLUMNS:-160}
    # 23 = frame, icons and clock. ponytail: "took 5s", jobs and ssh parts aren't counted
    max=$((cols - 23 - $1)); ((max > 80)) && max=80
    len=$((${#prefix} + ${#p})); full=$base
    shopt -s nullglob dotglob
    for ((i = 0; i < n && len > max; i++)); do
        seg=${segs[i]}; local parent=$full
        [[ $seg == '~' && $i == 0 ]] && full=$HOME || full+=/$seg
        [[ ${kind[i]} == text ]] || continue
        for ((s = 1; s < ${#seg}; s++)); do
            hit=("$parent/${seg:0:s}"*/); ((${#hit[@]} == 1)) && break
        done
        ((s < ${#seg})) && { show[i]=${seg:0:s} kind[i]=short; len=$((len - ${#seg} + s)); }
    done
    out="$text$icon $prefix"
    for ((i = 0; i < n; i++)); do ((i)) && out+="$text/"; out+="${!kind[i]}${show[i]}"; done
    printf '%s%s ' "$out" "$plain"
}

git_() {
    local gd line branch='' oid='' up='' ahead=0 behind=0 stash=0 S=0 U=0 N=0 C=0 out icon=$'\uf1d3' url act='' top
    { read -r gd; read -r top; } < <(git rev-parse --absolute-git-dir --show-toplevel 2>/dev/null)
    [[ $top && $top != "$HOME" ]] || return 0
    while IFS= read -r line; do
        case $line in
        '# branch.oid '*) oid=${line#\# branch.oid } ;;
        '# branch.head '*) branch=${line#\# branch.head } ;;
        '# branch.upstream '*) up=${line#\# branch.upstream } ;;
        '# branch.ab '*) read -r _ _ ahead behind <<<"$line"; ahead=${ahead#+} behind=${behind#-} ;;
        '# stash '*) stash=${line#\# stash } ;;
        [12]' '*) [[ ${line:2:1} != . ]] && ((S++)); [[ ${line:3:1} != . ]] && ((U++)) ;;
        'u '*) ((C++)) ;;
        '? '*) ((N++)) ;;
        esac
    done < <(git --no-optional-locks status --porcelain=v2 --branch --show-stash 2>/dev/null)
    url=$(git config --get remote.origin.url 2>/dev/null)
    case $url in *github*) icon=$'\uf113' ;; *gitlab*) icon=$'\uf296' ;; *bitbucket*) icon=$'\ue703' ;; esac
    out="${plain}on $clean$icon "
    if [[ $branch == '(detached)' ]]; then
        local tag; tag=$(git describe --tags --exact-match 2>/dev/null)
        [[ $tag ]] && out+="$plain#$clean$tag" || out+="$plain@$clean${oid:0:8}"
    else
        local b=$branch; ((${#b} > 32)) && b="${b:0:12}…${b: -12}"
        out+=$'\uf126'" $b"
        up=${up#*/}; [[ $up && $up != "$branch" ]] && out+="$plain:$clean$up"
    fi
    [[ $oid != '(initial)' && " $(git log -1 --format=%s 2>/dev/null) " =~ [^[:alnum:]](wip|WIP)[^[:alnum:]] ]] && out+=" ${mod}wip"
    ((ahead || behind)) && out+=" $clean"
    ((behind)) && out+="⇣$behind"
    ((ahead)) && out+="⇡$ahead"
    ((stash)) && out+=" $clean*$stash"
    if [[ -d $gd/rebase-merge || -d $gd/rebase-apply ]]; then act=rebase
    elif [[ -f $gd/MERGE_HEAD ]]; then act=merge
    elif [[ -f $gd/CHERRY_PICK_HEAD ]]; then act=cherry
    elif [[ -f $gd/REVERT_HEAD ]]; then act=revert
    elif [[ -f $gd/BISECT_LOG ]]; then act=bisect; fi
    [[ $act ]] && out+=" $bad$act"
    ((C)) && out+=" $bad~$C"
    ((S)) && out+=" $mod+$S"
    ((U)) && out+=" $mod!$U"
    ((N)) && out+=" $new?$N"
    printf '%s%s ' "$out" "$plain"
}

g=$(git_)
bare=$g; for k in "$plain" "$clean" "$mod" "$new" "$bad"; do bare=${bare//"$k"/}; done
dir ${#bare}
printf '%s' "$g"
