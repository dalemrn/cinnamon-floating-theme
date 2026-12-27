#!/usr/bin/env bash
set -euo pipefail

THEME_NAME="Floating-Mint-Y-Dark-Blue"
BASE_THEME="Mint-Y-Dark-Blue"
EXT_UUID="floating-panels@dale"
OLD_EXT_UUID="transparent-panels@germanfr"

THEME_DEST="$HOME/.themes/$THEME_NAME"
EXT_DEST="$HOME/.local/share/cinnamon/extensions/$EXT_UUID"

echo "Removing theme and companion extension..."
rm -rf "$THEME_DEST" "$EXT_DEST"

python3 - "$EXT_UUID" "$OLD_EXT_UUID" "$BASE_THEME" "$THEME_NAME" <<'PY'
import ast
import json
import subprocess
import sys
from pathlib import Path

ext_uuid, old_uuid, base_theme, theme_name = sys.argv[1:5]

raw = subprocess.check_output(
    ["gsettings", "get", "org.cinnamon", "enabled-extensions"], text=True
).strip()
try:
    enabled = ast.literal_eval(raw)
except Exception:
    enabled = []
if not isinstance(enabled, list):
    enabled = []
enabled = [e for e in enabled if e != ext_uuid]
old_dir = Path.home() / ".local/share/cinnamon/extensions" / old_uuid
if old_dir.is_dir() and old_uuid not in enabled:
    enabled.append(old_uuid)
value = "[" + ", ".join("'" + str(e).replace("'", "\\'") + "'" for e in enabled) + "]"
subprocess.check_call(["gsettings", "set", "org.cinnamon", "enabled-extensions", value])
subprocess.check_call(["gsettings", "set", "org.cinnamon.theme", "name", base_theme])
subprocess.check_call(["gsettings", "set", "org.cinnamon.desktop.interface", "gtk-theme", base_theme])

# Restore auto-dark-light's scheduled theme entries so future switches do not
# select the removed theme.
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
            if isinstance(entry, dict) and entry.get("value") == theme_name:
                entry["value"] = base_theme
                changed = True
        if changed:
            auto_dark.write_text(json.dumps(data, indent=4, ensure_ascii=False) + "\n")
    except Exception:
        pass
PY

echo "Uninstalled. Restored Cinnamon and GTK theme to $BASE_THEME."
