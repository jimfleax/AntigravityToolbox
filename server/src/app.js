import express from "express";
import cors from "cors";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { doubleCsrf } from "csrf-csrf";
import crypto from "node:crypto";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createApiRouter } from "./routes/api.js";
import { createAuthRouter } from "./routes/authRoutes.js";
import { createIntegrationRouter } from "./routes/integrationRoutes.js";
import { createSyncRouter } from "./routes/syncRoutes.js";
import { createRestoreRouter } from "./routes/restoreRoutes.js";
import { createRestorePlanStore } from "./services/restore/restorePlanStore.js";
import { authMiddleware } from "./middleware/authMiddleware.js";
import { SESSION_COOKIE_NAME } from "./services/authService.js";
import {
  createApiRateLimitOptions,
  createAuthRateLimitOptions,
  createTxPollRateLimitOptions,
  createSensitiveRateLimitOptions,
} from "./middleware/rateLimitMiddleware.js";
import { getHubDb, openHubDb } from "./db/hubConnection.js";
import { getAntigravityPaths } from "./config/paths.js";
import { createSecretStore } from "./utils/secretStore.js";
import {
  OAuthNotConfiguredError,
  TokenRevokedError,
  redactSecrets,
} from "./utils/oauth/google.js";
import { sendApiError } from "./utils/httpError.js";
import { LOOPBACK_ORIGIN_REGEX, isLoopbackOrigin } from "./utils/network.js";
import { createSyncJobManager } from "./services/drive/syncJobManager.js";
import {
  clearDriveCredentials,
  createHubDriveCredentialProvider,
  createDriveStorageAdapter,
} from "./services/drive/driveAdapter.js";
import { startBackupScheduler } from "./services/drive/backupScheduler.js";

export { LOOPBACK_ORIGIN_REGEX, isLoopbackOrigin };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Blocks state-changing /api requests carrying untrusted or malformed Origin or Referer headers.
 */
export function requireLoopbackOriginOnMutations(req, res, next) {
  if (!MUTATING_METHODS.has(req.method)) {
    return next();
  }

  const origin = req.headers.origin;
  if (origin !== undefined && !isLoopbackOrigin(origin)) {
    return sendApiError(
      res,
      403,
      "FORBIDDEN_ORIGIN",
      "Cross-Origin Request Blocked by Antigravity Toolbox Security Policy",
    );
  }

  const referer = req.headers.referer;
  if (referer !== undefined) {
    let refererOrigin;
    try {
      refererOrigin = new URL(referer).origin;
    } catch {
      refererOrigin = null;
    }
    if (!refererOrigin || !isLoopbackOrigin(refererOrigin)) {
      return sendApiError(
        res,
        403,
        "FORBIDDEN_ORIGIN",
        "Cross-Origin Referer Blocked by Antigravity Toolbox Security Policy",
      );
    }
  }

  return next();
}

