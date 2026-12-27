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

python3 - "$EXT_UUID" "$OLD_EXT_UUID" "$BASE_THEME" <<'PY'
import ast
import subprocess
import sys
from pathlib import Path

ext_uuid, old_uuid, base_theme = sys.argv[1:4]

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
PY

echo "Uninstalled. Restored Cinnamon and GTK theme to $BASE_THEME."
