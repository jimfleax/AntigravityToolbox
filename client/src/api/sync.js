import { apiClient, buildApiUrl } from "./client.js";
import { sanitizeRedirectPath } from "./auth.js";

export function fetchDriveStatus({ refresh = false } = {}) {
  return apiClient("/api/integrations/google-drive/status", {
    params: refresh ? { refresh: "true" } : undefined,
  });
}

export function getDriveConnectUrl(redirectTo = "/sync") {
  const safePath = sanitizeRedirectPath(redirectTo);
  return buildApiUrl("/api/integrations/google-drive", {
    mode: "web",
    redirectTo: safePath,
  });
}

export function createElectronDriveTx() {
  return apiClient("/api/integrations/google-drive/tx", {
    method: "POST",
    body: {},
  });
}

export function disconnectDrive() {
  return apiClient("/api/integrations/google-drive/disconnect", {
    method: "POST",
    body: {},
  });
}

export function fetchSyncInventory(params = {}) {
  return apiClient("/api/sync/inventory", { params });
}

export function fetchSyncConfig() {
  return apiClient("/api/sync/config");
}

export function updateSyncConfig(patch) {
  return apiClient("/api/sync/config", {
    method: "PATCH",
    body: patch,
  });
}

export function startBackup(payload) {
  return apiClient("/api/backups", {
    method: "POST",
    body: payload,
  });
}

export function fetchSyncJob(jobId) {
  return apiClient(`/api/sync/jobs/${encodeURIComponent(jobId)}`);
}

export function getSyncJobEventsUrl(jobId) {
  return buildApiUrl(`/api/sync/jobs/${encodeURIComponent(jobId)}/events`);
}

export function cancelSyncJob(jobId) {
  return apiClient(`/api/sync/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: "POST",
    body: {},
  });
}

export function fetchSnapshots({ refresh = false } = {}) {
  return apiClient("/api/sync/snapshots", {
    params: refresh ? { refresh: "true" } : undefined,
  });
}

export function fetchSnapshotDetail(snapshotId) {
  return apiClient(`/api/sync/snapshots/${encodeURIComponent(snapshotId)}`);
}

export function verifySnapshot(snapshotId) {
  return apiClient(
    `/api/sync/snapshots/${encodeURIComponent(snapshotId)}/verify`,
    {
      method: "POST",
      body: {},
      timeout: 180000,
    },
  );
}

export function deleteSnapshot(snapshotId) {
  return apiClient(`/api/sync/snapshots/${encodeURIComponent(snapshotId)}`, {
    method: "DELETE",
  });
}

export function previewRestore(payload) {
  return apiClient("/api/restore/preview", {
    method: "POST",
    body: payload,
  });
}

export function executeRestore(payload) {
  return apiClient("/api/restore/execute", {
    method: "POST",
    body: payload,
  });
}

export function fetchRestoreJobs() {
  return apiClient("/api/restore/jobs");
}

export function rollbackRestoreJob(restoreId) {
  return apiClient(
    `/api/restore/jobs/${encodeURIComponent(restoreId)}/rollback`,
    {
      method: "POST",
      body: {},
    },
  );
}

export function pruneRollbackSnapshots() {
  return apiClient("/api/restore/rollback-prune", {
    method: "POST",
    body: {},
  });
}