export function createApp(dependencies = {}) {
  const app = express();

  const diKeys = [
    "db",
    "presenceLocks",
    "heldInodes",
    "procLocksPath",
    "rootDir",
    "spawnFn",
    "hubDb",
    "secretStore",
    "secretProvider",
    "driveAdapter",
    "oauthProvider",
    "electronHooks",
    "usageService",
    "env",
  ];
  for (const key of diKeys) {
    if (dependencies[key] !== undefined) {
      app.locals[key] = dependencies[key];
    }
  }

  const isVitest = Boolean(
    process.env.VITEST || process.env.NODE_ENV === "test",
  );
  if (app.locals.secretStore === undefined) {
    app.locals.secretStore = createSecretStore({
      rootDir: app.locals.rootDir,
      secretProvider: app.locals.secretProvider,
      env: app.locals.env || process.env,
    });
  }

  const startSchedulerIfEnabled = () => {
    if (
      !isVitest &&
      dependencies.enableScheduler === true &&
      !app.locals._schedulerStarted
    ) {
      app.locals._schedulerStarted = true;
      const schedulerAdapter =
        app.locals.driveAdapter ||
        createDriveStorageAdapter({
          credentialProvider: createHubDriveCredentialProvider({
            hubDb: app.locals.hubDb,
            secretStore: app.locals.secretStore,
          }),
          hubDb: app.locals.hubDb,
          secretStore: app.locals.secretStore,
          env: app.locals.env || process.env,
        });
      startBackupScheduler({
        hubDb: app.locals.hubDb,
        secretStore: app.locals.secretStore,
        driveAdapter: schedulerAdapter,
        rootDir: app.locals.rootDir,
      });
    }
  };

  if (app.locals.hubDb === undefined) {
    if (isVitest && !app.locals.rootDir && !process.env.ANTIGRAVITY_DATA_DIR) {
      app.locals.hubDb = openHubDb({ path: ":memory:" });
    } else {
      const resolvedPaths = getAntigravityPaths(app.locals.rootDir);
      if (!fs.existsSync(resolvedPaths.geminiRoot)) {
        // Defer creating ~/.gemini/antigravity-hub/hub.db until Antigravity's root folder exists
        app.locals.hubDb = openHubDb({ path: ":memory:" });
        app.locals._hubDbDeferred = true;
      } else {
        try {
          app.locals.hubDb = getHubDb({ rootDir: app.locals.rootDir });
        } catch {
          app.locals.hubDb = openHubDb({ path: ":memory:" });
          app.locals._hubDbDeferred = true;
        }
      }
    }
  }

  app.locals.promoteDeferredHubDb = () => {
    if (!app.locals._hubDbDeferred) return;
    const resolvedPaths = getAntigravityPaths(app.locals.rootDir);
    if (!fs.existsSync(resolvedPaths.geminiRoot)) return;
    const previousDb = app.locals.hubDb;
    const realHubDb = getHubDb({ rootDir: app.locals.rootDir });
    app.locals.hubDb = realHubDb;
    app.locals._hubDbDeferred = false;
    app.locals._defaultDriveAdapter = null;
    app.locals.syncJobManager =
      dependencies.syncJobManager ||
      createSyncJobManager({ hubDb: app.locals.hubDb });
    if (previousDb && typeof previousDb.close === "function") {
      try {
        previousDb.close();
      } catch {}
    }
    startSchedulerIfEnabled();
  };

  function resolveDriveAdapter(req) {
    if (req.app.locals.driveAdapter !== undefined) {
      return req.app.locals.driveAdapter;
    }
    if (!req.app.locals._defaultDriveAdapter) {
      const credentialProvider = createHubDriveCredentialProvider({
        hubDb: req.app.locals.hubDb,
        secretStore: req.app.locals.secretStore,
      });
      req.app.locals._defaultDriveAdapter = createDriveStorageAdapter({
        credentialProvider,
        hubDb: req.app.locals.hubDb,
        secretStore: req.app.locals.secretStore,
        env: req.app.locals.env || process.env,
      });
    }
    return req.app.locals._defaultDriveAdapter;
  }

  app.locals.syncJobManager =
    dependencies.syncJobManager ||
    createSyncJobManager({
      hubDb: app.locals.hubDb,
    });
  app.locals.restorePlanStore =
    dependencies.restorePlanStore || createRestorePlanStore();

  if (!app.locals._hubDbDeferred) {
    startSchedulerIfEnabled();
  }

  app.use(
    cors({
      origin: (origin, callback) => {
        if (origin === undefined || isLoopbackOrigin(origin)) {
          return callback(null, true);
        }
        const err = new Error(
          "Cross-Origin Request Blocked by Antigravity Toolbox Security Policy",
        );
        err.status = 403;
        err.code = "FORBIDDEN_ORIGIN";
        return callback(err);
      },
      methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      credentials: true,
    }),
  );

  // Collapse duplicate slashes on /api requests BEFORE origin/auth/body-parser guards
  app.use((req, _res, next) => {
    if (typeof req.url === "string" && req.url.includes("//")) {
      const [pathname, search = ""] = req.url.split("?");
      const collapsed = pathname.replace(/\/{2,}/g, "/");
      req.url = search ? `${collapsed}?${search}` : collapsed;
    }
    next();
  });

  if (process.env.NODE_ENV !== "test") {
    app.use(morgan("dev"));
  }

  const fallbackCsrfSecretBytes = crypto.randomBytes(32);
  const { doubleCsrfProtection } = doubleCsrf({
    cookieName: "agy_csrf",
    cookieOptions: {
      sameSite: "lax",
      path: "/",
      httpOnly: true,
      secure: false,
    },
    getSecret: (req) => {
      const bytes =
        req?.app?.locals?.secretStore?.getAuthSecretBytes?.() ||
        dependencies?.secretStore?.getAuthSecretBytes?.() ||
        fallbackCsrfSecretBytes;
      return Buffer.from(bytes).toString("hex");
    },
    getSessionIdentifier: (req) =>
      typeof req.cookies?.[SESSION_COOKIE_NAME] === "string" &&
      req.cookies[SESSION_COOKIE_NAME]
        ? req.cookies[SESSION_COOKIE_NAME]
        : "anonymous",
    getCsrfTokenFromRequest: (req) => req.headers["x-csrf-token"],
    errorConfig: {
      statusCode: 403,
      message: "Invalid or missing CSRF token",
      code: "CSRF_TOKEN_INVALID",
    },
    skipCsrfProtection: (req) => {
      const auth = req.headers?.authorization;
      if (
        typeof auth === "string" &&
        /^bearer\s/i.test(auth) &&
        auth.slice(6).trim().length > 0
      ) {
        return true;
      }
      return !req.cookies?.[SESSION_COOKIE_NAME];
    },
  });

  const rateLimitOverrides =
    dependencies.rateLimit && typeof dependencies.rateLimit === "object"
      ? dependencies.rateLimit
      : {};
  const apiLimiter = rateLimit(createApiRateLimitOptions(rateLimitOverrides));
  const apiRouterLimiter = rateLimit(
    createApiRateLimitOptions(rateLimitOverrides),
  );
  const authLimiter = rateLimit(createAuthRateLimitOptions(rateLimitOverrides));
  const txPollLimiter = rateLimit(
    createTxPollRateLimitOptions(rateLimitOverrides),
  );
  const sensitiveLimiter = rateLimit(
    createSensitiveRateLimitOptions(rateLimitOverrides),
  );

  // Scope cookie parsing, origin checks, rate limiting, double-submit CSRF, and auth strictly to /api
  const apiRouter = express.Router();
  apiRouter.use(requireLoopbackOriginOnMutations);
  apiRouter.use(cookieParser());
  apiRouter.use(express.json());
  apiRouter.use(apiLimiter);
  apiRouter.use(doubleCsrfProtection);
  apiRouter.use(authMiddleware);

  // 1. Health check endpoint
  apiRouter.get("/health", (req, res) => {
    res.json({
      status: "ok",
      timestamp: new Date().toISOString(),
      service: "antigravity-toolbox-server",
    });
  });

  // 2. Mount Auth, Integration, Sync & API routers
  apiRouter.use(
    "/auth",
    createAuthRouter({ rateLimiter: authLimiter, txPollLimiter }),
  );
  apiRouter.use(
    "/integrations",
    createIntegrationRouter({
      resolveDriveAdapter,
      rateLimiter: sensitiveLimiter,
    }),
  );
  apiRouter.use(
    createSyncRouter({ resolveDriveAdapter, rateLimiter: sensitiveLimiter }),
  );
  apiRouter.use(
    createRestoreRouter({ resolveDriveAdapter, rateLimiter: sensitiveLimiter }),
  );
  apiRouter.use(createApiRouter({ rateLimiter: apiRouterLimiter }));

  // 3. API 404 Guard: Ensure unknown /api or /api/* routes return JSON 404, never index.html
  apiRouter.use((req, res) => {
    return sendApiError(
      res,
      404,
      "NOT_FOUND",
      `API endpoint not found: ${req.method} ${req.originalUrl || req.path}`,
    );
  });

  app.use("/api", apiRouter);

  // 4. Production Static File & SPA Fallback
  const defaultDistDir = path.resolve(__dirname, "../../client/dist");
  const clientDistDir = dependencies.clientDistDir || defaultDistDir;
  const shouldServeStatic =
    dependencies.serveStatic !== false && fs.existsSync(clientDistDir);

  if (shouldServeStatic) {
    // Serve static frontend assets (css, js, images, fonts)
    app.use(express.static(clientDistDir));

    // SPA fallback: any non-API GET route returns index.html
    app.get("*", sensitiveLimiter, (req, res, next) => {
      const indexPath = path.join(clientDistDir, "index.html");
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        next();
      }
    });
  }

  // 5. Global Error Handler
  app.use((err, req, res, next) => {
    if (res.headersSent) {
      return next(err);
    }
    if (err instanceof TokenRevokedError) {
      const targetOwnerId = err.ownerId || req.ownerId;
      if (
        targetOwnerId &&
        req.app.locals.hubDb &&
        typeof req.app.locals.hubDb.run === "function"
      ) {
        try {
          clearDriveCredentials(req.app.locals.hubDb, targetOwnerId);
        } catch {}
      }
      return sendApiError(
        res,
        401,
        "INTEGRATION_ERROR",
        "Google Drive authorization was revoked or expired. Please reconnect Drive.",
      );
    }
    if (
      err instanceof OAuthNotConfiguredError ||
      err?.code === "OAUTH_NOT_CONFIGURED"
    ) {
      return sendApiError(
        res,
        503,
        "OAUTH_NOT_CONFIGURED",
        "Google OAuth credentials are not configured",
      );
    }
    const status = err.status || 500;
    const safeMessage =
      status >= 500
        ? "Internal Server Error"
        : redactSecrets(err.message || "Request failed");
    const safeDetails = status >= 500 ? {} : err.details || {};
    if (status >= 500) {
      console.error("Unhandled server error:", redactSecrets(err));
    }
    return sendApiError(
      res,
      status,
      err.code || "INTERNAL_ERROR",
      safeMessage,
      {
        retryable: Boolean(err.retryable),
        details: safeDetails,
      },
    );
  });

  return app;
}
