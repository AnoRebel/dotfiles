#!/usr/bin/env bash
# Stage 2: run as your user after the first start of the new PC (or on any Arch PC).
# Installs the apps, dotfiles, desktop and services. Safe to run again: finished steps are
# skipped, and one app failing doesn't stop the rest.
#   ./setup.sh             everything not done yet
#   ./setup.sh STEP...     only these steps, even if already done
#   ./setup.sh --list      the steps, and which are done
#   ./setup.sh --check     check that every package still exists; installs nothing
set -uo pipefail
source "$(dirname "$(readlink -f "$0")")/lib.sh"
load_settings
STEPS=(system packages aurhelper dotfiles desktop aur flatpak appimages fonts dev editors etc services themes anoshell)
STATE=${XDG_STATE_HOME:-$HOME/.local/state}/arch-install
mkdir -p "$STATE"
LOG=$STATE/setup.log; FAILED=$STATE/failed.txt
export PATH="$HOME/.local/bin:$HOME/.local/share/mise/shims:$HOME/.cargo/bin:$HOME/.bun/bin:$HOME/.nub/bin:$PATH"

failed() { warn "failed: $*"; echo "$CURRENT: $*" >> "$FAILED"; STEP_FAILED=1; }
try() { local i; for i in 1 2 3; do "$@" && return; sleep $((i * 3)); done; return 1; }   # slow connections
enabled() { [[ $1 == yes ]] || { info "turned off in settings.conf"; return 1; }; }
fetch_run() { # URL args...: run an installer only once it has downloaded completely
    local f u=$1 rc; shift; f=$(mktemp)
    try curl -fsSL "$u" -o "$f" && bash "$f" "$@"; rc=$?; rm -f "$f"; return $rc
}

hardware_lists() {
    local g
    for g in $(gpus); do [[ -f $HERE/lists/hw-$g.txt ]] && echo "hw-$g.txt"; done
    is_laptop && echo hw-laptop.txt
}
# hardware lists mix both sources, so split by what the official repositories have
official() { list "$@" | grep -Fxf <(pacman -Slq); }
unofficial() { list "$@" | grep -vFxf <(pacman -Slq; pacman -Sgq); }

pac() { sudo pacman -S --needed --noconfirm "$@"; }
install_official() { # all at once; if that fails, one by one so a single bad package doesn't block the rest
    (($#)) || return 0
    try pac "$@" && return
    warn "installing them one at a time instead"
    local p; for p; do pacman -Qq "$p" >/dev/null 2>&1 || pac "$p" || failed "$p"; done
}
install_aur() {
    local p n=0
    for p; do
        n=$((n + 1)); pacman -Qq "$p" >/dev/null 2>&1 && continue
        info "[$n/$#] $p"
        yay -S --needed --noconfirm --answerdiff None --answerclean None --removemake "$p" || failed "$p"
    done
}

step_system() { # update, mirrors, 32-bit packages
    sudo sed -i '/^#\[multilib\]/,/^#Include/s/^#//; s/^#\?ParallelDownloads.*/ParallelDownloads = 5/' /etc/pacman.conf
    try sudo pacman -Syu --noconfirm || failed "system update"
    pac git curl jq base-devel "${KERNELS[@]/%/-headers}" || failed "basic tools"
    # some old configs have /home/ano written in them; this makes those paths work for any name
    [[ $HOME == /home/ano || -e /home/ano ]] || sudo ln -s "$HOME" /home/ano
}

step_packages() {
    enabled "$APPS_PACMAN" || return 0
    local -a want; mapfile -t want < <(list pacman.txt pacman-extra.txt | grep -Fxf <(pacman -Slq; pacman -Sgq) | grep -vx informant)
    # shellcheck disable=SC2046
    install_official "${want[@]}" $(official $(hardware_lists))
    local gone; gone=$(unofficial pacman.txt pacman-extra.txt | xargs)
    [[ -z $gone ]] || failed "no longer in the official repositories: $gone"
    # last: informant stops pacman while there is unread Arch news
    in_list informant "${SKIP[@]}" || { pac informant && sudo informant read --all >/dev/null; } || failed informant
}

step_aurhelper() {
    has yay && return
    local d; d=$(mktemp -d)
    try git clone -q --depth 1 https://aur.archlinux.org/yay-bin.git "$d" && (cd "$d" && makepkg -si --noconfirm) || failed yay
    rm -rf "$d"
}

step_dotfiles() {
    pac chezmoi age zsh git || { failed "chezmoi"; return; }
    local key=$HOME/.config/chezmoi/key-pq.txt; local -a skip=()
    if [[ ! -f $key ]]; then
        [[ -n $AGE_KEY || ! -t 0 ]] || read -rp "    Path to key-pq.txt (Enter to continue without your secrets): " AGE_KEY
        if [[ -n $AGE_KEY && -f $AGE_KEY ]]; then mkdir -p "${key%/*}"; install -m600 "$AGE_KEY" "$key"; fi
    fi
    if [[ ! -f $key ]]; then
        skip=(--exclude encrypted)
        failed "no age key: SSH key, tokens and the encrypted app settings were left out. Put it at $key, then: ./setup.sh dotfiles"
    fi
    if [[ -d $HOME/.local/share/chezmoi/.git ]]; then try chezmoi git -- pull -q --ff-only || warn "couldn't update the dotfiles; using the ones here"
    else try chezmoi init "$DOTFILES" || { failed "downloading the dotfiles"; return; }; fi
    # anything already here that would be replaced is kept
    local old; old=$STATE/replaced-$(date +%Y%m%d-%H%M%S).tar.gz
    chezmoi status "${skip[@]}" 2>/dev/null | awk '$1 != "R" {print substr($0, 4)}' | while read -r f; do [[ -f $HOME/$f ]] && echo "$f"; done > "$STATE/replaced.list"
    [[ ! -s $STATE/replaced.list ]] || { tar czf "$old" -C "$HOME" -T "$STATE/replaced.list" && info "previous versions saved in $old"; }
    chezmoi init && try chezmoi apply --force "${skip[@]}" || failed "chezmoi apply"
    [[ $(getent passwd "$USER" | cut -d: -f7) == */zsh ]] || sudo chsh -s /usr/bin/zsh "$USER"
}

step_desktop() {
    local d; local -a p=(sddm quickshell pipewire pipewire-pulse wireplumber xdg-desktop-portal xdg-desktop-portal-gtk kitty)
    for d in "${DESKTOPS[@]}"; do
        case $d in
        hyprland) p+=(hyprland hyprpm hypridle hyprpolkitagent xdg-desktop-portal-hyprland cmake meson cpio) ;;
        niri) p+=(niri xwayland-satellite xdg-desktop-portal-gnome) ;;
        sway) p+=(sway xdg-desktop-portal-wlr) ;;
        mango) p+=(mangowm xdg-desktop-portal-wlr) ;;
        labwc) p+=(labwc xdg-desktop-portal-wlr) ;;
        umbriel) p+=(umbriel xdg-desktop-portal-umbriel) ;;
        esac
    done
    install_official "${p[@]}"
}

