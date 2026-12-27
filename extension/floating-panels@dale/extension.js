/*
 * Floating Rounded Panels — Cinnamon extension
 *
 * Insets panels from the monitor edges (so their rounded corners are visible
 * as a floating bar) and keeps the geometry in sync with Cinnamon's panel
 * auto-hide, monitor, panel and theme changes.
 */

const Clutter = imports.gi.Clutter;
const GLib = imports.gi.GLib;
const Main = imports.ui.main;
const Panel = imports.ui.panel;

// Logical pixels (scaled by global.ui_scale at runtime).
const SIDE_MARGIN = 12;     // gap on the left/right of a horizontal panel
const EDGE_GAP = 8;         // gap between the panel and the screen edge
const REVEAL_EDGE = 6;      // thin screen-edge strip that reveals a hidden panel
const BACKGROUND_ALPHA = 0.68;

const SHOW_ANIMATION_TIME = 200;
const HIDE_ANIMATION_TIME = 320;
const HIDE_BOX_FADE_TIME = 160;
const POINTER_POLL_INTERVAL = 80;
const HIDE_DELAY = 500;       // ms to wait after the pointer leaves before hiding

let _state = null;

function _scaled(value) {
    return Math.round(value * (global.ui_scale || 1));
}

function _readBaseColor(panel) {
    try {
        let node = panel.get_theme_node();
        let bg = node.get_background_color();
        if (bg && bg.alpha > 0) {
            return { r: bg.red, g: bg.green, b: bg.blue };
        }
    } catch (e) {}
    return { r: 29, g: 29, b: 33 };
}

function _applyBackground(panel) {
    let c = panel._floating.color;
    panel.set_style(
        "background-color: rgba(" + c.r + "," + c.g + "," + c.b + "," +
        BACKGROUND_ALPHA + ");"
    );
}

function _getPanels() {
    if (!Main.panelManager || !Main.panelManager.panels)
        return [];
    return Main.panelManager.panels.filter(p => p && !p._destroyed);
}

function _queueRefresh() {
    if (!_state || _state.refreshId)
        return;
    _state.refreshId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
        if (!_state)
            return GLib.SOURCE_REMOVE;
        _state.refreshId = 0;
        _refreshPanels();
        return GLib.SOURCE_REMOVE;
    });
}

function _queueThemeRefresh() {
    if (!_state || _state.themeRefreshId)
        return;
    _state.themeRefreshId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
        if (!_state)
            return GLib.SOURCE_REMOVE;
        _state.themeRefreshId = 0;
        _refreshThemeColors();
        return GLib.SOURCE_REMOVE;
    });
}

function _refreshThemeColors() {
    for (let panel of _state.panels.slice()) {
        if (!panel._floatingPatched || panel._destroyed)
            continue;
        let float = panel._floating;
        panel.remove_style_class_name("floating-panel");
        panel.set_style(null);
        try { panel.ensure_style(); } catch (e) {}
        float.color = _readBaseColor(panel);
        panel.add_style_class_name("floating-panel");
        _applyBackground(panel);
        try {
            panel._moveResizePanel();
        } catch (e) {
            global.logError(e);
        }
    }
}

function _isHorizontal(panel) {
    return panel.panelPosition == Panel.PanelLoc.top ||
           panel.panelPosition == Panel.PanelLoc.bottom;
}

function _panelThickness(panel) {
    try {
        if (typeof panel._getScaledPanelHeight === "function")
            return panel._getScaledPanelHeight();
    } catch (e) {}
    try {
        if (typeof panel._getProperty === "function") {
            let h = Number(panel._getProperty("panels-height", "i"));
            if (isFinite(h) && h > 0)
                return h * (global.ui_scale || 1);
        }
    } catch (e) {}
    return Math.max(20, Math.round(40 * (global.ui_scale || 1)));
}

function _shownY(panel, monitor, height) {
    let gap = _scaled(EDGE_GAP);
    if (panel.panelPosition == Panel.PanelLoc.top)
        return monitor.y + gap;
    return monitor.y + monitor.height - height - gap;
}

