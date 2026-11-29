import crypto from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { encrypt, decrypt, sha256Hex, timingSafeEqualStrings } from '../utils/crypto.js';
import { createHttpError } from '../utils/httpError.js';
import {
  OAuthNotConfiguredError,
  generateOAuthState,
  generatePkcePair,
  generateTxSecret,
  resolveGoogleOAuthConfig,
  buildGoogleAuthUrl,
  redactSecrets
} from '../utils/oauth/google.js';
import { isLoopbackOrigin } from '../utils/network.js';

export const SESSION_COOKIE_NAME = 'agy_session';
export const OAUTH_STATE_COOKIE_NAME = 'agy_oauth_state';
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 2592000s (30d)
export const SESSION_CLOCK_TOLERANCE_SECONDS = 30;
export const OAUTH_TX_TTL_MS = 300 * 1000; // 5 minutes

export function sanitizeRedirectTo(rawRedirectTo) {
  if (typeof rawRedirectTo !== 'string') {
    return '/';
  }
  const trimmed = rawRedirectTo.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return '/';
  }
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      return '/';
    }
  }
  return trimmed;
}

export function resolveBoundPort(req) {
  const socketPort = req.socket?.localPort;
  if (Number.isInteger(socketPort) && socketPort > 0) {
    return socketPort;
  }
  const hostHeader = typeof req.headers?.host === 'string' ? req.headers.host : '';
  const match = hostHeader.match(/:(\d+)$/);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
      return parsed;
    }
  }
  const envPort = Number(process.env.PORT);
  return Number.isInteger(envPort) && envPort > 0 ? envPort : 3001;
}

export function buildLoopbackCallbackUri(req, callbackPath = '/api/auth/callback/google') {
  const port = resolveBoundPort(req);
  return `http://127.0.0.1:${port}${callbackPath}`;
}

export function resolveFrontendOrigin(req) {
  const origin = typeof req.headers?.origin === 'string' ? req.headers.origin : '';
  if (isLoopbackOrigin(origin)) {
    return origin;
  }
  const referer = typeof req.headers?.referer === 'string' ? req.headers.referer : '';
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (isLoopbackOrigin(refOrigin)) {
        return refOrigin;
      }
    } catch {
      // ignore invalid referer
    }
  }
  return null;
}

export function isHttpsRequest(req) {
  return Boolean(req.secure || req.headers?.['x-forwarded-proto'] === 'https');
}

