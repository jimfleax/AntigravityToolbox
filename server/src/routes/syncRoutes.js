import express from "express";
import { createHttpError } from "../utils/httpError.js";
import { createRateLimiter } from "../middleware/rateLimitMiddleware.js";
import { getSyncInventory } from "../services/drive/syncInventoryService.js";
import {
  getSyncConfig,
  updateSyncConfig,
  resolveBackupPassphrase,
} from "../services/drive/syncConfigService.js";
import {
  executeBackupJob,
  listSnapshots,
  getSnapshotManifest,
  verifySnapshot,
  deleteSnapshot,
} from "../services/drive/backupEngine.js";

const MAX_SELECTION_ARRAY_LEN = 10_000;

function assertStringArray(val, fieldName) {
  if (val === undefined) return [];
  if (
    !Array.isArray(val) ||
    val.length > MAX_SELECTION_ARRAY_LEN ||
    !val.every((v) => typeof v === "string")
  ) {
    throw createHttpError(
      400,
      "VALIDATION_ERROR",
      `${fieldName} must be an array of at most ${MAX_SELECTION_ARRAY_LEN} strings`,
    );
  }
  return val;
}

export function createSyncRouter({ resolveDriveAdapter, rateLimiter } = {}) {
  const router = express.Router();
  const limiter = rateLimiter || createRateLimiter({ limit: 120 });
  router.use(["/sync", "/backups"], limiter);

  function getContext(req) {
    return {
      hubDb: req.app.locals.hubDb,
      secretStore: req.app.locals.secretStore,
      rootDir: req.app.locals.rootDir,
      driveAdapter: resolveDriveAdapter
        ? resolveDriveAdapter(req)
        : req.app.locals.driveAdapter,
      syncJobManager: req.app.locals.syncJobManager,
    };
  }

  router.get("/sync/inventory", async (req, res, next) => {
    try {
      const { hubDb, rootDir } = getContext(req);
      const result = await getSyncInventory({
        rootDir,
        hubDb,
        ownerId: req.ownerId,
        query: req.query,
      });
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.get("/sync/config", (req, res, next) => {
    try {
      const { hubDb } = getContext(req);
      return res.json(getSyncConfig(hubDb, req.ownerId));
    } catch (err) {
      return next(err);
    }
  });

  router.patch("/sync/config", (req, res, next) => {
    try {
      const { hubDb, secretStore, rootDir } = getContext(req);
      const updated = updateSyncConfig({
        hubDb,
        secretStore,
        ownerId: req.ownerId,
        patch: req.body,
        rootDir,
      });
      return res.json(updated);
    } catch (err) {
      return next(err);
    }
  });

  router.post("/backups", (req, res, next) => {
    try {
      const { hubDb, secretStore, rootDir, driveAdapter, syncJobManager } =
        getContext(req);
      const body = req.body || {};

      const selectionMode = body.selectionMode;
      if (selectionMode !== "all" && selectionMode !== "selected") {
        throw createHttpError(
          400,
          "VALIDATION_ERROR",
          "selectionMode must be 'all' or 'selected'",
        );
      }

      const chatIds = assertStringArray(body.chatIds, "chatIds");
      const artifactIds = assertStringArray(body.artifactIds, "artifactIds");
      const skillKeys = assertStringArray(body.skillKeys, "skillKeys");

      if (
        selectionMode === "selected" &&
        chatIds.length === 0 &&
        artifactIds.length === 0 &&
        skillKeys.length === 0
      ) {
        throw createHttpError(
          400,
          "VALIDATION_ERROR",
          "At least one chat, artifact, or skill must be selected",
        );
      }

      if (
        body.includeSubagents !== undefined &&
        typeof body.includeSubagents !== "boolean"
      ) {
        throw createHttpError(
          400,
          "VALIDATION_ERROR",
          "includeSubagents must be a boolean",
        );
      }
      const includeSubagents =
        body.includeSubagents !== undefined ? body.includeSubagents : true;

      const userRow = hubDb.get(
        "SELECT drive_refresh_token_enc FROM users WHERE owner_id = ?",
        req.ownerId,
      );
      if (!userRow?.drive_refresh_token_enc) {
        throw createHttpError(
          400,
          "INTEGRATION_NOT_CONNECTED",
          "Google Drive is not connected",
        );
      }

      const { encryptionEnabled, passphrase, canary } = resolveBackupPassphrase(
        {
          hubDb,
          secretStore,
          ownerId: req.ownerId,
          providedPassphrase: body.passphrase,
        },
      );

      const job = syncJobManager.startJob({
        ownerId: req.ownerId,
        type: "backup",
        runner: ({ signal, updateProgress }) =>
          executeBackupJob({
            ownerId: req.ownerId,
            selectionMode,
            chatIds,
            artifactIds,
            skillKeys,
            includeSubagents,
            passphrase,
            canary,
            encryptionEnabled,
            rootDir,
            hubDb,
            driveAdapter,
            signal,
            updateProgress,
          }),
      });

      return res.status(202).json({
        jobId: job.jobId,
      });
    } catch (err) {
      return next(err);
    }
  });

  router.get("/sync/jobs/:jobId", (req, res, next) => {
    try {
      const { syncJobManager } = getContext(req);
      const job = syncJobManager.getJob(req.ownerId, req.params.jobId);
      if (!job) {
        throw createHttpError(
          404,
          "JOB_NOT_FOUND",
          `Sync job "${req.params.jobId}" not found`,
        );
      }
      return res.json(job);
    } catch (err) {
      return next(err);
    }
  });

  router.get("/sync/jobs/:jobId/events", (req, res, next) => {
    try {
      const { syncJobManager } = getContext(req);
      const subscribed = syncJobManager.subscribe(
        req.ownerId,
        req.params.jobId,
        req,
        res,
      );
      if (!subscribed) {
        throw createHttpError(
          404,
          "JOB_NOT_FOUND",
          `Sync job "${req.params.jobId}" not found`,
        );
      }
      return undefined;
    } catch (err) {
      return next(err);
    }
  });

  router.post("/sync/jobs/:jobId/cancel", (req, res, next) => {
    try {
      const { syncJobManager } = getContext(req);
      const job = syncJobManager.cancelJob(req.ownerId, req.params.jobId);
      if (!job) {
        throw createHttpError(
          404,
          "JOB_NOT_FOUND",
          `Sync job "${req.params.jobId}" not found`,
        );
      }
      return res.json({ jobId: job.jobId, status: job.status });
    } catch (err) {
      return next(err);
    }
  });

  router.get("/sync/snapshots", async (req, res, next) => {
    try {
      const { hubDb, driveAdapter } = getContext(req);
      const result = await listSnapshots({
        hubDb,
        driveAdapter,
        ownerId: req.ownerId,
      });
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.get("/sync/snapshots/:snapshotId", async (req, res, next) => {
    try {
      const { driveAdapter } = getContext(req);
      const result = await getSnapshotManifest({
        driveAdapter,
        ownerId: req.ownerId,
        snapshotId: req.params.snapshotId,
      });
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.post("/sync/snapshots/:snapshotId/verify", async (req, res, next) => {
    try {
      const { driveAdapter } = getContext(req);
      const result = await verifySnapshot({
        driveAdapter,
        ownerId: req.ownerId,
        snapshotId: req.params.snapshotId,
      });
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.delete("/sync/snapshots/:snapshotId", async (req, res, next) => {
    try {
      const { hubDb, driveAdapter } = getContext(req);
      const result = await deleteSnapshot({
        hubDb,
        driveAdapter,
        ownerId: req.ownerId,
        snapshotId: req.params.snapshotId,
      });
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

export default createSyncRouter();
