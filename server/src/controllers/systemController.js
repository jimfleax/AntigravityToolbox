import fs from "node:fs";
import { getDb, getSummariesDb, closeDb } from "../db/connection.js";
import { getAntigravityPaths } from "../config/paths.js";
import {
  getSystemStatus,
  getSystemConfig,
  updateSystemConfig,
  checkDatabaseIntegrity,
  getStorageBreakdown,
  executeStorageCleanup
} from "../services/systemService.js";

/**
 * Handles fetching full diagnostic status for the Antigravity system.
 * GET /api/system/status
 */
export function getSystemStatusHandler(req, res, next) {
  try {
    const db = req.app.locals.db || getDb();
    const rootDir = req.app.locals.rootDir;
    const status = getSystemStatus(db, rootDir);
    res.json({
      success: true,
      status: "ok",
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
      data: status,
      ...status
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
      config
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
      return res.status(400).json({
        error: {
          message: "Invalid request body: expected JSON object of config updates",
          code: "INVALID_CONFIG_PAYLOAD"
        }
      });
    }

    const rootDir = req.app.locals.rootDir;
    const updated = updateSystemConfig(req.body, rootDir);
    res.json({
      success: true,
      config: updated
    });
  } catch (err) {
    if (err.status === 400 || err.code === "INVALID_CONFIG_UPDATES" || err.code === "INVALID_LAUNCH_CWD_MODE") {
      return res.status(400).json({
        error: {
          message: err.message,
          code: err.code || "INVALID_CONFIG_PAYLOAD"
        }
      });
    }
    next(err);
  }
}

/**
 * Handles executing SQLite PRAGMA quick_check integrity verification.
 * POST /api/system/check-db
 */
export function checkDatabaseHandler(req, res, next) {
  try {
    const db = req.app.locals.db || getDb();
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
    } else {
      closeDb();
    }
    res.json({
      success: true,
      message: "Database connection cache refreshed"
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Handles fetching storage breakdown analytics.
 * GET /api/system/storage
 */
export function getStorageBreakdownHandler(req, res, next) {
  try {
    const rootDir = req.app.locals.rootDir;
    const refresh = req.query.refresh === 'true' || req.query.refresh === true;
    const data = getStorageBreakdown(rootDir, { refresh });
    res.json({
      success: true,
      storage: data,
      ...data
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Handles executing storage cleanup tasks (dryRun or live).
 * POST /api/system/storage/clean
 */
export function storageCleanHandler(req, res, next) {
  try {
    const { target, dryRun } = req.body || {};
    if (!target) {
      return res.status(400).json({
        error: {
          message: 'Cleanup target is required. Allowed targets: tmp, scratches, logs, vacuum, all',
          code: 'MISSING_CLEANUP_TARGET'
        }
      });
    }

    const rootDir = req.app.locals.rootDir;
    const db = req.app.locals.db;
    const result = executeStorageCleanup(target, {
      dryRun: Boolean(dryRun),
      rootDir,
      db
    });

    res.json(result);
  } catch (err) {
    if (err.code === 'INVALID_CLEANUP_TARGET' || err.status === 400) {
      return res.status(400).json({
        error: {
          message: err.message,
          code: err.code || 'INVALID_CLEANUP_TARGET'
        }
      });
    }
    next(err);
  }
}
