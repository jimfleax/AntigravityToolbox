import fs from "node:fs";
import path from "node:path";
import { screen } from "electron";

/**
 * Manages window position, dimensions, and state persistence.
 */
export function initWindowState(app, options = {}) {
  const defaultWidth = options.defaultWidth || 1280;
  const defaultHeight = options.defaultHeight || 820;
  const configPath = path.join(app.getPath("userData"), "window-state.json");

  let state = {
    width: defaultWidth,
    height: defaultHeight,
    x: undefined,
    y: undefined,
    isMaximized: false,
  };

  try {
    if (fs.existsSync(configPath)) {
      const data = JSON.parse(fs.readFileSync(configPath, "utf8"));
      if (typeof data === "object" && data !== null) {
        state = { ...state, ...data };
      }
    }
  } catch (err) {
    console.warn(
      "[windowState] Failed to read window-state.json, falling back to defaults:",
      err.message,
    );
  }

  // Validate state bounds against available displays
  function hasValidBounds() {
    if (state.x === undefined || state.y === undefined) {
      return false;
    }
    const displays = screen.getAllDisplays();
    return displays.some((display) => {
      const { x, y, width, height } = display.bounds;
      return (
        state.x >= x &&
        state.y >= y &&
        state.x + state.width <= x + width + 100 &&
        state.y + state.height <= y + height + 100
      );
    });
  }

  if (!hasValidBounds()) {
    state.x = undefined;
    state.y = undefined;
  }

  let saveTimeout = null;
  function saveState(window) {
    if (!window || window.isDestroyed()) return;

    try {
      const isMax = window.isMaximized();
      state.isMaximized = isMax;

      if (!isMax) {
        const bounds = window.getBounds();
        state.x = bounds.x;
        state.y = bounds.y;
        state.width = bounds.width;
        state.height = bounds.height;
      }

      fs.writeFileSync(configPath, JSON.stringify(state, null, 2), "utf8");
    } catch (err) {
      console.warn("[windowState] Failed to save window state:", err.message);
    }
  }

  function track(window) {
    const debouncedSave = () => {
      if (saveTimeout) clearTimeout(saveTimeout);
      saveTimeout = setTimeout(() => saveState(window), 500);
    };

    window.on("resize", debouncedSave);
    window.on("move", debouncedSave);
    window.on("close", () => saveState(window));
  }

  return {
    state,
    track,
  };
}
