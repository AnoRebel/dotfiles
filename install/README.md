# Setting up a new PC

Turns an empty PC into this setup: Arch Linux with btrfs and hibernation, about 600 apps,
the dotfiles, and AnoShell on Hyprland or another desktop.

| File | What it's for |
|---|---|
| `settings.conf` | **The only file you fill in**: disk, sizes, names, desktop, which apps |
| `install.sh` | Stage 1, from the Arch USB drive: disk and a bootable base system |
| `setup.sh` | Stage 2, after the restart: everything else |
| `lists/` | Every app, what it does and where it comes from |
| `lists/manual.txt` | What a script can't do: sign-ins, fingerprint, paid apps, copying your files |
| `etc/` | System settings that stage 2 copies to `/etc` |
| `snapshot.sh` | Updates `lists/` from the PC you run it on |

## Before you wipe the old PC

1. **Copy `~/.config/chezmoi/key-pq.txt` to a USB drive** and somewhere safe. Without it your
   SSH key, tokens and some app settings can't be unlocked. Never put it in this repository.
2. `./snapshot.sh`, then commit and push, so the app lists are current.
3. `chezmoi status` should print nothing. `chezmoi re-add` picks up changed files.
4. Copy the folders listed at the end of `lists/manual.txt`.

## Install

1. Start the new PC from the [Arch USB drive](https://archlinux.org/download/), in UEFI mode with
   Secure Boot off. For Wi-Fi: `iwctl station wlan0 connect NAME`.
2. Get this folder and fill in the settings:
   ```
   pacman -Sy git
   git clone --depth 1 https://github.com/AnoRebel/dotfiles
   cd dotfiles/install
   vim settings.conf        # everything marked ? must be filled in
   ./install.sh --check     # shows what would happen, changes nothing
   ./install.sh             # asks before it touches the disk
   ```
3. Restart, take out the USB drive, log in, and run `~/arch-install/setup.sh`. For Wi-Fi: `nmtui`.
   This part downloads many gigabytes and compiles some AUR packages, so give it time.
4. Go through `lists/manual.txt`, then restart into the desktop.

If something fails, stage 2 carries on and lists it at the end. Run `./setup.sh` again: it only
repeats the steps that had a problem. `./setup.sh --list` shows the steps, and
`./setup.sh dotfiles aur` runs just those. The log is `~/.local/state/arch-install/setup.log`.

On a PC that already runs Arch, skip stage 1: fill in `settings.conf` and run `./setup.sh`.

## Choices in settings.conf

**`MODE`: who installs the base system.** Both use the same disk layout and end up the same.
- `script`: this installer does it. Easy to read and change, nothing else involved.
- `archinstall`: Arch's official installer does the packages, users and language. Written for
  version 4.5; its settings format changes now and then, and if it does, use `script`.

**`PARTITIONING`: the disk.**
- `auto` **erases the whole disk** and makes EFI, `/boot`, swap and btrfs partitions in your sizes.
- `manual` uses partitions you made (with `cfdisk`, for example), to keep Windows or your data. It
  formats the boot, swap and root ones, and leaves the EFI one as it is.

**`SUBVOLUMES`**: separate btrfs areas, so going back to a snapshot of the system leaves your files,
logs, containers and virtual machines alone. `:nocow` turns off copy-on-write for those that
rewrite big files in place. The old PC sets that as a mount option, which btrfs applies to
the whole disk or not at all; here it's set on the folder, which works.

**`DESKTOPS` and `ANOSHELL`**: pick one or several and choose at the login screen. With AnoShell on,
its installer sets up each one and moves your own config aside.

**`SKIP`**: leave out any app by name, from any list.

The disk isn't encrypted, like on the old PC.

## What stage 2 does, in order

| Step | |
|---|---|
| `system` | Updates Arch and turns on 32-bit packages (for games). If your username isn't `ano`, links `/home/ano` to your home, because some configs have that path in them |
| `packages` | Official packages, plus drivers for this PC's graphics and laptop parts |
| `aurhelper` | `yay`, for the AUR |
| `dotfiles` | chezmoi and the shell plugins. Files it replaces are saved first |
| `desktop` | The desktops you picked, and the login screen |
| `aur`, `flatpak`, `appimages`, `fonts` | The rest of the apps |
| `dev` | mise (Node, Go, Elixir, Neovim), uv, Rust, Bun, nub, and their command-line tools |
| `editors` | AnoNvim, Helix with plugins, Claude Code, AI skills |
| `etc` | `/etc`: keyboard (Caps Lock = Ctrl or Esc), restart after a crash, monthly disk check, nix, Ollama. The original is kept as `FILE.before-install` |
| `services` | Groups, and services such as Docker, printing, Bluetooth and NetBird |
| `themes` | Theme, font and cursor, login screen, boot screen, boot menu |
| `anoshell` | [AnoShell](https://github.com/AnoRebel/AnoShell) |

AUR packages are written by other users, and `yay` runs them without asking during setup. Look at
`lists/aur.txt` and `lists/aur-extra.txt` first if you want to leave some out.

## Finding an app again

```
grep -ri screenshot lists/
```
`pacman.txt` = `pacman -S NAME`, `aur*.txt` = `yay -S NAME`; the top of each other list says how.

## What the dotfiles leave out on purpose

Things that come from GitHub are downloaded, not copied. Only your changes are kept here.

| | Kept here | Downloaded by |
|---|---|---|
| avim (AnoNvim) | `~/.config/avim`: plugin versions, MCP servers | its installer |
| Other Neovim setups (`nvims`) | your changed files | `run_before_10-neovim-configs.sh` |
| yazi | config, own plugins, `package.toml` | `ya pkg install` (`ya pkg upgrade` updates) |
| zsh plugins | `plugins.txt` | `zsh-plugins` |
| AI skills | the ones with no download left, and the list of the rest | `skillshare install` |

**AI skills** live once in `~/.config/skillshare/skills`. `skillshare sync` puts them in
`~/.agents/skills`, which Codex, opencode, Crush, Gemini and pi read; Claude Code gets links.
After adding one (`skillshare install OWNER/REPO`), run `skillshare sync`, then
`chezmoi re-add ~/.config/skillshare/skills/.metadata.json`.

## Shells

zsh is the main shell; bash and nushell get the same prompt, aliases and tools.

| | zsh | bash | nushell |
|---|---|---|---|
| Path and variables | `~/.zshenv` | the same file | `env.nu` |
| Login | `~/.zprofile` | `~/.bash_profile` | |
| Interactive | `~/.zshrc` | `~/.bashrc` | `config.nu` |
| Functions | `~/.config/shell/functions.sh` | the same file | `scripts/custom-commands.nu` |
| Aliases | `~/.zshrc` and plugins | written by `shell-sync` | written by `shell-sync` |
| Prompt | p10k, or starship | starship | starship |

- Changed an alias in zsh? Run `shell-sync`.
- `zsh-plugins list` and `zsh-plugins update` manage the plugins, pinned to exact versions in
  `~/.config/zsh/plugins.txt`.
- `ZSH_PROMPT=starship zsh` tries the starship prompt in zsh.
