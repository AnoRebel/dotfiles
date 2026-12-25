#!/usr/bin/env bash
# Stage 1: from the Arch USB drive, partitions the disk and installs a bootable base
# system. Fill in settings.conf first. Stage 2 (setup.sh) adds everything else.
#   ./install.sh          do it (shows the plan and asks before touching the disk)
#   ./install.sh --check  check settings.conf and show the plan; changes nothing
set -Eeuo pipefail
source "$(dirname "$(readlink -f "$0")")/lib.sh"
trap 'warn "failed at line $LINENO: $BASH_COMMAND"' ERR
load_settings
MNT=/mnt; [[ $MODE == archinstall ]] && MNT=/mnt/archinstall   # where archinstall looks

plan_disk() {
    if [[ $PARTITIONING == manual ]]; then
        [[ -n $EFI_PART && -n $BOOT_PART && -n $ROOT_PART ]] || die "PARTITIONING=manual needs EFI_PART, BOOT_PART and ROOT_PART"
        return
    fi
    [[ $DISK != '?' && -n $DISK ]] || die "DISK isn't filled in. Your disks: $(lsblk -dno PATH,SIZE,MODEL -e 7,11 | paste -sd';')"
    [[ -b $DISK ]] || die "DISK: $DISK doesn't exist"
    [[ $(lsblk -dno TYPE "$DISK") == disk ]] || die "DISK: $DISK is a partition; give the whole disk"
    local p=; [[ $DISK =~ [0-9]$ ]] && p=p      # nvme0n1p1, but sda1
    if [[ $SWAP_SIZE == auto ]]; then
        SWAP_SIZE=$(($(awk '/MemTotal/{print $2}' /proc/meminfo) / 1048576 + 1 + 8))G
    fi
    local n=1
    EFI_PART=$DISK$p$((n++)); BOOT_PART=$DISK$p$((n++)); SWAP_PART=
    [[ $SWAP_SIZE == 0 ]] || SWAP_PART=$DISK$p$((n++))
    ROOT_PART=$DISK$p$n
    local need have
    need=$(($(to_mib "$EFI_SIZE") + $(to_mib "$BOOT_SIZE")))
    [[ $SWAP_SIZE == 0 ]] || need=$((need + $(to_mib "$SWAP_SIZE")))
    if [[ $ROOT_SIZE == rest ]]; then need=$((need + 20480)); else need=$((need + $(to_mib "$ROOT_SIZE"))); fi
    have=$(($(lsblk -bdno SIZE "$DISK") / 1048576 - 2))
    ((need <= have)) || die "$DISK has $((have / 1024))G but the sizes in settings.conf need $((need / 1024))G"
}

show_plan() {
    say "Plan"
    info "$USERNAME@$HOSTNAME, $TIMEZONE, $LOCALE, base system by: $MODE"
    if [[ $PARTITIONING == auto ]]; then
        info "ERASE ALL of $DISK ($(lsblk -dno SIZE,MODEL "$DISK" | xargs)):"
        info "  $EFI_PART  $EFI_SIZE  EFI"
        info "  $BOOT_PART  $BOOT_SIZE  /boot"
        [[ -z $SWAP_PART ]] || info "  $SWAP_PART  $SWAP_SIZE  swap, with hibernation"
        info "  $ROOT_PART  $ROOT_SIZE  btrfs, ${#SUBVOLUMES[@]} subvolumes"
        info "On it now:"; lsblk -o NAME,SIZE,FSTYPE,LABEL "$DISK" | sed 's/^/      /'
    else
        info "Keep $EFI_PART (EFI). FORMAT $BOOT_PART (/boot), $ROOT_PART (btrfs)${SWAP_PART:+, $SWAP_PART (swap)}"
    fi
    info "Kernels: ${KERNELS[*]}   Processor: $(cpu_vendor)   Graphics: $(gpus | xargs)"
    info "Next stage: ${DESKTOPS[*]}, AnoShell: $ANOSHELL"
}