function _shownX(panel, monitor, width) {
    let gap = _scaled(EDGE_GAP);
    if (panel.panelPosition == Panel.PanelLoc.left)
        return monitor.x + gap;
    return monitor.x + monitor.width - width - gap;
}

function _applyGeometry(panel) {
    if (!panel._floatingPatched || panel._destroyed || !panel.monitor)
        return;

    let monitor = panel.monitor;
    let side = _scaled(SIDE_MARGIN);
    let gap = _scaled(EDGE_GAP);
    let loc = Panel.PanelLoc;
    let horizontal = _isHorizontal(panel);

    let thickness = _panelThickness(panel);
    let width, height, x, y;

    if (horizontal) {
        width = Math.max(120, monitor.width - (side * 2));
        height = thickness;
        x = monitor.x + side;

        let shownY = _shownY(panel, monitor, height);
        let hiddenY = panel.panelPosition == loc.top
            ? monitor.y - height + 1
            : monitor.y + monitor.height - 1;
        y = panel._hidden ? hiddenY : shownY;
    } else {
        width = thickness;
        height = Math.max(120, monitor.height - (side * 2));
        y = monitor.y + side;

        let shownX = _shownX(panel, monitor, width);
        let hiddenX = panel.panelPosition == loc.left
            ? monitor.x - width + 1
            : monitor.x + monitor.width - 1;
        x = panel._hidden ? hiddenX : shownX;
    }

    // Clutter adds actor margins to the position; the inset is applied
    // explicitly through position/size instead, so keep them clear.
    if (panel.margin_top || panel.margin_bottom || panel.margin_left || panel.margin_right) {
        panel.margin_top = 0;
        panel.margin_bottom = 0;
        panel.margin_left = 0;
        panel.margin_right = 0;
    }

    try {
        panel.set_size(width, height);
        panel.set_position(Math.round(x), Math.round(y));
    } catch (e) {
        global.logError(e);
        return;
    }

    try {
        panel._setClipRegion(panel._hidden);
        panel._updatePanelBarriers();
        Main.layoutManager.updateChrome();
    } catch (e) {
        global.logError(e);
    }

    // The original _moveResizePanel() checked the pointer against the
    // flush panel rectangle; re-evaluate against the floating geometry.
    try {
        panel._mouseEntered = panel._mouseOnPanel();
        panel._updatePanelVisibility();
    } catch (e) {}
}

function _pointInRevealZone(panel, px, py) {
    if (!panel.monitor)
        return false;
    let monitor = panel.monitor;
    let edge = _scaled(REVEAL_EDGE);
    let loc = Panel.PanelLoc;

    if (_isHorizontal(panel)) {
        let y1, y2;
        if (panel.panelPosition == loc.top) {
            y1 = monitor.y;
            y2 = monitor.y + edge;
        } else {
            y1 = monitor.y + monitor.height - edge;
            y2 = monitor.y + monitor.height;
        }
        return px >= monitor.x && px <= monitor.x + monitor.width &&
               py >= y1 && py <= y2;
    }

    let x1, x2;
    if (panel.panelPosition == loc.left) {
        x1 = monitor.x;
        x2 = monitor.x + edge;
    } else {
        x1 = monitor.x + monitor.width - edge;
        x2 = monitor.x + monitor.width;
    }
    return py >= monitor.y && py <= monitor.y + monitor.height &&
           px >= x1 && px <= x2;
}

function _pollPointer() {
    if (!_state)
        return GLib.SOURCE_REMOVE;

    let [px, py] = global.get_pointer();
    for (let panel of _state.panels.slice()) {
        if (!panel._floatingPatched || panel._destroyed || !panel.monitor)
            continue;
        let inZone = _pointInRevealZone(panel, px, py);
        if (panel._floating.pointerInZone === inZone)
            continue;
        panel._floating.pointerInZone = inZone;
        try {
            panel._mouseEntered = panel._mouseOnPanel();
            panel._updatePanelVisibility();
        } catch (e) {}
    }
    return GLib.SOURCE_CONTINUE;
}

