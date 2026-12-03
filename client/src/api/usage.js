import { apiClient } from "./client.js";

/**
 * Fetches live Language Server usage & quota or persisted fallback snapshot.
 * @param {{ refresh?: boolean, signal?: AbortSignal }} [options]
 */
export async function fetchUsageStatus(options = {}) {
  return apiClient("/api/usage", {
    params: {
      refresh: options.refresh ? "true" : undefined,
    },
    signal: options.signal,
  });
}

/**
 * Clears the persisted usage & quota snapshot cache on the server.
 */
export async function clearUsageCache() {
  return apiClient("/api/usage/cache", {
    method: "DELETE",
  });
}

/**
 * Launches the Antigravity IDE on the host machine.
 */
export async function launchAntigravityIde() {
  return apiClient("/api/usage/launch", {
    method: "POST",
  });
}
