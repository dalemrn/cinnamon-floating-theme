# Floating Mint-Y-Dark-Blue

A Cinnamon theme + companion extension that turns Linux Mint's Mint-Y-Dark-Blue panels into floating, rounded, semi-transparent bars, and matches the start menu and Nemo file-manager windows to the same style.

![Floating panels](screenshots/floating-panels.png)

![Start menu](screenshots/start-menu.png)

![Nemo windows](screenshots/nemo.png)

## Features

- **Floating panels** — inset from the monitor edges (12px side margins, 8px edge gap, 18px rounded corners), 68% translucent theme-coloured surface, subtle border and shadow.
- **Auto-hide friendly** — panels reveal from a thin 6px strip at the screen edge, stay open while the pointer is on the panel, and hide with a 500ms delay and gentle 320ms animation.
- **Rounded hover highlights** — applet icons, system-tray buttons, grouped-window-list and classic window-list highlights get 10px rounded corners.
- **Matching start menu** — floats 18px above the panel with all four corners rounded, a translucent sidebar and the same 68% translucent surface.
- **Matching Nemo windows** — Nemo file-manager windows get 18px rounded corners, a 90% translucent body, 93% title bar, tinted sidebar, and toolbar padding so the bottom-left/right sidebar and preview buttons stay clear of the corners.

## Requirements

- Cinnamon 6.8 (tested on Cinnamon 6.8.7 / Linux Mint 27)
- The base theme `Mint-Y-Dark-Blue` installed in `/usr/share/themes/` (part of the standard Mint-Y collection)
- Nemo (for the file-manager styling)

The theme inherits the system `Mint-Y-Dark-Blue` Cinnamon and GTK3 stylesheets, so it does not duplicate the full Mint-Y assets.

## Install

```bash
git clone https://github.com/dalemrn/cinnamon-floating-theme.git
cd cinnamon-floating-theme
bash install.sh
```

The script:

1. Copies `Floating-Mint-Y-Dark-Blue` to `~/.themes/`.
2. Copies the companion `floating-panels@dale` extension to `~/.local/share/cinnamon/extensions/`.
3. Selects the new Cinnamon and GTK themes.
4. Enables `floating-panels@dale` and disables the old `transparent-panels@germanfr` extension if present.
5. Removes the older per-user Nemo override (`~/.config/gtk-3.0/nemo-transparent.css`) since the theme now supplies it.
6. If the **Auto Dark Light** applet is installed, updates its scheduled light/dark theme entries from `Mint-Y-Dark-Blue` to `Floating-Mint-Y-Dark-Blue`, so automatic theme switches or screen-lock/unlock cycles do not revert the theme.

If the desktop does not refresh immediately, reload Cinnamon with `Ctrl+Alt+Esc`, type `r`, then press `Enter`.

## Uninstall

```bash
bash uninstall.sh
```

Restores the Cinnamon and GTK theme to `Mint-Y-Dark-Blue`, removes the installed theme and extension, and re-enables `transparent-panels@germanfr` if it is installed.

## Wallpapers

Two 5120x2880 (16:9) wallpapers live in `wallpapers/`:

- `floating-day-4k.webp` — smooth abstract flowing wave in the darker/lighter blue palette of the Mint Heart wallpaper, with an orange-red-magenta glow transitioning along the central wave fold
- `floating-night-4k.webp` — the dark purple/pink Linux Mint Heart wallpaper, cropped to 16:9

They pair with the **Auto Dark Light** applet: light mode uses the day wave and dark mode uses the night Heart image. `install.sh` copies them to `~/Pictures/` and updates those two Auto Dark Light background entries automatically when the applet is present.

## How it works

- `theme/Floating-Mint-Y-Dark-Blue/cinnamon/cinnamon.css` imports the system Mint-Y-Dark-Blue Cinnamon stylesheet and appends the panel, hover-highlight and start-menu styling.
- `theme/Floating-Mint-Y-Dark-Blue/gtk-3.0/gtk.css` imports the system Mint-Y-Dark-Blue GTK3 stylesheet and appends the Nemo window styling.
- `extension/floating-panels@dale/extension.js` handles what CSS cannot: panel geometry, monitor/theme updates, auto-hide show/hide destinations and the edge reveal strip.

### Tuning

- Panel margins, edge gap, reveal strip size, reveal opacity and hide timing live as constants at the top of `extension/floating-panels@dale/extension.js` (`SIDE_MARGIN`, `EDGE_GAP`, `REVEAL_EDGE`, `BACKGROUND_ALPHA`, `HIDE_DELAY`, `HIDE_ANIMATION_TIME`).
- Start-menu and hover-highlight styling live in `cinnamon/cinnamon.css`.
- Nemo opacity, radius and toolbar padding live in `gtk-3.0/gtk.css`.

## Optional: AI Search Box popup

If you use the [AI Search Box](https://github.com/dalemrn/cinnamon-spices-applets) Cinnamon applet, its popup is styled by the applet itself rather than by this theme. Set its `margin-bottom` to `18px` and its background alpha to match `0.68` if you want it identical to the start menu.

## License

MIT — see [LICENSE](LICENSE).