make_disk() {
    if [[ $PARTITIONING == auto ]]; then
        say "Partitioning $DISK"
        [[ $'\n'$(findmnt -rno SOURCE) != *$'\n'"$DISK"* ]] || die "$DISK is in use; unmount it first"
        wipefs -af "$DISK"
        {
            echo "label: gpt"
            echo "size=$EFI_SIZE, type=uefi, name=EFI"
            echo "size=$BOOT_SIZE, type=linux, name=boot"
            [[ -z $SWAP_PART ]] || echo "size=$SWAP_SIZE, type=swap, name=swap"
            if [[ $ROOT_SIZE == rest ]]; then echo "type=linux, name=arch"; else echo "size=$ROOT_SIZE, type=linux, name=arch"; fi
        } | sfdisk --wipe always --wipe-partitions always "$DISK"
        udevadm settle
    fi
    local p; for p in "$EFI_PART" "$BOOT_PART" "$ROOT_PART" ${SWAP_PART:+"$SWAP_PART"}; do [[ -b $p ]] || die "$p doesn't exist"; done

    say "Formatting"
    if [[ $PARTITIONING == auto ]]; then mkfs.fat -F32 -n EFI "$EFI_PART"
    elif [[ $(blkid -s TYPE -o value "$EFI_PART") != vfat ]]; then die "$EFI_PART isn't an EFI partition (FAT)"; fi
    mkfs.ext4 -qFL boot "$BOOT_PART"
    mkfs.btrfs -qfL arch "$ROOT_PART"
    [[ -z $SWAP_PART ]] || { mkswap -L swap "$SWAP_PART"; swapon "$SWAP_PART"; }

    say "Mounting"
    local s name at flag
    mkdir -p "$MNT"; mount "$ROOT_PART" "$MNT"
    for s in "${SUBVOLUMES[@]}"; do
        IFS=: read -r name at flag <<<"$s"
        btrfs -q subvolume create "$MNT/$name"
        # a mount option can't do this for one subvolume, a file attribute can
        [[ $flag != nocow ]] || chattr +C "$MNT/$name"
    done
    umount "$MNT"
    for s in "${SUBVOLUMES[@]}"; do
        IFS=: read -r name at flag <<<"$s"
        mount -o "$BTRFS_OPTIONS,subvol=/$name" --mkdir "$ROOT_PART" "$MNT$at"
    done
    chmod 1777 "$MNT/tmp" "$MNT/var/tmp" 2>/dev/null || true
    mount --mkdir "$BOOT_PART" "$MNT/boot"
    mount --mkdir -o umask=0077 "$EFI_PART" "$MNT/boot/efi"
}

base_packages() {
    local k u
    echo base base-devel linux-firmware btrfs-progs dosfstools e2fsprogs efibootmgr grub networkmanager plymouth sudo zsh git vim
    for k in "${KERNELS[@]}"; do echo "$k" "$k-headers"; done
    u=$(cpu_vendor); [[ -z $u ]] || echo "$u-ucode"
    [[ $PARTITIONING == auto ]] || echo os-prober      # finds Windows for the boot menu
}

base_script() {
    say "Installing the base system"
    # shellcheck disable=SC2046
    pacstrap -K "$MNT" $(base_packages)
    genfstab -U "$MNT" >> "$MNT/etc/fstab"
    ln -sf "/usr/share/zoneinfo/$TIMEZONE" "$MNT/etc/localtime"
    arch-chroot "$MNT" hwclock --systohc || warn "couldn't set the hardware clock"
    sed -i "s/^#\($LOCALE \)/\1/; s/^#\(en_US.UTF-8 \)/\1/" "$MNT/etc/locale.gen"
    arch-chroot "$MNT" locale-gen
    echo "LANG=$LOCALE" > "$MNT/etc/locale.conf"
    echo "KEYMAP=$KEYMAP" > "$MNT/etc/vconsole.conf"
    echo "$HOSTNAME" > "$MNT/etc/hostname"
    arch-chroot "$MNT" useradd -m -G wheel -s /usr/bin/zsh "$USERNAME"
    printf '%s:%s\n' "$USERNAME" "$PASSWORD" root "$PASSWORD" | arch-chroot "$MNT" chpasswd
    arch-chroot "$MNT" systemctl enable NetworkManager systemd-timesyncd
}

base_archinstall() {
    say "Installing the base system with archinstall"
    has archinstall || die "archinstall isn't here; start from the Arch USB drive or set MODE=script"
    local dir hash; dir=$(mktemp -d); chmod 700 "$dir"
    hash=$(openssl passwd -6 -stdin <<<"$PASSWORD")
    # no boot loader here: finish_base sets up GRUB for both modes. Format: archinstall 4.5
    # shellcheck disable=SC2046
    jq -n --arg host "$HOSTNAME" --arg tz "$TIMEZONE" --arg lang "${LOCALE%%.*}" --arg enc "${LOCALE#*.}" --arg keys "$KEYMAP" --arg mnt "$MNT" \
        --argjson kernels "$(printf '%s\n' "${KERNELS[@]}" | jq -R . | jq -s .)" \
        --argjson packages "$(printf '%s\n' $(base_packages) | jq -R . | jq -s .)" '{
            script: "guided",
            disk_config: {config_type: "pre_mounted_config", mountpoint: $mnt},
            hostname: $host, timezone: $tz, ntp: true, kernels: $kernels, packages: $packages,
            locale_config: {kb_layout: $keys, sys_enc: $enc, sys_lang: $lang},
            network_config: {type: "nm"}
        }' > "$dir/config.json"
    jq -n --arg user "$USERNAME" --arg hash "$hash" \
        '{root_enc_password: $hash, users: [{username: $user, enc_password: $hash, sudo: true, groups: []}]}' > "$dir/creds.json"
    archinstall --config "$dir/config.json" --creds "$dir/creds.json" --silent || { rm -rf "$dir"; die "archinstall failed; its log is /var/log/archinstall/install.log"; }
    rm -rf "$dir"
    arch-chroot "$MNT" chsh -s /usr/bin/zsh "$USERNAME"
}

