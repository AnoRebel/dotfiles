# Why swaync is disabled (2026-12-18)

AnoShell is your notification daemon. swaync ships a D-Bus activation file that
also claims org.freedesktop.Notifications, so whenever an app sent a
notification at login before AnoShell had started, D-Bus launched swaync. It
then owned notifications, and AnoShell's (popups, actions, history) stopped
reaching you.

What was changed:
1. `systemctl --user mask swaync`
2. `~/.local/share/dbus-1/services/org.erikreider.swaync.service` overrides
   swaync's activation file so D-Bus can't start it (Exec=/bin/false).

To undo (e.g. to go back to swaync):
    systemctl --user unmask swaync
    rm ~/.local/share/dbus-1/services/org.erikreider.swaync.service
then log out and back in (or start swaync yourself).