function _hidePanel(panel) {
    if (panel._destroyed)
        return;
    panel._showHideTimer = 0;

    if (panel._hidden)
        return;

    let horizontal = _isHorizontal(panel);
    let monitor = panel.monitor;
    let params = {
        duration: HIDE_ANIMATION_TIME,
        mode: Clutter.AnimationMode.EASE_OUT_QUAD,
    };
    let destPos;

    if (horizontal) {
        let height = panel.get_height();
        if (panel.panelPosition == Panel.PanelLoc.top)
            destPos = monitor.y - height + 1;
        else
            destPos = monitor.y + monitor.height - 1;
        params["y"] = destPos;
    } else {
        let width = panel.get_width();
        if (panel.panelPosition == Panel.PanelLoc.left)
            destPos = monitor.x - width + 1;
        else
            destPos = monitor.x + monitor.width - 1;
        params["x"] = destPos;
    }

    params["onUpdate"] = () => panel._setClipRegion(true, destPos);
    params["onComplete"] = () => {
        panel._leftBox.hide();
        panel._centerBox.hide();
        panel._rightBox.hide();
    };

    let boxParams = {
        opacity: 0,
        duration: HIDE_BOX_FADE_TIME,
        mode: Clutter.AnimationMode.EASE_OUT_QUAD,
    };

    panel.ease(params);
    panel._leftBox.ease(boxParams);
    panel._centerBox.ease(boxParams);
    panel._rightBox.ease(boxParams);
    panel._hidden = true;
}

function _showPanel(panel) {
    panel._showHideTimer = 0;

    if (panel._disabled)
        return;
    if (!panel._hidden)
        return;

    let horizontal = _isHorizontal(panel);
    let monitor = panel.monitor;
    let params = {
        duration: SHOW_ANIMATION_TIME,
        mode: Clutter.AnimationMode.EASE_OUT_QUAD,
    };
    let origPos, destPos;

    if (horizontal) {
        let height = panel.get_height();
        destPos = _shownY(panel, monitor, height);
        origPos = panel.panelPosition == Panel.PanelLoc.top
            ? monitor.y - height
            : monitor.y + monitor.height;
        params["y"] = destPos;
    } else {
        let width = panel.get_width();
        destPos = _shownX(panel, monitor, width);
        origPos = panel.panelPosition == Panel.PanelLoc.left
            ? monitor.x - width
            : monitor.x + monitor.width;
        params["x"] = destPos;
    }

    params["onUpdate"] = () => panel._setClipRegion(false, origPos);

    let boxParams = {
        opacity: 255,
        duration: SHOW_ANIMATION_TIME * 2,
        mode: Clutter.AnimationMode.EASE_OUT_QUAD,
    };

    panel._leftBox.show();
    panel._centerBox.show();
    panel._rightBox.show();
    panel.ease(params);
    panel._leftBox.ease(boxParams);
    panel._centerBox.ease(boxParams);
    panel._rightBox.ease(boxParams);
    panel._hidden = false;
}

