import express from "express";
import {
  isHttpsRequest,
  sanitizeRedirectTo,
} from "../services/authService.js";
import {
  INTEGRATION_STATE_COOKIE_NAME,
  initiateWebDriveConnect,
  initiateElectronDriveTx,
  handleDriveCallback,
  getDriveStatus,
  disconnectDrive,
} from "../services/drive/driveIntegrationService.js";
import {
  createDefaultOAuthProvider,
  renderElectronOAuthHtml,
} from "../utils/oauth/google.js";
import { sealCookieValue } from "../utils/crypto.js";
import { createRateLimiter } from "../middleware/rateLimitMiddleware.js";

const ALLOWED_INTEGRATION_REDIRECT_PATHS = new Map([
  ["/", "/"],
  ["/sync", "/sync"],
  ["/settings", "/settings"],
  ["/conversations", "/conversations"],
  ["/artifacts", "/artifacts"],
  ["/skills", "/skills"],
  ["/usage", "/usage"],
  ["/signin", "/signin"],
]);

function resolveSafeIntegrationRedirect(rawRedirectUrl) {
  const fallback = "/?drive_error=oauth_not_configured";
  const safePath = sanitizeRedirectTo(rawRedirectUrl);
  let parsed;
  try {
    parsed = new URL(safePath, "http://127.0.0.1");
  } catch {
    return fallback;
  }
  if (parsed.origin !== "http://127.0.0.1") {
    return fallback;
  }
  const allowedPathname =
    ALLOWED_INTEGRATION_REDIRECT_PATHS.get(parsed.pathname) ?? "/";
  const safeParams = new URLSearchParams();
  for (const [key, value] of parsed.searchParams.entries()) {
    safeParams.append(key, value);
  }
  const queryString = safeParams.toString();
  return queryString ? `${allowedPathname}?${queryString}` : allowedPathname;
}

function renderElectronDriveCallbackHtml({ success, user, errorCode }) {
  const title = success
    ? "Google Drive Connected"
    : "Google Drive Connection Failed";
  const heading = success
    ? "Google Drive Connected to Antigravity Toolbox"
    : "Could Not Connect Google Drive";
  const detail = success
    ? "Google Drive backup & restore is now enabled for your account. Return to Antigravity Toolbox to continue."
    : "Google Drive authorization did not complete. Please return to Antigravity Toolbox and try again.";

  return renderElectronOAuthHtml({
    success,
    flow: "drive",
    title,
    heading,
    detail,
    user,
    errorCode: success ? null : errorCode || "drive_failed_state",
    badgeText: success ? "Drive Connected" : "Connection Failed",
  });
}

export function createIntegrationRouter({
  resolveDriveAdapter,
  rateLimiter,
} = {}) {
  const router = express.Router();
  const limiter =
    rateLimiter ||
    createRateLimiter({
      limit: 120,
      skip: (req) => req.path === "/google-drive/callback",
    });

  router.use((req, res, next) => {
    if (req.path === "/google-drive/callback") {
      return next();
    }
    return limiter(req, res, next);
  });

  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store, max-age=0");
    next();
  });

  function getContext(req) {
    return {
      hubDb: req.app.locals.hubDb,
      secretStore: req.app.locals.secretStore,
      oauthProvider:
        req.app.locals.oauthProvider || createDefaultOAuthProvider(),
      driveAdapter: resolveDriveAdapter
        ? resolveDriveAdapter(req)
        : req.app.locals.driveAdapter,
      env: req.app.locals.env || process.env,
      electronHooks: req.app.locals.electronHooks,
    };
  }

  router.get("/google-drive", async (req, res, next) => {
    try {
      const { hubDb, secretStore, env } = getContext(req);
      const result = await initiateWebDriveConnect({
        hubDb,
        secretStore,
        env,
        req,
        ownerId: req.ownerId,
        email: req.user?.email,
      });
      if (!result.configured) {
        if (req.accepts(["json", "html"]) === "json" && !req.accepts("html")) {
          return res.status(503).json({
            error: {
              code: "OAUTH_NOT_CONFIGURED",
              message: "Google OAuth credentials are not configured",
              retryable: false,
              details: {},
            },
          });
        }
        return res.redirect(
          302,
          resolveSafeIntegrationRedirect(result.redirectUrl),
        );
      }

      const sealedNonce = sealCookieValue(
        result.nonce,
        secretStore.getAuthSecretBytes(),
      );
      res.cookie(INTEGRATION_STATE_COOKIE_NAME, sealedNonce, {
        httpOnly: true,
        sameSite: "lax",
        secure: isHttpsRequest(req),
        path: "/",
        maxAge: 300_000,
      });
      return res.redirect(302, result.authUrl);
    } catch (err) {
      return next(err);
    }
  });

  router.post("/google-drive/tx", async (req, res, next) => {
    try {
      const { hubDb, secretStore, env } = getContext(req);
      const result = await initiateElectronDriveTx({
        hubDb,
        secretStore,
        env,
        req,
        ownerId: req.ownerId,
        email: req.user?.email,
      });
      return res.status(201).json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.get("/google-drive/callback", async (req, res, next) => {
    try {
      const { hubDb, secretStore, oauthProvider, env, electronHooks } =
        getContext(req);
      const result = await handleDriveCallback({
        hubDb,
        secretStore,
        oauthProvider,
        env,
        req,
        electronHooks,
      });

      if (result.clearStateCookie) {
        res.cookie(INTEGRATION_STATE_COOKIE_NAME, "", {
          httpOnly: true,
          sameSite: "lax",
          secure: isHttpsRequest(req),
          path: "/",
          maxAge: 0,
        });
      }

      if (result.kind === "electron_html") {
        res.set(
          "Content-Security-Policy",
          "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
        );
        return res
          .status(result.status)
          .type("html")
          .send(renderElectronDriveCallbackHtml(result));
      }

      return res.redirect(302, result.location);
    } catch (err) {
      return next(err);
    }
  });

  router.get("/google-drive/status", async (req, res, next) => {
    try {
      const { hubDb, driveAdapter } = getContext(req);
      const refresh = req.query.refresh === "true" || req.query.refresh === "1";
      const result = await getDriveStatus({
        hubDb,
        driveAdapter,
        ownerId: req.ownerId,
        refresh,
      });
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.post("/google-drive/disconnect", async (req, res, next) => {
    try {
      const { hubDb, secretStore, oauthProvider, env } = getContext(req);
      const result = await disconnectDrive({
        hubDb,
        secretStore,
        oauthProvider,
        env,
        ownerId: req.ownerId,
      });
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

export default createIntegrationRouter();
