import { registerConnectionCloseHook } from "../../db/connection.js";
import { redactSecrets } from "../../utils/oauth/google.js";
import { executeBackupJob } from "./backupEngine.js";
import { resolveBackupPassphrase } from "./syncConfigService.js";

const SCHEDULE_INTERVALS_MS = {
  hourly: 60 * 60 * 1000,
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
};

export function isBackupScheduleDue(
  config,
  nowMs = Date.now(),
  { isLaunch = false } = {},
) {
  const mode = config?.schedule_mode || config?.scheduleMode || "off";
  if (mode === "on_launch") {
    return Boolean(isLaunch);
  }
  const intervalMs = SCHEDULE_INTERVALS_MS[mode];
  if (!intervalMs) return false;
  const lastAt = config?.last_auto_backup_at || config?.lastAutoBackupAt;
  if (!lastAt) return true;
  const lastMs = Date.parse(lastAt);
  if (Number.isNaN(lastMs)) return true;
  return nowMs - lastMs >= intervalMs;
}

export async function runScheduledBackupsOnce({
  hubDb,
  secretStore,
  driveAdapter,
  rootDir,
  nowMs = Date.now(),
  isLaunch = false,
} = {}) {
  if (!hubDb || !driveAdapter) return [];
  const rows = hubDb.all(
    `SELECT sc.*, u.drive_refresh_token_enc
     FROM sync_configs sc
     JOIN users u ON u.owner_id = sc.owner_id
     WHERE sc.schedule_mode IN ('on_launch', 'hourly', 'daily', 'weekly')
       AND u.drive_refresh_token_enc IS NOT NULL`,
  );

  const results = [];
  for (const row of rows) {
    if (!isBackupScheduleDue(row, nowMs, { isLaunch })) {
      continue;
    }

    try {
      const { encryptionEnabled, passphrase, canary } = resolveBackupPassphrase(
        {
          hubDb,
          secretStore,
          ownerId: row.owner_id,
        },
      );

      const res = await executeBackupJob({
        ownerId: row.owner_id,
        selectionMode: "all",
        includeSubagents: Boolean(row.include_subagents),
        passphrase,
        canary,
        encryptionEnabled,
        rootDir,
        hubDb,
        driveAdapter,
      });

      const completedIso = new Date(nowMs).toISOString();
      hubDb.run(
        "UPDATE sync_configs SET last_auto_backup_at = ?, updated_at = ? WHERE owner_id = ?",
        completedIso,
        completedIso,
        row.owner_id,
      );

      results.push({
        ownerId: row.owner_id,
        status: "completed",
        snapshotId: res.snapshotId,
      });
    } catch (err) {
      results.push({
        ownerId: row.owner_id,
        status: "skipped_or_failed",
        message: redactSecrets(err?.message || "Error"),
      });
    }
  }
  return results;
}

export function startBackupScheduler({
  hubDb,
  secretStore,
  driveAdapter,
  rootDir,
  intervalMs = 5 * 60 * 1000,
} = {}) {
  let running = false;

  const triggerLaunch = () => {
    if (running) return;
    running = true;
    runScheduledBackupsOnce({
      hubDb,
      secretStore,
      driveAdapter,
      rootDir,
      isLaunch: true,
    })
      .catch(() => {})
      .finally(() => {
        running = false;
      });
  };
  const launchTimer = setTimeout(triggerLaunch, 0);
  if (typeof launchTimer.unref === "function") {
    launchTimer.unref();
  }

  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await runScheduledBackupsOnce({
        hubDb,
        secretStore,
        driveAdapter,
        rootDir,
      });
    } catch {
      // ignore background tick errors
    } finally {
      running = false;
    }
  }, intervalMs);

  if (typeof timer.unref === "function") {
    timer.unref();
  }

  const unregister = registerConnectionCloseHook(() => {
    clearTimeout(launchTimer);
    clearInterval(timer);
  });

  return () => {
    clearTimeout(launchTimer);
    clearInterval(timer);
    unregister();
  };
}
