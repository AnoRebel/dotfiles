#!/usr/bin/env bash
# Rewrites lists/ from what is installed on this PC now. Run it after installing or
# removing apps, look at `git diff`, and commit. Each line is: name  # what it is
# Lines you add by hand to manual.txt, appimages.txt, fonts.txt and the hw-*.txt lists are kept.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/lists"
names() { sed 's/#.*//' "$@" 2>/dev/null | awk 'NF{print $1}' | sort -u; }
write() { # file, header; rows "name<TAB>description" on stdin
    { echo "# $2"; sort -u | awk -F'\t' '{ if ($2 == "") print $1; else printf "%-34s # %s\n", $1, $2 }'; } > "$1.new"
    # an empty result means the tool failed, not that everything was removed
    if [[ $(wc -l < "$1.new") -gt 1 ]]; then mv "$1.new" "$1"; echo "$1: $(names "$1" | wc -l)"; else rm "$1.new"; echo "$1: nothing found, kept the old list" >&2; fi
}
described() { LC_ALL=C pacman -Qi "$@" | awk -F' : ' '/^Name/{n=$2} /^Description/{print n "\t" $2}'; }

# hardware packages stay in their own lists, so another PC only gets the ones it needs
mapfile -t native < <(comm -23 <(pacman -Qqen | sort) <(names hw-*.txt))
mapfile -t foreign < <(comm -23 <(pacman -Qqem | sort) <(names hw-*.txt) | grep -v -e '-debug$' -e '^twindesk-bin$')   # twindesk isn't in the AUR, see manual.txt
described "${native[@]}" | write pacman.txt "Official Arch packages"
described "${foreign[@]}" | write aur.txt "AUR packages (https://aur.archlinux.org/packages/NAME)"

command -v flatpak >/dev/null && flatpak list --app --columns=application,description | write flatpak.txt "Flatpaks from Flathub (https://flathub.org/apps/NAME)"
if command -v uv >/dev/null; then
    for d in "$(uv tool dir)"/*/; do
        n=$(basename "$d"); m=$(find "$d" -path "*/${n//-/_}-*.dist-info/METADATA" -print -quit 2>/dev/null)
        printf '%s\t%s\n' "$n" "$([[ -n $m ]] && grep -m1 '^Summary: ' "$m" | cut -c10-150)"
    done | write uv.txt "Python command-line tools: uv tool install NAME (https://pypi.org/project/NAME)"
fi
if command -v npm >/dev/null; then
    r=$(npm root -g)
    npm ls -g --depth 0 --json | jq -r '.dependencies | keys[] | select(. != "npm" and . != "corepack")' | while read -r n; do
        printf '%s\t%s\n' "$n" "$(jq -r '.description // "" | gsub("\n"; " ")' "$r/$n/package.json" | cut -c1-120)"
    done | write npm.txt "Node command-line tools: npm install -g NAME (https://www.npmjs.com/package/NAME)"
fi
command -v go >/dev/null && go version -m "$HOME"/go/bin/* 2>/dev/null | awk '$1 == "path" && $2 !~ /^cmd\// {print $2}' | write go.txt "Go tools: go install NAME@latest"
systemctl list-unit-files --state=enabled --no-legend | awk '{print $1}' | grep -v '@\.' | write services.txt "System services to enable"
systemctl --user list-unit-files --state=enabled --no-legend | awk '{print $1}' | grep -v '@\.' | write user-services.txt "User services to enable"
