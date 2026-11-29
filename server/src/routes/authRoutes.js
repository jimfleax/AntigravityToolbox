import express from 'express';
import {
  SESSION_COOKIE_NAME,
  OAUTH_STATE_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  isHttpsRequest,
  verifyRequestSession,
  saveOAuthSettingsOverride,
  initiateWebAuth,
  initiateElectronTx,
  pollElectronTx,
  claimElectronTx,
  cancelElectronTx,
  handleGoogleCallback,
  signOutSession
} from '../services/authService.js';
import { extractRequestToken, requireAuth } from '../middleware/authMiddleware.js';
import { resolveGoogleOAuthConfig, createDefaultOAuthProvider } from '../utils/oauth/google.js';
import { sendApiError } from '../utils/httpError.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderElectronCallbackHtml({ success, user, errorCode }) {
  const title = success ? 'Sign-in Complete' : 'Sign-in Failed';
  const heading = success ? 'Signed in to Antigravity Toolbox' : 'Google Sign-in Could Not Complete';
  const detail = success
    ? `Authenticated as ${escapeHtml(user?.name || user?.email || 'User')} (${escapeHtml(user?.email || '')}). You may close this browser tab and return to the app.`
    : `Error code: ${escapeHtml(errorCode || 'auth_failed_state')}. Please return to Antigravity Toolbox and try again.`;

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

export function createAuthRouter() {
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
      env: req.app.locals.env || process.env,
      electronHooks: req.app.locals.electronHooks
    };
  }

  router.get('/config', (req, res) => {
    const { hubDb, secretStore, env } = getContext(req);
    const resolved = resolveGoogleOAuthConfig({ hubDb, secretStore, env });
    res.json({
      configured: resolved.configured,
      credentialSource: resolved.credentialSource,
      electronLoopback: true
    });
  });

  router.post('/config', async (req, res, next) => {
    try {
      const { hubDb, secretStore, env } = getContext(req);
      const current = resolveGoogleOAuthConfig({ hubDb, secretStore, env });
      if (current.configured) {
        const token = extractRequestToken(req);
        const session = await verifyRequestSession({ token, hubDb, secretStore });
        if (!session) {
          return sendApiError(res, 401, 'UNAUTHENTICATED', 'Authentication required to update OAuth configuration');
        }
      }

      const result = saveOAuthSettingsOverride({
        hubDb,
        secretStore,
        clientId: req.body?.clientId,
        clientSecret: req.body?.clientSecret,
        env
      });
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.get('/session', async (req, res, next) => {
    try {
      const { hubDb, secretStore } = getContext(req);
      const token = extractRequestToken(req);
      const session = await verifyRequestSession({ token, hubDb, secretStore });

      if (!session) {
        return res.json({
          authenticated: false,
          offlineGrace: false,
          user: null,
          driveConnected: false
        });
      }

      return res.json({
        authenticated: true,
        offlineGrace: false,
        user: session.user,
        driveConnected: session.driveConnected
      });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/google', (req, res) => {
    const { hubDb, secretStore, env } = getContext(req);
    const result = initiateWebAuth({ hubDb, secretStore, env, req });
    if (!result.configured) {
      return res.redirect(302, result.redirectUrl);
    }

    res.cookie(OAUTH_STATE_COOKIE_NAME, result.state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isHttpsRequest(req),
      path: '/',
      maxAge: 300_000
    });
    return res.redirect(302, result.authUrl);
  });

  router.post('/tx', (req, res, next) => {
    try {
      const { hubDb, secretStore, env } = getContext(req);
      const result = initiateElectronTx({ hubDb, secretStore, env, req });
      return res.status(201).json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.get('/tx/:txId', (req, res, next) => {
    try {
      const { hubDb } = getContext(req);
      const txSecret = req.get('X-Tx-Secret');
      const result = pollElectronTx({ hubDb, txId: req.params.txId, txSecret });
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/tx/:txId/claim', (req, res, next) => {
    try {
      const { hubDb, secretStore } = getContext(req);
      const result = claimElectronTx({
        hubDb,
        secretStore,
        txId: req.params.txId,
        txSecret: req.body?.txSecret
      });

      res.cookie(SESSION_COOKIE_NAME, result.sessionToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: isHttpsRequest(req),
        path: '/',
        maxAge: SESSION_TTL_SECONDS * 1000
      });

      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/tx/:txId/cancel', (req, res, next) => {
    try {
      const { hubDb } = getContext(req);
      const result = cancelElectronTx({
        hubDb,
        txId: req.params.txId,
        txSecret: req.body?.txSecret
      });
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.get('/callback/google', async (req, res, next) => {
    try {
      const { hubDb, secretStore, oauthProvider, env, electronHooks } = getContext(req);
      const result = await handleGoogleCallback({
        hubDb,
        secretStore,
        oauthProvider,
        env,
        req,
        electronHooks
      });

      if (result.clearStateCookie) {
        res.cookie(OAUTH_STATE_COOKIE_NAME, '', {
          httpOnly: true,
          sameSite: 'lax',
          secure: isHttpsRequest(req),
          path: '/',
          maxAge: 0
        });
      }

      if (result.kind === 'electron_html') {
        res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
        return res.status(result.status).type('html').send(renderElectronCallbackHtml(result));
      }

      if (result.sessionToken) {
        res.cookie(SESSION_COOKIE_NAME, result.sessionToken, {
          httpOnly: true,
          sameSite: 'lax',
          secure: isHttpsRequest(req),
          path: '/',
          maxAge: SESSION_TTL_SECONDS * 1000
        });
      }

      return res.redirect(302, result.location);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/signout', requireAuth, (req, res) => {
    const { hubDb } = getContext(req);
    const result = signOutSession({ hubDb, sessionId: req.sessionId });
    res.cookie(SESSION_COOKIE_NAME, '', {
      httpOnly: true,
      sameSite: 'lax',
      secure: isHttpsRequest(req),
      path: '/',
      maxAge: 0
    });
    return res.json(result);
  });

  return router;
}

export default createAuthRouter();
