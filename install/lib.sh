# shellcheck shell=bash
# Shared by install.sh and setup.sh.
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
say()  { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
info() { printf '    %s\n' "$*"; }
warn() { printf '\033[1;33m    ! %s\033[0m\n' "$*" >&2; }
die()  { printf '\033[1;31mStopped: %s\033[0m\n' "$*" >&2; exit 1; }
has()  { command -v "$1" >/dev/null 2>&1; }
in_list() { local x=$1 i; shift; for i; do [[ $i == "$x" ]] && return; done; return 1; }

# names from lists/FILE..., without comments or anything in SKIP
list() {
    local f n
    for f; do
        while read -r n _; do [[ -z $n || $n == \#* ]] || in_list "$n" "${SKIP[@]}" || echo "$n"; done < "$HERE/lists/$f"
    done | sort -u
}

load_settings() {
    # shellcheck source=settings.conf
    source "${SETTINGS:-$HERE/settings.conf}"
    local v k d bad=()
    for v in HOSTNAME USERNAME; do [[ ${!v} == '?' || -z ${!v} ]] && bad+=("$v isn't filled in"); done
    [[ $USERNAME == '?' || $USERNAME =~ ^[a-z_][a-z0-9_-]{0,31}$ ]] || bad+=("USERNAME: lowercase letters, digits, - and _ only")
    [[ $HOSTNAME == '?' || $HOSTNAME =~ ^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$ ]] || bad+=("HOSTNAME: letters, digits and - only")
    [[ $MODE =~ ^(script|archinstall)$ ]] || bad+=("MODE must be script or archinstall")
    [[ $PARTITIONING =~ ^(auto|manual)$ ]] || bad+=("PARTITIONING must be auto or manual")
    for v in EFI_SIZE BOOT_SIZE SWAP_SIZE ROOT_SIZE; do
        [[ ${!v} =~ ^[0-9]+[MGT]$ || ( $v == SWAP_SIZE && ${!v} =~ ^(auto|0)$ ) || ( $v == ROOT_SIZE && ${!v} == rest ) ]] || bad+=("$v: write a size like 40G")
    done
    [[ ${SUBVOLUMES[0]} == *:/ ]] || bad+=("SUBVOLUMES: the first one must be mounted at /")
    ((${#KERNELS[@]})) || bad+=("KERNELS is empty")
    for k in "${KERNELS[@]}"; do [[ $k =~ ^linux(-lts|-zen|-hardened)?$ ]] || bad+=("KERNELS: $k isn't an Arch kernel"); done
    ((${#DESKTOPS[@]})) || bad+=("DESKTOPS is empty")
    for d in "${DESKTOPS[@]}"; do [[ $d =~ ^(hyprland|niri|sway|mango|labwc|umbriel)$ ]] || bad+=("DESKTOPS: $d isn't one of the choices"); done
    [[ -e /usr/share/zoneinfo/$TIMEZONE ]] || bad+=("TIMEZONE: $TIMEZONE doesn't exist (timedatectl list-timezones)")
    ((${#bad[@]} == 0)) || { printf '\033[1;31msettings.conf needs fixing:\033[0m\n' >&2; printf '  - %s\n' "${bad[@]}" >&2; exit 1; }
}

to_mib() { local n=${1%[MGT]}; case $1 in *M) ;; *G) n=$((n * 1024)) ;; *T) n=$((n * 1048576)) ;; esac; echo "$n"; }

cpu_vendor() {
    if [[ $CPU != auto ]]; then echo "$CPU"
    elif grep -q GenuineIntel /proc/cpuinfo; then echo intel
    elif grep -q AuthenticAMD /proc/cpuinfo; then echo amd; fi
}
gpus() {
    [[ $GPU != auto ]] && { tr ' ' '\n' <<<"$GPU"; return; }
    local f
    for f in /sys/class/drm/card[0-9]/device/vendor; do
        [[ -r $f ]] || continue
        case $(<"$f") in 0x8086) echo intel ;; 0x1002) echo amd ;; 0x10de) echo nvidia ;; esac
    done | sort -u
}
is_laptop() {
    [[ $LAPTOP != auto ]] && { [[ $LAPTOP == yes ]]; return; }
    compgen -G '/sys/class/power_supply/BAT*' >/dev/null
}
