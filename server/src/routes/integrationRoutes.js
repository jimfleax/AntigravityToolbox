import express from "express";
import { isHttpsRequest } from "../services/authService.js";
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
import { sanitizeRedirectTo } from "../services/authService.js";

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

export function createIntegrationRouter({ resolveDriveAdapter } = {}) {
  const router = express.Router();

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
        const safePath = sanitizeRedirectTo(result.redirectUrl);
        return res.redirect(
          302,
          safePath.startsWith("/") && !safePath.startsWith("//")
            ? safePath
            : "/sync?drive_error=oauth_not_configured",
        );
      }

      res.cookie(INTEGRATION_STATE_COOKIE_NAME, result.nonce, {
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
