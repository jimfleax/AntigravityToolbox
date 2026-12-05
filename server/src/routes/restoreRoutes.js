import crypto from "node:crypto";
import fs from "node:fs";
import express from "express";
import { getAntigravityPaths } from "../config/paths.js";
import { readRollbackRetentionFromDb } from "../db/hubConnection.js";
import { pruneStaleRollbackDirs } from "../services/restore/restoreRollback.js";
import { verifyPassphraseCanary } from "../utils/crypto.js";
import { createHttpError } from "../utils/httpError.js";
import { createRateLimiter } from "../middleware/rateLimitMiddleware.js";
import {
  executeRestore,
  listRestoreJobs,
  previewRestore,
  rollbackRestore,
  validateRestoreExecuteInput,
  validateRestorePreviewInput,
} from "../services/restoreEngine.js";

export function createRestoreRouter({ resolveDriveAdapter, rateLimiter } = {}) {
  const router = express.Router();
  const limiter = rateLimiter || createRateLimiter({ limit: 120 });

  router.use("/restore", limiter, (_req, res, next) => {
    res.set("Cache-Control", "no-store, max-age=0");
    next();
  });

  function getContext(req) {
    return {
      hubDb: req.app.locals.hubDb,
      secretStore: req.app.locals.secretStore,
      rootDir: req.app.locals.rootDir,
      driveAdapter: resolveDriveAdapter
        ? resolveDriveAdapter(req)
        : req.app.locals.driveAdapter,
      syncJobManager: req.app.locals.syncJobManager,
      restorePlanStore: req.app.locals.restorePlanStore,
      presenceLocks: req.app.locals.presenceLocks,
      heldInodes: req.app.locals.heldInodes,
      procLocksPath: req.app.locals.procLocksPath,
      beforeCommitHook: req.app.locals.restoreBeforeCommitHook,
    };
  }

  router.post("/restore/preview", async (req, res, next) => {
    try {
      const ctx = getContext(req);
      const input = validateRestorePreviewInput(req.body);
      const result = await previewRestore({
        ownerId: req.ownerId,
        ...input,
        hubDb: ctx.hubDb,
        driveAdapter: ctx.driveAdapter,
        rootDir: ctx.rootDir,
        restorePlanStore: ctx.restorePlanStore,
        heldInodes: ctx.heldInodes,
        procLocksPath: ctx.procLocksPath,
      });
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.post("/restore/execute", (req, res, next) => {
    try {
      const ctx = getContext(req);
      const input = validateRestoreExecuteInput(req.body);

      const userRow = ctx.hubDb.get(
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

      const plan = ctx.restorePlanStore.consumePlan(req.ownerId, input.planId);

      if (plan.encryptionEnabled) {
        if (!input.passphrase) {
          throw createHttpError(
            400,
            "PASSPHRASE_REQUIRED",
            "Passphrase is required to execute encrypted restore",
          );
        }
        if (
          plan.canary &&
          !verifyPassphraseCanary(plan.canary, input.passphrase)
        ) {
          throw createHttpError(
            400,
            "INVALID_PASSPHRASE",
            "Incorrect encryption passphrase for snapshot",
          );
        }
      }

      const restoreId = `rest_${crypto.randomUUID()}`;
      const job = ctx.syncJobManager.startJob({
        ownerId: req.ownerId,
        type: "restore",
        restoreId,
        runner: ({ signal, updateProgress }) =>
          executeRestore({
            restoreId,
            ownerId: req.ownerId,
            plan,
            conflictPolicy: input.conflictPolicy,
            pathRemaps: input.pathRemaps,
            itemOverrides: input.itemOverrides,
            passphrase: input.passphrase,
            hubDb: ctx.hubDb,
            driveAdapter: ctx.driveAdapter,
            rootDir: ctx.rootDir,
            heldInodes: ctx.heldInodes,
            procLocksPath: ctx.procLocksPath,
            beforeCommitHook: ctx.beforeCommitHook,
            signal,
            updateProgress,
          }),
      });

      return res.status(202).json({
        jobId: job.jobId,
        restoreId,
      });
    } catch (err) {
      return next(err);
    }
  });

  router.get("/restore/jobs", async (req, res, next) => {
    try {
      const ctx = getContext(req);
      return res.json(
        await listRestoreJobs({ hubDb: ctx.hubDb, ownerId: req.ownerId }),
      );
    } catch (err) {
      return next(err);
    }
  });

  router.post("/restore/jobs/:restoreId/rollback", async (req, res, next) => {
    try {
      const ctx = getContext(req);
      const result = await rollbackRestore({
        restoreId: req.params.restoreId,
        ownerId: req.ownerId,
        hubDb: ctx.hubDb,
        rootDir: ctx.rootDir,
        heldInodes: ctx.heldInodes,
        procLocksPath: ctx.procLocksPath,
      });
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.post("/restore/rollback-prune", (req, res, next) => {
    try {
      const ctx = getContext(req);
      const paths = getAntigravityPaths(ctx.rootDir);
      const retention = readRollbackRetentionFromDb(ctx.hubDb);
      const pruned = pruneStaleRollbackDirs({
        rollbackRoot: paths.hub.rollbackDir,
        ...retention,
      });
      let remainingCount = 0;
      if (fs.existsSync(paths.hub.rollbackDir)) {
        remainingCount = fs
          .readdirSync(paths.hub.rollbackDir, { withFileTypes: true })
          .filter((entry) => entry.isDirectory()).length;
      }
      return res.json({ pruned, remainingCount });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

export default createRestoreRouter();