# same for both modes: boot screen, hibernation, boot menu, sudo, 32-bit packages
finish_base() {
    say "Boot loader and first settings"
    echo '%wheel ALL=(ALL:ALL) ALL' > "$MNT/etc/sudoers.d/10-wheel"; chmod 440 "$MNT/etc/sudoers.d/10-wheel"
    sed -i '/^#\[multilib\]/,/^#Include/s/^#//; s/^#\?ParallelDownloads.*/ParallelDownloads = 5/' "$MNT/etc/pacman.conf"
    # with the systemd hook, resuming from hibernation needs only resume= below
    sed -i 's/^HOOKS=.*/HOOKS=(base systemd plymouth autodetect microcode modconf kms keyboard sd-vconsole block filesystems fsck)/' "$MNT/etc/mkinitcpio.conf"
    arch-chroot "$MNT" mkinitcpio -P

    local cmdline="splash efi_pstore.pstore_disable=0"
    [[ -z $SWAP_PART ]] || cmdline+=" resume=UUID=$(blkid -s UUID -o value "$SWAP_PART")"
    grub_set GRUB_DEFAULT saved
    grub_set GRUB_SAVEDEFAULT true
    grub_set GRUB_TIMEOUT 5
    grub_set GRUB_TIMEOUT_STYLE menu
    grub_set GRUB_CMDLINE_LINUX_DEFAULT "\"$cmdline\""
    grub_set GRUB_GFXMODE "$GRUB_RESOLUTION,auto"
    grub_set GRUB_GFXPAYLOAD_LINUX keep
    grub_set GRUB_DISABLE_RECOVERY true
    grub_set GRUB_TOP_LEVEL "/boot/vmlinuz-${KERNELS[0]}"
    [[ $PARTITIONING == auto ]] || grub_set GRUB_DISABLE_OS_PROBER false
    arch-chroot "$MNT" grub-install --target=x86_64-efi --efi-directory=/boot/efi --bootloader-id=GRUB
    arch-chroot "$MNT" grub-mkconfig -o /boot/grub/grub.cfg

    say "Copying stage 2"
    local home="$MNT/home/$USERNAME"
    mkdir -p "$home/arch-install"
    cp -a "$HERE/." "$home/arch-install/"
    [[ -z ${SETTINGS-} ]] || cp "$SETTINGS" "$home/arch-install/settings.conf"
    if [[ -n $AGE_KEY && -f $AGE_KEY ]]; then
        mkdir -p "$home/.config/chezmoi"; install -m600 "$AGE_KEY" "$home/.config/chezmoi/key-pq.txt"
    fi
    arch-chroot "$MNT" chown -R "$USERNAME:$USERNAME" "/home/$USERNAME"
    # Wi-Fi you joined on the USB drive keeps working after the restart
    if compgen -G '/var/lib/iwd/*.psk' >/dev/null; then
        local f ssid pass
        for f in /var/lib/iwd/*.psk; do
            ssid=$(basename "$f" .psk); pass=$(sed -n 's/^Passphrase=//p' "$f")
            [[ -n $pass && $ssid != =* ]] || continue
            (umask 077; printf '[connection]\nid=%s\ntype=wifi\n[wifi]\nssid=%s\n[wifi-security]\nkey-mgmt=wpa-psk\npsk=%s\n' "$ssid" "$ssid" "$pass" \
                > "$MNT/etc/NetworkManager/system-connections/$ssid.nmconnection")
        done
    fi
}
grub_set() {
    local f=$MNT/etc/default/grub
    if grep -qE "^#?$1=" "$f"; then sed -i -E "s|^#?$1=.*|$1=$2|" "$f"; else echo "$1=$2" >> "$f"; fi
}

plan_disk
show_plan
[[ ${1-} != --check ]] || { info; info "Only a check: nothing was changed."; exit 0; }
((EUID == 0)) || die "run this as root, from the Arch USB drive"
[[ -d /sys/firmware/efi/efivars ]] || die "this PC started in legacy BIOS mode; turn on UEFI in its settings"
[[ -n ${SKIP_NET_CHECK-} ]] || curl -sfo /dev/null -m 20 https://geo.mirror.pkgbuild.com/ || die "no internet. For Wi-Fi run: iwctl station wlan0 connect NAME"

echo; read -rp "Type the PC's name ($HOSTNAME) to go ahead: " answer
[[ $answer == "$HOSTNAME" ]] || die "nothing was changed"
while :; do
    read -rsp "Password for $USERNAME (also used for root): " PASSWORD; echo
    read -rsp "Again: " again; echo
    [[ -n $PASSWORD && $PASSWORD == "$again" ]] && break
    warn "empty or not the same, try again"
done
timedatectl set-ntp true 2>/dev/null || true
make_disk
"base_$MODE"
finish_base
say "Done"
info "Restart, take out the USB drive, log in as $USERNAME and run:"
info "  ~/arch-install/setup.sh"
