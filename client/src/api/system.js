import { apiClient } from "./client.js";

/**
 * Public boot-time readiness check verifying crucial local Antigravity paths and files.
 */
export async function fetchSystemPreflight(options = {}) {
  return apiClient("/api/system/preflight", {
    skipAuthRedirect: true,
    timeout: options.timeout ?? 8000,
    signal: options.signal,
  });
}

/**
 * Fetch real-time system diagnostics (driver, database, paths, terminal, system).
 */
export async function fetchSystemStatus() {
  return apiClient("/api/system/status");
}

/**
 * Fetch persistent server configuration from hub-config.json.
 */
export async function fetchSystemConfig() {
  return apiClient("/api/system/config");
}

/**
 * Update persistent server configuration in hub-config.json.
 * @param {Record<string, any>} config
 */
export async function updateSystemConfig(config) {
  return apiClient("/api/system/config", {
    method: "POST",
    body: config,
  });
}

/**
 * Run SQLite PRAGMA quick_check integrity verification.
 */
export async function checkDatabaseIntegrity() {
  return apiClient("/api/system/check-db", {
    method: "POST",
  });
}

/**
 * Refresh cached database connection instance.
 */
export async function refreshDatabaseConnection() {
  return apiClient("/api/system/refresh-db", {
    method: "POST",
  });
}

/**
 * Prune stale presence lock files that are no longer held by running processes.
 * @param {object} [options]
 * @param {boolean} [options.dryRun=false]
 */
export async function prunePresenceLocks(options = {}) {
  return apiClient("/api/presence/prune", {
    method: "POST",
    body: options,
  });
}

/**
 * Fetch storage analytics breakdown across ~/.gemini categories.
 * @param {object} [options]
 * @param {boolean} [options.refresh=false]
 */
export async function fetchStorageBreakdown(options = {}) {
  return apiClient("/api/system/storage", {
    params: {
      refresh: options.refresh ? "true" : undefined,
    },
  });
}

/**
 * Execute or preflight dry-run storage cleanup.
 * @param {object} params
 * @param {'tmp'|'scratches'|'logs'|'vacuum'|'all'} params.target
 * @param {boolean} [params.dryRun=false]
 */
export async function executeStorageClean({ target, dryRun = false }) {
  return apiClient("/api/system/storage/clean", {
    method: "POST",
    body: { target, dryRun },
  });
}

/**
 * Open host directory in default OS file manager.
 * @param {string} dirPath
 */
export async function openDirectoryInFileManager(dirPath) {
  return apiClient("/api/operations/open-directory", {
    method: "POST",
    body: { path: dirPath },
  });
}

/**
 * Open host directory in configured terminal emulator.
 * @param {string} dirPath
 * @param {object} [options]
 * @param {string} [options.terminalCommand]
 */
export async function openDirectoryInTerminal(dirPath, options = {}) {
  return apiClient("/api/operations/open-terminal-directory", {
    method: "POST",
    body: {
      path: dirPath,
      ...(options.terminalCommand
        ? { terminalCommand: options.terminalCommand }
        : {}),
    },
  });
}