function _patchPanel(panel) {
    if (panel._floatingPatched)
        return false;

    // Fail safe: if Cinnamon changes its panel internals, leave the panel
    // untouched instead of half-patching it.
    let required = [
        "_moveResizePanel", "_showPanel", "_hidePanel", "_mouseOnPanel",
        "_getProperty", "_setClipRegion", "_updatePanelVisibility",
    ];
    for (let name of required) {
        if (typeof panel[name] !== "function") {
            global.logWarning(
                "[floating-panels@dale] Unsupported Cinnamon panel API (missing " +
                name + "); this panel was left unchanged."
            );
            return false;
        }
    }

    // Read the theme's panel colour before our translucent class applies.
    let color = _readBaseColor(panel);
    let orig = {
        moveResize: panel._moveResizePanel,
        show: panel._showPanel,
        hide: panel._hidePanel,
        mouseOnPanel: panel._mouseOnPanel,
        getProperty: panel._getProperty,
    };

    panel._floatingPatched = true;
    panel._floating = {
        orig: orig,
        color: color,
        pointerInZone: false,
    };

    panel.add_style_class_name("floating-panel");
    _applyBackground(panel);

    panel._moveResizePanel = () => {
        let result;
        try {
            result = orig.moveResize.call(panel);
        } catch (e) {
            global.logError(e);
        }
        try {
            _applyGeometry(panel);
        } catch (e) {
            global.logError(e);
        }
        return result;
    };

    panel._showPanel = () => {
        try {
            _showPanel(panel);
        } catch (e) {
            global.logError(e);
        }
    };

    panel._hidePanel = () => {
        try {
            _hidePanel(panel);
        } catch (e) {
            global.logError(e);
        }
    };

    panel._getProperty = (key, type) => {
        let value;
        try {
            value = orig.getProperty.call(panel, key, type);
        } catch (e) {
            value = type === "i" ? 0 : (type === "b" ? false : "");
        }
        if (key === "panels-hide-delay") {
            let ms = Number(value);
            if (!isFinite(ms) || ms < HIDE_DELAY)
                return HIDE_DELAY;
        }
        return value;
    };

    panel._mouseOnPanel = () => {
        try {
            if (orig.mouseOnPanel.call(panel))
                return true;
        } catch (e) {}
        try {
            let [px, py] = global.get_pointer();
            return _pointInRevealZone(panel, px, py);
        } catch (e) {
            return false;
        }
    };

    if (!_state.panels.includes(panel))
        _state.panels.push(panel);

    // Recalculate now that the style class is active.
    try {
        panel._moveResizePanel();
    } catch (e) {
        global.logError(e);
        _unpatchPanel(panel);
        return false;
    }
    return true;
}

function _unpatchPanel(panel) {
    if (!panel || !panel._floatingPatched)
        return;

    let float = panel._floating;
    panel.remove_style_class_name("floating-panel");
    panel.set_style(null);

    panel._moveResizePanel = float.orig.moveResize;
    panel._showPanel = float.orig.show;
    panel._hidePanel = float.orig.hide;
    panel._mouseOnPanel = float.orig.mouseOnPanel;
    panel._getProperty = float.orig.getProperty;
    panel._floatingPatched = false;
    panel._floating = null;

    if (panel._destroyed || !panel.monitor)
        return;

    try {
        float.orig.moveResize.call(panel);
    } catch (e) {
        global.logError(e);
    }
}

function _refreshPanels() {
    let panels = _getPanels();
    for (let panel of panels) {
        if (!panel._floatingPatched) {
            try {
                _patchPanel(panel);
            } catch (e) {
                global.logError(e);
            }
        }
    }
    _state.panels = panels.filter(p => p._floatingPatched);
}

function init(metadata) {
    _state = {
        metadata: metadata,
        panels: [],
        refreshId: 0,
        themeRefreshId: 0,
        settingsId: 0,
        monitorsId: 0,
        themeId: 0,
        pollId: 0,
    };
}

function enable() {
    _state.settingsId = global.settings.connect("changed::panels-enabled", () => {
        _queueRefresh();
    });
    _state.monitorsId = Main.layoutManager.connect("monitors-changed", () => {
        _queueRefresh();
    });
    _state.themeId = Main.themeManager.connect("theme-set", () => {
        _queueThemeRefresh();
    });

    _refreshPanels();
    _state.pollId = GLib.timeout_add(
        GLib.PRIORITY_DEFAULT,
        POINTER_POLL_INTERVAL,
        _pollPointer
    );

    return {};
}

function disable() {
    if (!_state)
        return;

    if (_state.refreshId) {
        GLib.source_remove(_state.refreshId);
        _state.refreshId = 0;
    }
    if (_state.themeRefreshId) {
        GLib.source_remove(_state.themeRefreshId);
        _state.themeRefreshId = 0;
    }
    if (_state.pollId) {
        GLib.source_remove(_state.pollId);
        _state.pollId = 0;
    }
    if (_state.settingsId) {
        global.settings.disconnect(_state.settingsId);
        _state.settingsId = 0;
    }
    if (_state.monitorsId) {
        Main.layoutManager.disconnect(_state.monitorsId);
        _state.monitorsId = 0;
    }
    if (_state.themeId) {
        Main.themeManager.disconnect(_state.themeId);
        _state.themeId = 0;
    }

    for (let panel of _state.panels.slice()) {
        _unpatchPanel(panel);
    }
    _state.panels = [];
    _state = null;
}
