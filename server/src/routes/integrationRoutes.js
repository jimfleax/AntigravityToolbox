import express from 'express';
import { isHttpsRequest } from '../services/authService.js';
import {
  INTEGRATION_STATE_COOKIE_NAME,
  initiateWebDriveConnect,
  initiateElectronDriveTx,
  handleDriveCallback,
  getDriveStatus,
  disconnectDrive
} from '../services/drive/driveIntegrationService.js';
import { createDefaultOAuthProvider } from '../utils/oauth/google.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderElectronDriveCallbackHtml({ success, user, errorCode }) {
  const title = success ? 'Google Drive Connected' : 'Google Drive Connection Failed';
  const heading = success ? 'Google Drive Connected to Antigravity Toolbox' : 'Could Not Connect Google Drive';
  const detail = success
    ? `Connected Google Drive for ${escapeHtml(user?.name || user?.email || 'User')}. You may close this browser tab and return to the app.`
    : `Error code: ${escapeHtml(errorCode || 'drive_failed_state')}. Please return to Antigravity Toolbox and try again.`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${title}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #e2e8f0; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 32px; max-width: 440px; text-align: center; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.4); }
    h1 { font-size: 20px; margin: 0 0 12px; color: ${success ? '#34d399' : '#f87171'}; }
    p { font-size: 14px; line-height: 1.6; color: #cbd5e1; margin: 0; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${heading}</h1>
    <p>${detail}</p>
  </div>
</body>
</html>`;
}

export function createIntegrationRouter({ resolveDriveAdapter } = {}) {
  const router = express.Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store, max-age=0');
    next();
  });

  function getContext(req) {
    return {
      hubDb: req.app.locals.hubDb,
      secretStore: req.app.locals.secretStore,
      oauthProvider: req.app.locals.oauthProvider || createDefaultOAuthProvider(),
      driveAdapter: resolveDriveAdapter ? resolveDriveAdapter(req) : req.app.locals.driveAdapter,
      env: req.app.locals.env || process.env,
      electronHooks: req.app.locals.electronHooks
    };
  }

  router.get('/google-drive', async (req, res, next) => {
    try {
      const { hubDb, secretStore, env } = getContext(req);
      const result = await initiateWebDriveConnect({
        hubDb,
        secretStore,
        env,
        req,
        ownerId: req.ownerId,
        email: req.user?.email
      });
      if (!result.configured) {
        if (req.accepts(['json', 'html']) === 'json' && !req.accepts('html')) {
          return res.status(503).json({
            error: {
              code: 'OAUTH_NOT_CONFIGURED',
              message: 'Google OAuth credentials are not configured',
              retryable: false,
              details: {}
            }
          });
        }
        return res.redirect(302, result.redirectUrl);
      }

      res.cookie(INTEGRATION_STATE_COOKIE_NAME, result.nonce, {
        httpOnly: true,
        sameSite: 'lax',
        secure: isHttpsRequest(req),
        path: '/',
        maxAge: 300_000
      });
      return res.redirect(302, result.authUrl);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/google-drive/tx', async (req, res, next) => {
    try {
      const { hubDb, secretStore, env } = getContext(req);
      const result = await initiateElectronDriveTx({
        hubDb,
        secretStore,
        env,
        req,
        ownerId: req.ownerId,
        email: req.user?.email
      });
      return res.status(201).json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.get('/google-drive/callback', async (req, res, next) => {
    try {
      const { hubDb, secretStore, oauthProvider, env, electronHooks } = getContext(req);
      const result = await handleDriveCallback({
        hubDb,
        secretStore,
        oauthProvider,
        env,
        req,
        electronHooks
      });

      if (result.clearStateCookie) {
        res.cookie(INTEGRATION_STATE_COOKIE_NAME, '', {
          httpOnly: true,
          sameSite: 'lax',
          secure: isHttpsRequest(req),
          path: '/',
          maxAge: 0
        });
      }

      if (result.kind === 'electron_html') {
        res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
        return res.status(result.status).type('html').send(renderElectronDriveCallbackHtml(result));
      }

      return res.redirect(302, result.location);
    } catch (err) {
      return next(err);
    }
  });

  router.get('/google-drive/status', async (req, res, next) => {
    try {
      const { hubDb, driveAdapter } = getContext(req);
      const refresh = req.query.refresh === 'true' || req.query.refresh === '1';
      const result = await getDriveStatus({
        hubDb,
        driveAdapter,
        ownerId: req.ownerId,
        refresh
      });
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/google-drive/disconnect', async (req, res, next) => {
    try {
      const { hubDb, secretStore, oauthProvider, env } = getContext(req);
      const result = await disconnectDrive({
        hubDb,
        secretStore,
        oauthProvider,
        env,
        ownerId: req.ownerId
      });
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

export default createIntegrationRouter();
