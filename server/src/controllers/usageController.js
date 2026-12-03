import {
  getUsageAndQuota,
  clearCachedUsageSnapshot,
  launchAntigravityIde,
} from "../services/usage/usageService.js";

function resolveUsageService(req) {
  return (
    req.app.locals.usageService || {
      getUsageAndQuota,
      clearCachedUsageSnapshot,
      launchAntigravityIde,
    }
  );
}

/**
 * Fetches live Antigravity Language Server usage & quota, or cached fallback when offline.
 * GET /api/usage
 */
export async function getUsageStatusHandler(req, res, next) {
  try {
    const service = resolveUsageService(req);
    const forceRefresh =
      req.query.refresh === "true" || req.query.refresh === true;
    const result = await service.getUsageAndQuota({
      hubDb: req.app.locals.hubDb,
      forceRefresh,
    });
    res.set("Cache-Control", "no-store, max-age=0");
    res.json({
      success: true,
      ...result,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Clears the persisted usage & quota snapshot cache in hub.db.
 * DELETE /api/usage/cache
 */
export function clearUsageCacheHandler(req, res, next) {
  try {
    const service = resolveUsageService(req);
    const cleared = Boolean(
      service.clearCachedUsageSnapshot(req.app.locals.hubDb),
    );
    res.json({
      success: true,
      cleared,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Launches Antigravity IDE detached so the Language Server becomes available.
 * POST /api/usage/launch
 */
export function launchAntigravityHandler(req, res, next) {
  try {
    const service = resolveUsageService(req);
    const result = service.launchAntigravityIde();
    res.json({
      success: true,
      ...result,
    });
  } catch (err) {
    next(err);
  }
}