async function signSessionJwt({ secretStore, user, sessionId, nowMs = Date.now() }) {
  const authSecretBytes = secretStore.getAuthSecretBytes();
  return new SignJWT({
    sub: user.ownerId,
    email: user.email,
    name: user.name || '',
    picture: user.picture || '',
    sid: sessionId,
    jti: sessionId
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt(Math.floor(nowMs / 1000))
    .setExpirationTime('30d')
    .sign(authSecretBytes);
}

export async function issueSessionToken({
  hubDb,
  secretStore,
  user,
  runtimeMode = 'web'
}) {
  const sessionId = crypto.randomUUID();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresAtIso = new Date(nowMs + SESSION_TTL_SECONDS * 1000).toISOString();
  const token = await signSessionJwt({ secretStore, user, sessionId, nowMs });
  const tokenHash = sha256Hex(token);

  hubDb.run(
    `INSERT INTO sessions (session_id, owner_id, token_hash, runtime_mode, expires_at, created_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    sessionId,
    user.ownerId,
    tokenHash,
    runtimeMode,
    expiresAtIso,
    nowIso,
    nowIso
  );

  return { sessionId, token, expiresAt: expiresAtIso };
}

export async function verifyRequestSession({ token, hubDb, secretStore }) {
  if (!token || typeof token !== 'string' || !hubDb || !secretStore) {
    return null;
  }

  // Resolve key outside jwtVerify catch so key-custody errors propagate fail-closed
  const authSecretBytes = secretStore.getAuthSecretBytes();

  let payload;
  try {
    const verified = await jwtVerify(token, authSecretBytes, {
      algorithms: ['HS256'],
      clockTolerance: SESSION_CLOCK_TOLERANCE_SECONDS
    });
    payload = verified.payload;
  } catch {
    return null;
  }

  const sessionId = typeof payload.sid === 'string' ? payload.sid : '';
  const ownerId = typeof payload.sub === 'string' ? payload.sub : '';
  if (!sessionId || !ownerId) {
    return null;
  }

  const row = hubDb.get(
    `SELECT s.session_id, s.owner_id, s.token_hash, s.expires_at, s.revoked_at,
            u.email, u.name, u.picture, u.drive_refresh_token_enc
     FROM sessions s
     JOIN users u ON u.owner_id = s.owner_id
     WHERE s.session_id = ? AND s.owner_id = ?`,
    sessionId,
    ownerId
  );

  if (!row || row.revoked_at !== null) {
    return null;
  }

  const tokenHash = sha256Hex(token);
  if (!timingSafeEqualStrings(row.token_hash, tokenHash)) {
    return null;
  }

  const expiresAtMs = Date.parse(row.expires_at);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs + SESSION_CLOCK_TOLERANCE_SECONDS * 1000 <= Date.now()) {
    return null;
  }

  return {
    sessionId: row.session_id,
    ownerId: row.owner_id,
    user: {
      ownerId: row.owner_id,
      email: row.email,
      name: row.name || '',
      picture: row.picture || ''
    },
    driveConnected: Boolean(row.drive_refresh_token_enc)
  };
}

export function saveOAuthSettingsOverride({ hubDb, secretStore, clientId, clientSecret, env }) {
  const trimmedId = typeof clientId === 'string' ? clientId.trim() : '';
  if (!trimmedId) {
    throw createHttpError(400, 'VALIDATION_ERROR', 'clientId is required and must be a non-empty string');
  }

  if (clientSecret !== undefined && clientSecret !== null && typeof clientSecret !== 'string') {
    throw createHttpError(400, 'VALIDATION_ERROR', 'clientSecret must be a string when provided');
  }

  const nowIso = new Date().toISOString();
  const trimmedSecret = typeof clientSecret === 'string' ? clientSecret.trim() : '';

  hubDb.transaction(() => {
    hubDb.run(
      `INSERT INTO app_settings (key, value, is_secret, updated_at)
       VALUES (?, ?, 0, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, is_secret = 0, updated_at = excluded.updated_at`,
      'google_oauth_client_id',
      trimmedId,
      nowIso
    );

    if (trimmedSecret) {
      const encSecret = encrypt(trimmedSecret, secretStore.getMasterKey());
      hubDb.run(
        `INSERT INTO app_settings (key, value, is_secret, updated_at)
         VALUES (?, ?, 1, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, is_secret = 1, updated_at = excluded.updated_at`,
        'google_oauth_client_secret',
        encSecret,
        nowIso
      );
    } else {
      hubDb.run('DELETE FROM app_settings WHERE key = ?', 'google_oauth_client_secret');
    }
  });

  const resolved = resolveGoogleOAuthConfig({ hubDb, secretStore, env });
  return {
    configured: resolved.configured,
    credentialSource: resolved.credentialSource,
    electronLoopback: true
  };
}

export function clearOAuthSettingsOverride({ hubDb, secretStore, env }) {
  hubDb.transaction(() => {
    hubDb.run(
      "DELETE FROM app_settings WHERE key IN ('google_oauth_client_id', 'google_oauth_client_secret')"
    );
  });

  const resolved = resolveGoogleOAuthConfig({ hubDb, secretStore, env });
  return {
    configured: resolved.configured,
    credentialSource: resolved.credentialSource,
    electronLoopback: true
  };
}

function createOAuthTransaction({ hubDb, secretStore, config, req, mode, rawRedirectTo }) {
  const txId = crypto.randomUUID();
  const txSecret = generateTxSecret();
  const state = generateOAuthState();
  const { codeVerifier, codeChallenge } = generatePkcePair();

  const safePath = sanitizeRedirectTo(rawRedirectTo);
  const frontendOrigin = mode === 'web' ? resolveFrontendOrigin(req) : null;
  const storedRedirectTo = frontendOrigin && frontendOrigin !== `http://127.0.0.1:${resolveBoundPort(req)}`
    ? `${frontendOrigin}${safePath}`
    : safePath;

  const nowMs = Date.now();
  const expiresAt = new Date(nowMs + OAUTH_TX_TTL_MS).toISOString();

  hubDb.run(
    `INSERT INTO oauth_transactions
       (tx_id, tx_secret_hash, flow, mode, state, code_verifier_enc, redirect_to, status, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    txId,
    sha256Hex(txSecret),
    'signin',
    mode,
    state,
    encrypt(codeVerifier, secretStore.getMasterKey()),
    storedRedirectTo,
    'pending',
    expiresAt,
    new Date(nowMs).toISOString()
  );

  const authUrl = buildGoogleAuthUrl({
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    redirectUri: buildLoopbackCallbackUri(req),
    state,
    codeChallenge
  });

  return { txId, txSecret, state, authUrl, expiresAt };
}

export function initiateWebAuth({ hubDb, secretStore, env, req }) {
  const config = resolveGoogleOAuthConfig({ hubDb, secretStore, env });
  if (!config.configured) {
    return { configured: false, redirectUrl: '/signin?error=oauth_not_configured' };
  }

  const { state, authUrl } = createOAuthTransaction({
    hubDb,
    secretStore,
    config,
    req,
    mode: 'web',
    rawRedirectTo: req.query?.redirectTo
  });

  return { configured: true, state, authUrl };
}

export function initiateElectronTx({ hubDb, secretStore, env, req }) {
  const mode = req.body?.mode === undefined ? 'electron' : req.body.mode;
  if (mode !== 'electron') {
    throw createHttpError(400, 'VALIDATION_ERROR', "mode must be 'electron'");
  }

  const config = resolveGoogleOAuthConfig({ hubDb, secretStore, env });
  if (!config.configured) {
    throw new OAuthNotConfiguredError();
  }

  const { txId, txSecret, authUrl, expiresAt } = createOAuthTransaction({
    hubDb,
    secretStore,
    config,
    req,
    mode: 'electron',
    rawRedirectTo: req.body?.redirectTo
  });

  return { txId, txSecret, authUrl, expiresAt };
}

function getAndVerifyTx(hubDb, txId, txSecret, missingSecretStatus = 401) {
  if (typeof txSecret !== 'string' || !txSecret) {
    if (missingSecretStatus === 400) {
      throw createHttpError(400, 'VALIDATION_ERROR', 'txSecret is required');
    }
    throw createHttpError(401, 'UNAUTHENTICATED', 'Missing X-Tx-Secret header');
  }

  const row = hubDb.get('SELECT * FROM oauth_transactions WHERE tx_id = ?', txId);
  if (!row) {
    throw createHttpError(404, 'TX_NOT_FOUND', 'OAuth transaction not found');
  }

  if (!timingSafeEqualStrings(row.tx_secret_hash, sha256Hex(txSecret))) {
    throw createHttpError(403, 'INVALID_TX_SECRET', 'Invalid transaction secret');
  }

  return row;
}

export function pollElectronTx({ hubDb, txId, txSecret }) {
  const row = getAndVerifyTx(hubDb, txId, txSecret, 401);
  let status = row.status;
  let errorCode = row.error_code || undefined;

  if (status === 'pending' && Date.parse(row.expires_at) <= Date.now()) {
    hubDb.run(
      `UPDATE oauth_transactions SET status = 'failed', error_code = 'auth_failed_state'
       WHERE tx_id = ? AND status = 'pending'`,
      txId
    );
    status = 'failed';
    errorCode = 'auth_failed_state';
  } else if (status === 'processing') {
    status = 'pending';
  }

  return errorCode ? { status, errorCode } : { status };
}

export function claimElectronTx({ hubDb, secretStore, txId, txSecret }) {
  const row = getAndVerifyTx(hubDb, txId, txSecret, 400);

  if (row.status === 'claimed') {
    throw createHttpError(409, 'TX_ALREADY_CLAIMED', 'OAuth transaction has already been claimed');
  }

  if (row.status === 'pending' && Date.parse(row.expires_at) <= Date.now()) {
    throw createHttpError(410, 'TX_EXPIRED', 'OAuth transaction has expired');
  }

  if (row.status !== 'completed' || !row.issued_jwt_enc || !row.owner_id) {
    throw createHttpError(409, 'TX_NOT_COMPLETED', 'OAuth transaction is not ready to be claimed');
  }

  const updateRes = hubDb.run(
    `UPDATE oauth_transactions
     SET status = 'claimed', issued_jwt_enc = NULL
     WHERE tx_id = ? AND status = 'completed'`,
    txId
  );
  if (Number(updateRes?.changes || 0) !== 1) {
    throw createHttpError(409, 'TX_ALREADY_CLAIMED', 'OAuth transaction has already been claimed');
  }

  const sessionToken = decrypt(row.issued_jwt_enc, secretStore.getMasterKey());
  const userRow = hubDb.get(
    'SELECT owner_id, email, name, picture FROM users WHERE owner_id = ?',
    row.owner_id
  );
  if (!userRow) {
    throw createHttpError(404, 'USER_NOT_FOUND', 'User record not found');
  }

  return {
    user: {
      ownerId: userRow.owner_id,
      email: userRow.email,
      name: userRow.name || '',
      picture: userRow.picture || ''
    },
    sessionToken
  };
}

export function cancelElectronTx({ hubDb, txId, txSecret }) {
  const row = getAndVerifyTx(hubDb, txId, txSecret, 400);
  if (row.status === 'pending') {
    hubDb.run(
      `UPDATE oauth_transactions SET status = 'cancelled' WHERE tx_id = ? AND status = 'pending'`,
      txId
    );
    return { status: 'cancelled' };
  }
  return { status: row.status === 'processing' ? 'pending' : row.status };
}

function resolveWebRedirectTarget(storedRedirectTo) {
  if (typeof storedRedirectTo !== 'string' || !storedRedirectTo) {
    return '/';
  }
  if (/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\//i.test(storedRedirectTo)) {
    return storedRedirectTo;
  }
  return sanitizeRedirectTo(storedRedirectTo);
}

export async function handleGoogleCallback({
  hubDb,
  secretStore,
  oauthProvider,
  env,
  req,
  electronHooks
}) {
  const errorParam = typeof req.query?.error === 'string' ? req.query.error : '';
  const code = typeof req.query?.code === 'string' ? req.query.code : '';
  const state = typeof req.query?.state === 'string' ? req.query.state : '';

  const txRow = state ? hubDb.get('SELECT * FROM oauth_transactions WHERE state = ?', state) : null;

  if (errorParam) {
    const errorCode = errorParam === 'access_denied' ? 'auth_cancelled' : 'auth_failed_state';
    if (txRow && txRow.flow === 'signin') {
      hubDb.run(
        `UPDATE oauth_transactions SET status = 'failed', error_code = ? WHERE tx_id = ? AND status = 'pending'`,
        errorCode,
        txRow.tx_id
      );
      if (txRow.mode === 'electron') {
        return { kind: 'electron_html', status: 400, success: false, errorCode };
      }
    }
    return { kind: 'redirect', location: `/signin?error=${errorCode}`, clearStateCookie: true };
  }

  if (!code || !state) {
    return { kind: 'redirect', location: '/signin?error=auth_failed_missing_params', clearStateCookie: true };
  }

  if (!txRow || txRow.flow !== 'signin') {
    return { kind: 'redirect', location: '/signin?error=auth_failed_state', clearStateCookie: true };
  }

  if (txRow.mode === 'web') {
    const stateCookie = req.cookies?.[OAUTH_STATE_COOKIE_NAME];
    if (!timingSafeEqualStrings(stateCookie, state)) {
      return { kind: 'redirect', location: '/signin?error=auth_failed_state', clearStateCookie: true };
    }
  }

  const nowIso = new Date().toISOString();
  const lockRes = hubDb.run(
    `UPDATE oauth_transactions
     SET status = 'processing'
     WHERE tx_id = ? AND status = 'pending' AND expires_at > ?`,
    txRow.tx_id,
    nowIso
  );

  if (Number(lockRes?.changes || 0) !== 1) {
    if (txRow.mode === 'electron') {
      return { kind: 'electron_html', status: 400, success: false, errorCode: 'auth_failed_state' };
    }
    return { kind: 'redirect', location: '/signin?error=auth_failed_state', clearStateCookie: true };
  }

  const config = resolveGoogleOAuthConfig({ hubDb, secretStore, env });
  const failTx = (errorCode) => {
    hubDb.run(
      `UPDATE oauth_transactions SET status = 'failed', error_code = ? WHERE tx_id = ?`,
      errorCode,
      txRow.tx_id
    );
    if (txRow.mode === 'electron') {
      return { kind: 'electron_html', status: 400, success: false, errorCode };
    }
    return { kind: 'redirect', location: `/signin?error=${errorCode}`, clearStateCookie: true };
  };

  if (!config.configured) {
    return failTx('oauth_not_configured');
  }

  let codeVerifier;
  try {
    codeVerifier = decrypt(txRow.code_verifier_enc, secretStore.getMasterKey());
  } catch {
    return failTx('auth_failed_state');
  }

  let tokens;
  try {
    tokens = await oauthProvider.exchangeCodeForTokens({
      code,
      codeVerifier,
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      redirectUri: buildLoopbackCallbackUri(req)
    });
  } catch (err) {
    const safeMsg = redactSecrets(err, [config.clientSecret, codeVerifier]);
    console.error('[authService] Token exchange failed:', safeMsg);
    return failTx('auth_failed_token');
  }

  let profile;
  try {
    profile = await oauthProvider.fetchUserInfo({ accessToken: tokens.access_token });
  } catch (err) {
    const safeMsg = redactSecrets(err, [tokens?.access_token, config.clientSecret]);
    console.error('[authService] Userinfo fetch failed:', safeMsg);
    return failTx('auth_failed_userinfo');
  }

  const ownerId = profile.ownerId || `google_${profile.sub}`;
  const user = {
    ownerId,
    email: profile.email,
    name: profile.name || '',
    picture: profile.picture || ''
  };

  const sessionId = crypto.randomUUID();
  const sessionNowMs = Date.now();
  const sessionNowIso = new Date(sessionNowMs).toISOString();
  const sessionExpiresIso = new Date(sessionNowMs + SESSION_TTL_SECONDS * 1000).toISOString();
  const token = await signSessionJwt({ secretStore, user, sessionId, nowMs: sessionNowMs });
  const tokenHash = sha256Hex(token);
  const issuedJwtEnc = txRow.mode === 'electron' ? encrypt(token, secretStore.getMasterKey()) : null;

  hubDb.transaction(() => {
    hubDb.run(
      `INSERT INTO users (owner_id, email, name, picture, last_login_at, last_verified_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(owner_id) DO UPDATE SET
         email = excluded.email,
         name = excluded.name,
         picture = excluded.picture,
         last_login_at = excluded.last_login_at,
         last_verified_at = excluded.last_verified_at,
         updated_at = excluded.updated_at`,
      ownerId,
      user.email,
      user.name,
      user.picture,
      sessionNowIso,
      sessionNowIso,
      sessionNowIso,
      sessionNowIso
    );

    hubDb.run(
      `INSERT INTO sessions (session_id, owner_id, token_hash, runtime_mode, expires_at, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      sessionId,
      ownerId,
      tokenHash,
      txRow.mode,
      sessionExpiresIso,
      sessionNowIso,
      sessionNowIso
    );

    if (txRow.mode === 'electron') {
      hubDb.run(
        `UPDATE oauth_transactions
         SET status = 'completed', owner_id = ?, issued_jwt_enc = ?
         WHERE tx_id = ?`,
        ownerId,
        issuedJwtEnc,
        txRow.tx_id
      );
    } else {
      hubDb.run(
        `UPDATE oauth_transactions SET status = 'claimed', owner_id = ? WHERE tx_id = ?`,
        ownerId,
        txRow.tx_id
      );
    }
  });

  if (txRow.mode === 'electron') {
    if (typeof electronHooks?.focusWindow === 'function') {
      try {
        electronHooks.focusWindow();
      } catch {}
    }
    return { kind: 'electron_html', status: 200, success: true, user };
  }

  return {
    kind: 'redirect',
    location: resolveWebRedirectTarget(txRow.redirect_to),
    sessionToken: token,
    clearStateCookie: true
  };
}

export function signOutSession({ hubDb, sessionId }) {
  if (sessionId) {
    hubDb.run('DELETE FROM sessions WHERE session_id = ?', sessionId);
  }
  return { ok: true };
}
