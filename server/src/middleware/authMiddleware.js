import path from "node:path";
import { sendApiError } from "../utils/httpError.js";
import {
  SESSION_COOKIE_NAME,
  verifyRequestSession,
} from "../services/authService.js";

export function normalizeApiPathname(rawUrl) {
  const pathOnly = String(rawUrl || "/").split("?")[0];
  const collapsed = pathOnly.replace(/\/{2,}/g, "/");
  return path.posix.normalize(collapsed);
}

export function isPublicApiPath(normalizedPath) {
  if (
    normalizedPath === "/api/health" ||
    normalizedPath === "/api/system/preflight"
  ) {
    return true;
  }
  if (
    normalizedPath === "/api/auth" ||
    normalizedPath.startsWith("/api/auth/")
  ) {
    return true;
  }
  if (normalizedPath === "/api/integrations/google-drive/callback") {
    return true;
  }
  return false;
}

export function extractRequestToken(req) {
  const authHeader = req.headers?.authorization;
  if (typeof authHeader === "string") {
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (match && match[1].trim()) {
      return match[1].trim();
    }
  }
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof cookieToken === "string" && cookieToken.trim()) {
    return cookieToken.trim();
  }
  return null;
}

async function authenticateRequest(req, res, next, options = {}) {
  try {
    const token = extractRequestToken(req);
    const hubDb = options.getHubDb
      ? options.getHubDb(req)
      : req.app.locals.hubDb;
    const secretStore = options.getSecretStore
      ? options.getSecretStore(req)
      : req.app.locals.secretStore;

    const session = await verifyRequestSession({ token, hubDb, secretStore });
    if (!session) {
      res.set("Cache-Control", "no-store, max-age=0");
      return sendApiError(
        res,
        401,
        "UNAUTHENTICATED",
        "Authentication required",
      );
    }

    req.ownerId = session.ownerId;
    req.sessionId = session.sessionId;
    req.user = session.user;
    req.driveConnected = session.driveConnected;
    return next();
  } catch (err) {
    return next(err);
  }
}

export function createAuthMiddleware(options = {}) {
  return async (req, res, next) => {
    const normalizedPath = normalizeApiPathname(req.originalUrl || req.url);
    if (isPublicApiPath(normalizedPath)) {
      return next();
    }
    return authenticateRequest(req, res, next, options);
  };
}

export async function requireAuth(req, res, next) {
  return authenticateRequest(req, res, next);
}

export const authMiddleware = createAuthMiddleware();
