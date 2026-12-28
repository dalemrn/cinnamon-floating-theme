#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
THEME_NAME="Floating-Mint-Y-Dark-Blue"
BASE_THEME="Mint-Y-Dark-Blue"
EXT_UUID="floating-panels@dale"
OLD_EXT_UUID="transparent-panels@germanfr"

THEME_SRC="$SCRIPT_DIR/theme/$THEME_NAME"
EXT_SRC="$SCRIPT_DIR/extension/$EXT_UUID"

THEME_DEST="$HOME/.themes/$THEME_NAME"
EXT_DEST="$HOME/.local/share/cinnamon/extensions/$EXT_UUID"

if [ ! -d "/usr/share/themes/$BASE_THEME" ]; then
    echo "Required base theme /usr/share/themes/$BASE_THEME was not found." >&2
    exit 1
fi

mkdir -p "$HOME/.themes" "$HOME/.local/share/cinnamon/extensions"

# The theme imports its base via a relative path so it also resolves inside
# Flatpak sandboxes when ~/.themes is exposed. Make sure that base is present
# under ~/.themes as well.
if [ ! -e "$HOME/.themes/$BASE_THEME" ]; then
    ln -s "/usr/share/themes/$BASE_THEME" "$HOME/.themes/$BASE_THEME"
fi

echo "Installing theme $THEME_NAME..."
rm -rf "$THEME_DEST"
cp -a "$THEME_SRC" "$THEME_DEST"

echo "Installing companion extension $EXT_UUID..."
rm -rf "$EXT_DEST"
cp -a "$EXT_SRC" "$EXT_DEST"

# Install the companion wallpapers into ~/Pictures for the Auto Dark Light applet.
if [ -d "$SCRIPT_DIR/wallpapers" ]; then
    mkdir -p "$HOME/Pictures"
    for wp in floating-gradient-shapes-day-4k.webp floating-gradient-shapes-night-4k.webp; do
        if [ -f "$SCRIPT_DIR/wallpapers/$wp" ]; then
            cp -f "$SCRIPT_DIR/wallpapers/$wp" "$HOME/Pictures/$wp"
        fi
    done
fi

# Give Flatpak apps read-only access to the user themes directory so the
# custom theme resolves inside their sandboxes too.
if command -v flatpak >/dev/null 2>&1; then
    flatpak override --user --filesystem=~/.themes:ro >/dev/null 2>&1 || true
fi

# Remove the old per-user Nemo CSS override: the theme now provides it.
if [ -f "$HOME/.config/gtk-3.0/gtk.css" ] && grep -q 'nemo-transparent.css' "$HOME/.config/gtk-3.0/gtk.css"; then
    python3 - "$HOME/.config/gtk-3.0/gtk.css" <<'PY'
import sys
from pathlib import Path
p = Path(sys.argv[1])
lines = [ln for ln in p.read_text().splitlines(keepends=True) if 'nemo-transparent.css' not in ln]
p.write_text(''.join(lines).lstrip('\n'))
PY
fi
rm -f "$HOME/.config/gtk-3.0/nemo-transparent.css"

echo "Selecting theme and enabling the companion extension..."
python3 - "$EXT_UUID" "$OLD_EXT_UUID" "$THEME_NAME" "$BASE_THEME" <<'PY'
import ast
import json
import subprocess
import sys
from pathlib import Path

ext_uuid, old_uuid, theme_name, base_theme = sys.argv[1:5]

raw = subprocess.check_output(
    ["gsettings", "get", "org.cinnamon", "enabled-extensions"], text=True
).strip()
try:
    enabled = ast.literal_eval(raw)
except Exception:
    enabled = []
if not isinstance(enabled, list):
    enabled = []
enabled = [e for e in enabled if e != old_uuid and e != ext_uuid]

def set_enabled(items):
    value = "[" + ", ".join("'" + str(e).replace("'", "\\'") + "'" for e in items) + "]"
    subprocess.check_call(["gsettings", "set", "org.cinnamon", "enabled-extensions", value])

# Drop the extension first if it is already enabled so an existing loaded
# copy is unloaded before the new files are loaded again.
set_enabled(enabled)
import time
time.sleep(0.2)
set_enabled(enabled + [ext_uuid])

subprocess.check_call(["gsettings", "set", "org.cinnamon.theme", "name", theme_name])
subprocess.check_call(["gsettings", "set", "org.cinnamon.desktop.interface", "gtk-theme", theme_name])

# If the auto-dark-light applet is installed, make sure its scheduled
# light/dark theme switches keep selecting this theme instead of the base one.
auto_dark = Path.home() / ".config/cinnamon/spices/auto-dark-light@gihaume/auto-dark-light@gihaume.json"
if auto_dark.exists():
    try:
        data = json.loads(auto_dark.read_text())
        changed = False
        for key in (
            "light-mode_themes_entry_applications",
            "light-mode_themes_entry_desktop",
            "dark-mode_themes_entry_applications",
            "dark-mode_themes_entry_desktop",
        ):
            entry = data.get(key)
            if isinstance(entry, dict) and entry.get("value") in (base_theme, theme_name):
                if entry.get("value") != theme_name:
                    entry["value"] = theme_name
                    changed = True
        day_bg = Path.home() / "Pictures/floating-gradient-shapes-day-4k.webp"
        night_bg = Path.home() / "Pictures/floating-gradient-shapes-night-4k.webp"
        for key, bg in (
            ("light-mode_background_filechooser_file", day_bg),
            ("dark-mode_background_filechooser_file", night_bg),
        ):
            entry = data.get(key)
            if isinstance(entry, dict) and bg.exists():
                uri = bg.as_uri()
                if entry.get("value") != uri:
                    entry["value"] = uri
                    changed = True
        if changed:
            auto_dark.write_text(json.dumps(data, indent=4, ensure_ascii=False) + "\n")
    except Exception:
        pass

# Force a Cinnamon theme reload even if the theme was already selected.
try:
    subprocess.run(
        ["gdbus", "call", "--session", "--dest", "org.Cinnamon",
         "--object-path", "/org/Cinnamon", "--method", "org.Cinnamon.Eval",
         "Main.themeManager._changeTheme(); \"reloaded\";"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=5
    )
except Exception:
    pass
PY

# The extension enforces its own hide delay; let panels use the stock setting.
if command -v gsettings >/dev/null 2>&1; then
    current="$(gsettings get org.cinnamon panels-hide-delay 2>/dev/null || true)"
    if echo "$current" | grep -q '500'; then
        ids="$(python3 - "$current" <<'PY'
import ast, sys
try:
    vals = ast.literal_eval(sys.argv[1])
    ids = [v.split(':', 1)[0] for v in vals]
except Exception:
    ids = ['1']
print(' '.join(ids))
PY
)"
        out="["
        first=1
        for id in $ids; do
            [ $first -eq 1 ] || out+=", "
            first=0
            out+="'$id:0'"
        done
        out+="]"
        gsettings set org.cinnamon panels-hide-delay "$out"
    fi
fi

echo "Installed. Theme: $THEME_NAME | Extension: $EXT_UUID"
echo "If Cinnamon does not refresh immediately, reload it with Ctrl+Alt+Esc, type r, then Enter."