step_aur() {
    enabled "$APPS_AUR" || return 0
    has yay || { failed "yay is missing"; return; }
    # shellcheck disable=SC2046
    install_aur $(list aur.txt aur-extra.txt) $(unofficial $(hardware_lists))
}

step_flatpak() {
    enabled "$APPS_FLATPAK" || return 0
    pac flatpak || { failed flatpak; return; }
    try sudo flatpak remote-add --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo || failed flathub
    local a; for a in $(list flatpak.txt); do try sudo flatpak install -y --noninteractive --or-update flathub "$a" || failed "$a"; done
}

step_appimages() {
    enabled "$APPS_APPIMAGE" || return 0
    pac fuse2 jq || failed fuse2
    mkdir -p "$HOME/Applications"
    local name repo want url
    while read -r name repo want _; do
        [[ -z $name || $name == \#* ]] || in_list "$name" "${SKIP[@]}" && continue
        [[ ! -e $HOME/Applications/$name.AppImage ]] || continue
        info "$name"
        # newest release that has a matching file: some projects publish other things in between
        url=$(try curl -fsSL "https://api.github.com/repos/$repo/releases?per_page=20" | jq -r --arg want "$want" \
            '[.[] | .assets[] | select((.name | test($want)) and (.name | test("arm64|aarch64") | not))][0].browser_download_url // empty')
        if [[ -n $url ]] && try curl -fL# -C - -o "$HOME/Applications/.$name.part" "$url"; then
            chmod +x "$HOME/Applications/.$name.part"; mv "$HOME/Applications/.$name.part" "$HOME/Applications/$name.AppImage"
        else failed "$name (https://github.com/$repo/releases)"; fi
    done < "$HERE/lists/appimages.txt"
}

step_fonts() {
    enabled "$APPS_FONTS" || return 0
    has getnf || install_aur getnf
    local f; for f in $(list fonts.txt); do
        [[ -d $HOME/.local/share/fonts/$f ]] || try getnf -i "$f" || failed "$f"
    done
    fc-cache -f
}

step_dev() {
    enabled "$APPS_DEV" || return 0
    local p
    has mise || fetch_run https://mise.run || failed mise
    has uv || fetch_run https://astral.sh/uv/install.sh || failed uv
    has rustup || fetch_run https://sh.rustup.rs -y --no-modify-path || failed rustup
    has bun || fetch_run https://bun.sh/install || failed bun
    has nub || fetch_run https://nubjs.com/install.sh || failed nub
    # node, go, neovim, elixir, ... from ~/.config/mise/config.toml
    try mise install --yes || failed "mise install"
    for p in $(list uv.txt); do try uv tool install -q "$p" || failed "uv: $p"; done
    for p in $(list npm.txt); do try mise exec -- npm install -g --silent "$p" || failed "npm: $p"; done
    for p in $(list go.txt); do try mise exec -- go install "$p@latest" || failed "go: $p"; done
    mise reshim
    chezmoi apply --force ~/.zshrc ~/.zshenv ~/.bashrc ~/.profile 2>/dev/null   # undo lines the installers add
}

step_editors() {
    enabled "$APPS_EDITORS" || return 0
    has claude || fetch_run https://claude.ai/install.sh || failed "Claude Code"
    # AI skills: one set in ~/.agents/skills for every tool. skillshare fetches the ones from GitHub
    has skillshare || fetch_run https://raw.githubusercontent.com/runkids/skillshare/main/install.sh || failed skillshare
    ! has skillshare || { try skillshare install && skillshare sync; } || failed "AI skills (run: skillshare install && skillshare sync)"
    has avim || fetch_run https://raw.githubusercontent.com/AnoRebel/AnoNvim/main/.install/installer.sh || failed AnoNvim
    if ! has hx && has cargo; then   # Helix with Steel plugins, built from source
        { [[ -d $HOME/helix ]] || try git clone -q https://github.com/mattwparas/helix.git "$HOME/helix"; } \
            && (cd "$HOME/helix" && cargo xtask steel) && rm -rf "$HOME/helix/target" || failed "Helix with plugins"
        mkdir -p "$HOME/.config/helix"; [[ -e $HOME/.config/helix/runtime ]] || ln -s "$HOME/helix/runtime" "$HOME/.config/helix/runtime"
    fi
}

step_etc() { # system settings: keyboard, crash restarts, DNS, scrubs, ollama, nix
    local f to new
    while read -r f; do
        to=/etc/${f#"$HERE/etc/"}; new=$(sed "s/@USERNAME@/$USER/g" "$f")
        [[ $(sudo cat "$to" 2>/dev/null) != "$new" ]] || continue
        # keep the original, but not a copy of our own earlier version
        if sudo test -e "$to" && ! sudo test -e "$to.before-install"; then sudo cp -a "$to" "$to.before-install"; fi
        sudo install -Dm644 /dev/stdin "$to" <<<"$new"
        info "$to"
    done < <(find "$HERE/etc" -type f)
    # find printers and other devices on the network by name
    grep -q mdns /etc/nsswitch.conf || sudo sed -i '/^hosts:/s/\(mymachines \)\?resolve/mymachines mdns_minimal [NOTFOUND=return] resolve/' /etc/nsswitch.conf
    # unlock the password store when you log in, and keep it in step with your password
    if [[ -e /usr/lib/security/pam_oo7.so && -f /etc/pam.d/sddm ]]; then
        sudo grep -q pam_oo7 /etc/pam.d/sddm || printf 'auth        optional    pam_oo7.so\nsession     optional    pam_oo7.so              auto_start\n' | sudo tee -a /etc/pam.d/sddm >/dev/null
        sudo grep -q pam_oo7 /etc/pam.d/passwd || echo 'password  optional  pam_oo7.so' | sudo tee -a /etc/pam.d/passwd >/dev/null
    fi
    sudo systemctl daemon-reload; sudo udevadm control --reload; sudo sysctl -q --system
}

step_services() {
    local g u
    for g in wireshark ollama adbusers libvirt docker video optical lp kvm input disk wheel informant; do
        getent group "$g" >/dev/null && sudo gpasswd -a "$USER" "$g" >/dev/null
    done
    # two clocks would fight; chrony replaces the one from stage 1
    systemctl cat chronyd.service >/dev/null 2>&1 && sudo systemctl disable --now systemd-timesyncd.service 2>/dev/null
    ! has netbird || systemctl cat netbird.service >/dev/null 2>&1 || sudo netbird service install || failed "netbird service"
    for u in $(list services.txt) btrfs-scrub@-.timer; do
        systemctl cat "$u" >/dev/null 2>&1 || { info "not here: $u"; continue; }
        sudo systemctl enable -q "$u" || failed "$u"
    done
    for u in $(list user-services.txt); do
        systemctl --user cat "$u" >/dev/null 2>&1 || { info "not here: $u"; continue; }
        systemctl --user enable -q "$u" || failed "$u"
    done
}

step_themes() { # login screen, boot screen, boot menu
    dconf load /org/gnome/desktop/interface/ < "$HERE/desktop-look.dconf" || warn "couldn't set the theme, font and cursor"
    if [[ -n $SDDM_THEME ]]; then
        local q=/opt/ano/qylock t
        [[ -d $q ]] || { sudo install -d -o "$USER" -g "$USER" /opt/ano; try git clone -q --depth 1 https://github.com/Darkkal44/qylock.git $q; }
        t=$(find $q/themes -type d -name "$SDDM_THEME" -exec test -e '{}/metadata.desktop' \; -print -quit 2>/dev/null)
        if [[ -n $t ]]; then
            sudo mkdir -p /usr/share/sddm/themes /etc/sddm.conf.d
            sudo cp -a "$t" /usr/share/sddm/themes/; sudo chown -R root: "/usr/share/sddm/themes/$SDDM_THEME"
            printf '[Theme]\nCurrent=%s\n' "$SDDM_THEME" | sudo tee /etc/sddm.conf.d/theme.conf >/dev/null
        else failed "login theme $SDDM_THEME"; fi
    fi
    local boot=arch-slider-and-glow
    [[ ! -d /usr/share/plymouth/themes/$boot ]] || sudo plymouth-set-default-theme -R $boot || failed "boot screen"
    local g=/usr/share/grub/themes/breeze/theme.txt
    if [[ $GRUB_THEME == crt-amber ]]; then
        g=/boot/grub/themes/crt-amber/theme.txt
        sudo test -f $g || try sudo git clone -q --depth 1 https://github.com/aidan-gibson/CRT-Amber-GRUB-Theme-4k.git /boot/grub/themes/crt-amber || failed "boot menu theme"
    fi
    if sudo test -f "$g" && [[ -f /etc/default/grub ]]; then
        sudo sed -i '/^#\?GRUB_THEME=/d' /etc/default/grub; echo "GRUB_THEME=\"$g\"" | sudo tee -a /etc/default/grub >/dev/null
        sudo grub-mkconfig -o /boot/grub/grub.cfg || failed "boot menu"
    fi
}

step_anoshell() {
    enabled "$ANOSHELL" || return 0
    local d; local -a a=(--yes --recommended --channel "$ANOSHELL_CHANNEL")
    for d in "${DESKTOPS[@]}"; do a+=(--compositor "$d"); done
    fetch_run https://anoshell.anorebel.net/i "${a[@]}" || { failed AnoShell; return; }
    has anos && { anos doctor || warn "anos doctor found something to look at"; }
}

check() { # does everything in the lists still exist?
    local -a aur; local got f
    say "Official packages"; got=$(unofficial pacman.txt pacman-extra.txt | xargs); info "${got:+gone: $got}${got:-all found}"
    say "AUR packages"
    mapfile -t aur < <(list aur.txt aur-extra.txt; unofficial hw-*.txt 2>/dev/null)
    got=$(try curl -fsS --compressed "https://aur.archlinux.org/rpc/v5/info" $(printf -- '--data-urlencode arg[]=%s ' "${aur[@]}") | jq -r '.results[].Name') || die "couldn't reach the AUR"
    f=$(printf '%s\n' "${aur[@]}" | grep -vFxf <(echo "$got") | xargs); info "${f:-all found}"
}

case ${1-} in
--list) for s in "${STEPS[@]}"; do printf '%-10s %s\n' "$s" "$([[ -e $STATE/$s.done ]] && echo done)"; done; exit ;;
--check) check; exit ;;
-*) sed -n '2,9s/^# \{0,1\}//p' "$0"; exit 2 ;;
esac
((EUID != 0)) || die "run this as your user, not root"
only=("$@")
for s in "${only[@]}"; do in_list "$s" "${STEPS[@]}" || die "no step called $s. Steps: ${STEPS[*]}"; done
curl -sfo /dev/null -m 30 https://archlinux.org || die "no internet. For Wi-Fi run: nmtui"
sudo -v || die "needs sudo"
while sleep 50; do sudo -n true 2>/dev/null || exit; done & keep=$!
trap 'kill $keep 2>/dev/null' EXIT
exec > >(tee -a "$LOG") 2>&1

: > "$FAILED"
for CURRENT in "${only[@]:-${STEPS[@]}}"; do
    ((${#only[@]})) || [[ ! -e $STATE/$CURRENT.done ]] || continue
    say "$CURRENT ($(date +%H:%M))"
    STEP_FAILED=
    "step_$CURRENT"
    [[ -n $STEP_FAILED ]] || touch "$STATE/$CURRENT.done"
done

if [[ -s $FAILED ]]; then
    say "Finished, except for:"; sed 's/^/    /' "$FAILED"
    info "Run ./setup.sh again to retry these. Log: $LOG"
else say "All done"; fi
info "Things only you can do (sign-ins, fingerprint, ...) are in lists/manual.txt"
info "Restart to use the desktop."
