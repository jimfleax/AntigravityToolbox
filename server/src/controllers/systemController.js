import fs from "node:fs";
import {
  getSummariesDb,
  getWritableDb,
  closeSummariesConnections,
} from "../db/connection.js";
import { getAntigravityPaths } from "../config/paths.js";
import {
  evaluateBootReadiness,
  getSystemStatus,
  getSystemConfig,
  updateSystemConfig,
  checkDatabaseIntegrity,
  getStorageBreakdown,
  executeStorageCleanup,
} from "../services/systemService.js";
import {
  sendApiError,
  resolveRequestDb,
  resolveOptionalRequestDb,
} from "../utils/httpError.js";

/**
 * Handles public boot-time readiness preflight check for crucial Antigravity paths and files.
 * GET /api/system/preflight
 */
export function getSystemPreflightHandler(req, res, next) {
  try {
    res.set("Cache-Control", "no-store, max-age=0");
    const rootDir = req.app.locals.rootDir;
    const db = req.app.locals.db || null;
    const readiness = evaluateBootReadiness({ db, rootDir });
    if (readiness.ready && typeof req.app.locals.promoteDeferredHubDb === "function") {
      try {
        req.app.locals.promoteDeferredHubDb();
      } catch (promoteErr) {
        console.warn("[Preflight] Failed to promote deferred hub.db:", promoteErr?.message);
      }
    }
    res.json({
      success: true,
      ...readiness,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Handles fetching full diagnostic status for the Antigravity system.
 * GET /api/system/status
 */
export async function getSystemStatusHandler(req, res, next) {
  try {
    const rootDir = req.app.locals.rootDir;
    const db = resolveOptionalRequestDb(req);
    const status = await getSystemStatus(db, rootDir);
    res.json({
      success: true,
      status: "ok",
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
      data: status,
      ...status,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Handles fetching persistent server configuration from hub-config.json.
 * GET /api/system/config
 */
export function getSystemConfigHandler(req, res, next) {
  try {
    const rootDir = req.app.locals.rootDir;
    const config = getSystemConfig(rootDir);
    res.json({
      success: true,
      config,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Handles updating persistent server configuration in hub-config.json.
 * POST /api/system/config
 */
export function updateSystemConfigHandler(req, res, next) {
  try {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return sendApiError(
        res,
        400,
        "INVALID_CONFIG_PAYLOAD",
        "Invalid request body: expected JSON object of config updates",
      );
    }

    const rootDir = req.app.locals.rootDir;
    const updated = updateSystemConfig(req.body, rootDir);
    res.json({
      success: true,
      config: updated,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Handles executing SQLite PRAGMA quick_check integrity verification.
 * POST /api/system/check-db
 */
export function checkDatabaseHandler(req, res, next) {
  try {
    const db = resolveRequestDb(req);
    const result = checkDatabaseIntegrity(db);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

/**
 * Handles refreshing cached database connection instances.
 * POST /api/system/refresh-db
 */
export function refreshDatabaseHandler(req, res, next) {
  try {
    const rootDir = req.app.locals.rootDir;
    const paths = getAntigravityPaths(rootDir);
    if (fs.existsSync(paths.cli.summariesDb)) {
      getSummariesDb({ refresh: true, rootDir });
      getWritableDb({ refresh: true, rootDir });
    } else {
      closeSummariesConnections({ rootDir });
    }
    res.json({
      success: true,
      message: "Database connection cache refreshed",
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Handles fetching storage breakdown analytics.
 * GET /api/system/storage
 */
export async function getStorageBreakdownHandler(req, res, next) {
  try {
    const rootDir = req.app.locals.rootDir;
    const refresh = req.query.refresh === "true" || req.query.refresh === true;
    const data = await getStorageBreakdown(rootDir, { refresh });
    res.json({
      success: true,
      storage: data,
      ...data,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Handles executing storage cleanup tasks (dryRun or live).
 * POST /api/system/storage/clean
 */
export async function storageCleanHandler(req, res, next) {
  try {
    const { target, dryRun } = req.body || {};
    if (!target) {
      return sendApiError(
        res,
        400,
        "MISSING_CLEANUP_TARGET",
        "Cleanup target is required. Allowed targets: tmp, scratches, logs, vacuum, all",
      );
    }

    const rootDir = req.app.locals.rootDir;
    const db = req.app.locals.db;
    const result = await executeStorageCleanup(target, {
      dryRun: Boolean(dryRun),
      rootDir,
      db,
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
}
