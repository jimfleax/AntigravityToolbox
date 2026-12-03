import * as React from "react";

export const SETTINGS_STORAGE_KEY = "agy_settings";
const SETTINGS_CHANGE_EVENT = "agy:settings-changed";

function emitSettingsChange(nextSettings) {
  if (
    typeof window !== "undefined" &&
    typeof window.dispatchEvent === "function"
  ) {
    window.dispatchEvent(
      new CustomEvent(SETTINGS_CHANGE_EVENT, { detail: nextSettings }),
    );
  }
}

export const DEFAULT_CLIENT_SETTINGS = Object.freeze({
  defaultLandingPage: "/", // '/' | '/conversations'
  conversationsDefaultView: "conversations", // 'conversations' | 'projects'
  artifactsDefaultView: "split", // 'split' | 'grid'
  pageSize: 15, // 10 | 15 | 25 | 50
  thoughtLinesAutoExpand: false,
  toolCallsAutoExpand: false,
  pollingIntervalMs: 5000, // 3000 | 5000 | 15000 | 0
  refetchOnWindowFocus: false,
  animationsEnabled: true,
  hideSubagentsByDefault: true,
});

/**
 * Resolves the React Query refetchInterval from client settings.
 * Returns `false` when polling is disabled (0), otherwise the configured ms (default 5000).
 * @param {object|null|undefined} settings
 * @returns {number|false}
 */
export function resolvePollingInterval(settings) {
  return settings?.pollingIntervalMs === 0
    ? false
    : (settings?.pollingIntervalMs ?? 5000);
}

/**
 * Safely reads settings from localStorage merged with defaults.
 * @returns {typeof DEFAULT_CLIENT_SETTINGS}
 */
export function getStoredSettings() {
  if (typeof window === "undefined") return { ...DEFAULT_CLIENT_SETTINGS };
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CLIENT_SETTINGS };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ...DEFAULT_CLIENT_SETTINGS };
    }
    return { ...DEFAULT_CLIENT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_CLIENT_SETTINGS };
  }
}

/**
 * Triggers file download of the settings object as JSON.
 * @param {object} settings
 * @returns {string} Stringified JSON
 */
export function exportSettingsJson(settings) {
  const jsonStr = JSON.stringify(settings, null, 2);
  if (typeof document !== "undefined") {
    const blob = new Blob([jsonStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `agy-settings-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
  return jsonStr;
}

/**
 * Parses and validates an uploaded JSON settings string.
 * @param {string} jsonStr
 * @returns {{ success: boolean, settings?: object, error?: string }}
 */
export function importSettingsJson(jsonStr) {
  try {
    if (!jsonStr || typeof jsonStr !== "string") {
      throw new Error("Input must be a valid JSON string");
    }
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Settings file must contain a JSON object");
    }
    const merged = { ...DEFAULT_CLIENT_SETTINGS, ...parsed };
    if (typeof window !== "undefined") {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(merged));
    }
    return { success: true, settings: merged };
  } catch (err) {
    return {
      success: false,
      error: err.message || "Failed to parse JSON settings",
    };
  }
}

/**
 * Custom hook managing browser localStorage settings synced with React state.
 */
export function useSettings() {
  const [settings, setSettings] = React.useState(getStoredSettings);

  // Sync across tabs via 'storage' and across mounted hooks in the same tab via custom event
  React.useEffect(() => {
    if (typeof window === "undefined") return;

    const handleStorage = (event) => {
      if (event.key === SETTINGS_STORAGE_KEY && event.newValue) {
        try {
          const parsed = JSON.parse(event.newValue);
          setSettings({ ...DEFAULT_CLIENT_SETTINGS, ...parsed });
        } catch {
          // ignore corrupted external storage writes
        }
      }
    };

    const handleLocalSync = (event) => {
      if (event?.detail && typeof event.detail === "object") {
        setSettings(event.detail);
      }
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener(SETTINGS_CHANGE_EVENT, handleLocalSync);
    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener(SETTINGS_CHANGE_EVENT, handleLocalSync);
    };
  }, []);

  const updateSettings = React.useCallback((partial) => {
    const next = { ...getStoredSettings(), ...partial };
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota/private browsing errors
    }
    setSettings(next);
    emitSettingsChange(next);
  }, []);

  const updateSetting = React.useCallback(
    (key, val) => {
      updateSettings({ [key]: val });
    },
    [updateSettings],
  );

  const resetDefaults = React.useCallback(() => {
    try {
      window.localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify(DEFAULT_CLIENT_SETTINGS),
      );
    } catch {
      // ignore
    }
    setSettings(DEFAULT_CLIENT_SETTINGS);
    emitSettingsChange(DEFAULT_CLIENT_SETTINGS);
  }, []);

  const handleExport = React.useCallback(() => {
    return exportSettingsJson(settings);
  }, [settings]);

  const handleImport = React.useCallback((jsonStr) => {
    const res = importSettingsJson(jsonStr);
    if (res.success && res.settings) {
      setSettings(res.settings);
      emitSettingsChange(res.settings);
    }
    return res;
  }, []);

  return {
    settings,
    updateSetting,
    updateSettings,
    resetDefaults,
    exportSettingsJson: handleExport,
    importSettingsJson: handleImport,
  };
}
