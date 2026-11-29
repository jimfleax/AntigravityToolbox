import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import apiRouter from './routes/api.js';
import authRouter from './routes/authRoutes.js';
import { authMiddleware } from './middleware/authMiddleware.js';
import { getHubDb, openHubDb } from './db/hubConnection.js';
import { createSecretStore } from './utils/secretStore.js';
import { redactSecrets } from './utils/oauth/google.js';
import { sendApiError } from './utils/httpError.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const LOOPBACK_ORIGIN_REGEX = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Validates that an HTTP Origin string is strictly a loopback URL without userinfo and with a valid port.
 * @param {unknown} origin
 * @returns {boolean}
 */
export function isLoopbackOrigin(origin) {
  if (typeof origin !== 'string' || !LOOPBACK_ORIGIN_REGEX.test(origin)) {
    return false;
  }
  try {
    const parsed = new URL(origin);
    if (parsed.username !== '' || parsed.password !== '') {
      return false;
    }
    if (parsed.port !== '') {
      const portNum = Number(parsed.port);
      if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Blocks state-changing /api requests carrying untrusted or malformed Origin or Referer headers.
 */
export function requireLoopbackOriginOnMutations(req, res, next) {
  if (!MUTATING_METHODS.has(req.method)) {
    return next();
  }

  const origin = req.headers.origin;
  if (origin !== undefined && !isLoopbackOrigin(origin)) {
    return sendApiError(res, 403, 'FORBIDDEN_ORIGIN', 'Cross-Origin Request Blocked by Antigravity Toolbox Security Policy');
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
      return sendApiError(res, 403, 'FORBIDDEN_ORIGIN', 'Cross-Origin Referer Blocked by Antigravity Toolbox Security Policy');
    }
  }

  return next();
}

export function createApp(dependencies = {}) {
  const app = express();

  const diKeys = [
    'db',
    'presenceLocks',
    'heldInodes',
    'procLocksPath',
    'rootDir',
    'spawnFn',
    'hubDb',
    'secretStore',
    'secretProvider',
    'driveAdapter',
    'oauthProvider',
    'electronHooks',
    'env'
  ];
  for (const key of diKeys) {
    if (dependencies[key] !== undefined) {
      app.locals[key] = dependencies[key];
    }
  }

  const isVitest = Boolean(process.env.VITEST || process.env.NODE_ENV === 'test');
  if (app.locals.secretStore === undefined) {
    app.locals.secretStore = createSecretStore({
      rootDir: app.locals.rootDir,
      secretProvider: app.locals.secretProvider,
      env: app.locals.env || process.env
    });
  }
  if (app.locals.hubDb === undefined) {
    if (isVitest && !app.locals.rootDir && !process.env.ANTIGRAVITY_DATA_DIR) {
      app.locals.hubDb = openHubDb({ path: ':memory:' });
    } else {
      app.locals.hubDb = getHubDb({ rootDir: app.locals.rootDir });
    }
  }

  app.use(cors({
    origin: (origin, callback) => {
      if (origin === undefined || isLoopbackOrigin(origin)) {
        return callback(null, true);
      }
      const err = new Error('Cross-Origin Request Blocked by Antigravity Toolbox Security Policy');
      err.status = 403;
      err.code = 'FORBIDDEN_ORIGIN';
      return callback(err);
    },
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true
  }));

  // Collapse duplicate slashes on /api requests BEFORE origin/auth/body-parser guards
  app.use((req, _res, next) => {
    if (typeof req.url === 'string' && req.url.includes('//')) {
      const [pathname, search = ''] = req.url.split('?');
      const collapsed = pathname.replace(/\/{2,}/g, '/');
      req.url = search ? `${collapsed}?${search}` : collapsed;
    }
    next();
  });

  // Enforce loopback Origin/Referer on mutating /api endpoints before body parsing
  app.use('/api', requireLoopbackOriginOnMutations);

  app.use(cookieParser());
  app.use(express.json());
  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }

  // Enforce Hub authentication on protected /api/* routes
  app.use('/api', authMiddleware);

  // 1. Health check endpoint
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      service: 'antigravity-conversations-server'
    });
  });

  // 2. Mount Auth & API routers
  app.use('/api/auth', authRouter);
  app.use('/api', apiRouter);

  // 3. API 404 Guard: Ensure unknown /api or /api/* routes return JSON 404, never index.html
  app.use('/api', (req, res) => {
    return sendApiError(res, 404, 'NOT_FOUND', `API endpoint not found: ${req.method} ${req.originalUrl || req.path}`);
  });

  // 4. Production Static File & SPA Fallback
  const defaultDistDir = path.resolve(__dirname, '../../client/dist');
  const clientDistDir = dependencies.clientDistDir || defaultDistDir;
  const shouldServeStatic = dependencies.serveStatic !== false && fs.existsSync(clientDistDir);

  if (shouldServeStatic) {
    // Serve static frontend assets (css, js, images, fonts)
    app.use(express.static(clientDistDir));

    // SPA fallback: any non-API GET route returns index.html
    app.get('*', (req, res, next) => {
      const indexPath = path.join(clientDistDir, 'index.html');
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
    const status = err.status || 500;
    const safeMessage = status >= 500
      ? 'Internal Server Error'
      : redactSecrets(err.message || 'Request failed');
    const safeDetails = status >= 500 ? {} : (err.details || {});
    if (status >= 500) {
      console.error('Unhandled server error:', redactSecrets(err));
    }
    return sendApiError(res, status, err.code || 'INTERNAL_ERROR', safeMessage, {
      retryable: Boolean(err.retryable),
      details: safeDetails
    });
  });

  return app;
}
