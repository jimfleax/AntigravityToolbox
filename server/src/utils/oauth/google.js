import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decrypt } from '../crypto.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BUILTIN_OAUTH_PATH = path.resolve(__dirname, '../../config/builtinOAuth.generated.json');

export class OAuthExchangeError extends Error {
  constructor(message = 'Failed to exchange authorization code with Google', details = {}) {
    super(message);
    this.name = 'OAuthExchangeError';
    this.code = 'OAUTH_EXCHANGE_ERROR';
    this.status = 502;
    this.details = details;
  }
}

export class OAuthProfileError extends Error {
  constructor(message = 'Failed to fetch user profile from Google', details = {}) {
    super(message);
    this.name = 'OAuthProfileError';
    this.code = 'OAUTH_PROFILE_ERROR';
    this.status = 502;
    this.details = details;
  }
}

export class TokenRevokedError extends Error {
  constructor(message = 'OAuth token has been revoked or expired', details = {}) {
    super(message);
    this.name = 'TokenRevokedError';
    this.code = 'TOKEN_REVOKED';
    this.status = 401;
    this.ownerId = details.ownerId ?? null;
    this.cause = details.cause;
    this.details = details;
  }
}

export class SessionError extends Error {
  constructor(message = 'Session error', code = 'UNAUTHENTICATED', status = 401) {
    super(message);
    this.name = 'SessionError';
    this.code = code;
    this.status = status;
  }
}

export class OAuthNotConfiguredError extends Error {
  constructor(message = 'Google OAuth credentials are not configured') {
    super(message);
    this.name = 'OAuthNotConfiguredError';
    this.code = 'OAUTH_NOT_CONFIGURED';
    this.status = 503;
  }
}

/**
 * Redacts sensitive tokens, secrets, and key-value secrets from log strings.
 * @param {unknown} input
 * @param {string[]} [extraSecrets]
 * @returns {string}
 */
export function redactSecrets(input, extraSecrets = []) {
  let text = input instanceof Error ? (input.message || String(input)) : String(input ?? '');

  for (const secret of extraSecrets) {
    if (typeof secret === 'string' && secret.length >= 4) {
      text = text.split(secret).join('[REDACTED]');
    }
  }

  return text
    .replace(/Bearer\s+[A-Za-z0-9._+/~=-]+/gi, 'Bearer [REDACTED]')
    .replace(/(client_secret|refresh_token|access_token|id_token|code_verifier|txSecret|tx_secret)=([^\s&]+)/gi, '$1=[REDACTED]')
    .replace(/("(?:client_secret|refresh_token|access_token|id_token|code_verifier|txSecret|password|secret)"\s*:\s*)"[^"]*"/gi, '$1"[REDACTED]"');
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderElectronOAuthHtml({ success, title, heading, detail }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #e2e8f0; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 32px; max-width: 440px; text-align: center; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.4); }
    h1 { font-size: 20px; margin: 0 0 12px; color: ${success ? '#34d399' : '#f87171'}; }
    p { font-size: 14px; line-height: 1.6; color: #cbd5e1; margin: 0; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${escapeHtml(heading)}</h1>
    <p>${detail}</p>
  </div>
</body>
</html>`;
}

export function generateOAuthState() {
  return crypto.randomBytes(24).toString('base64url');
}

export function generateTxSecret() {
  return crypto.randomBytes(24).toString('base64url');
}

export function generatePkcePair() {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  return { codeVerifier, codeChallenge };
}

/**
 * Resolves Google OAuth client configuration with precedence:
 * 1. env (ANTIGRAVITY_GOOGLE_CLIENT_ID | GOOGLE_CLIENT_ID | AUTH_GOOGLE_ID)
 * 2. hub.db app_settings
 * 3. build-time builtin client ID (ANTIGRAVITY_BUILTIN_GOOGLE_CLIENT_ID)
 * 4. none
 */
export function resolveGoogleOAuthConfig({ hubDb, secretStore, env = process.env } = {}) {
  const envClientId = (
    env.ANTIGRAVITY_GOOGLE_CLIENT_ID ||
    env.GOOGLE_CLIENT_ID ||
    env.AUTH_GOOGLE_ID ||
    ''
  ).trim();
  const envClientSecret = (
    env.ANTIGRAVITY_GOOGLE_CLIENT_SECRET ||
    env.GOOGLE_CLIENT_SECRET ||
    env.AUTH_GOOGLE_SECRET ||
    ''
  ).trim();

  if (envClientId) {
    return {
      configured: true,
      credentialSource: 'env',
      clientId: envClientId,
      clientSecret: envClientSecret || null
    };
  }

  if (hubDb && typeof hubDb.get === 'function') {
    const idRow = hubDb.get('SELECT value FROM app_settings WHERE key = ?', 'google_oauth_client_id');
    const settingsClientId = typeof idRow?.value === 'string' ? idRow.value.trim() : '';
    if (settingsClientId) {
      let settingsClientSecret = null;
      const secretRow = hubDb.get('SELECT value FROM app_settings WHERE key = ?', 'google_oauth_client_secret');
      if (secretRow?.value && secretStore) {
        settingsClientSecret = decrypt(secretRow.value, secretStore.getMasterKey());
      }
      return {
        configured: true,
        credentialSource: 'settings',
        clientId: settingsClientId,
        clientSecret: settingsClientSecret
      };
    }
  }

  const builtinClientId = (env.ANTIGRAVITY_BUILTIN_GOOGLE_CLIENT_ID || '').trim();
  const builtinClientSecret = (env.ANTIGRAVITY_BUILTIN_GOOGLE_CLIENT_SECRET || '').trim();
  if (builtinClientId) {
    return {
      configured: true,
      credentialSource: 'builtin',
      clientId: builtinClientId,
      clientSecret: builtinClientSecret || null
    };
  }

  if (env.NODE_ENV !== 'test' && !env.VITEST && fs.existsSync(BUILTIN_OAUTH_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(BUILTIN_OAUTH_PATH, 'utf8'));
      const fileClientId = typeof parsed?.clientId === 'string' ? parsed.clientId.trim() : '';
      const fileClientSecret = typeof parsed?.clientSecret === 'string' ? parsed.clientSecret.trim() : '';
      if (fileClientId) {
        return {
          configured: true,
          credentialSource: 'builtin',
          clientId: fileClientId,
          clientSecret: fileClientSecret || null
        };
      }
    } catch {
      // Ignore malformed generated builtin OAuth file
    }
  }

  return {
    configured: false,
    credentialSource: 'none',
    clientId: null,
    clientSecret: null
  };
}

export async function buildGoogleAuthClient({ clientId, clientSecret, redirectUri }) {
  const { google } = await import('googleapis');
  return new google.auth.OAuth2(clientId, clientSecret || undefined, redirectUri);
}

export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

export function hasDriveFileScope(scopeStr) {
  if (typeof scopeStr !== 'string' || !scopeStr.trim()) {
    return false;
  }
  return scopeStr.trim().split(/\s+/).includes(DRIVE_FILE_SCOPE);
}

export function buildGoogleAuthUrl({
  clientId,
  redirectUri,
  state,
  codeChallenge,
  scopes = ['openid', 'email', 'profile'],
  accessType = 'online',
  prompt = 'select_account',
  includeGrantedScopes,
  loginHint
}) {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', Array.isArray(scopes) ? scopes.join(' ') : String(scopes));
  url.searchParams.set('access_type', accessType);
  url.searchParams.set('state', state);
  url.searchParams.set('prompt', prompt);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  if (includeGrantedScopes !== undefined) {
    url.searchParams.set('include_granted_scopes', String(Boolean(includeGrantedScopes)));
  }
  if (loginHint) {
    url.searchParams.set('login_hint', String(loginHint));
  }
  return url.toString();
}

export function createDefaultOAuthProvider(options = {}) {
  const {
    tokenUrl = 'https://oauth2.googleapis.com/token',
    userInfoUrl = 'https://www.googleapis.com/oauth2/v3/userinfo',
    revokeUrl = 'https://oauth2.googleapis.com/revoke'
  } = options;

  return {
    async exchangeCodeForTokens({ code, codeVerifier, clientId, clientSecret, redirectUri }) {
      const params = new URLSearchParams({
        code,
        client_id: clientId,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        code_verifier: codeVerifier
      });
      if (clientSecret) {
        params.set('client_secret', clientSecret);
      }

      let res;
      let body;
      try {
        res = await fetch(tokenUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: params.toString()
        });
        body = await res.json();
      } catch (err) {
        throw new OAuthExchangeError(redactSecrets(err, [clientSecret, codeVerifier]));
      }

      if (!res.ok || body?.error) {
        const msg = body?.error_description || body?.error || `HTTP ${res.status}`;
        throw new OAuthExchangeError(redactSecrets(msg, [clientSecret, codeVerifier]));
      }

      return body;
    },

    async fetchUserInfo({ accessToken }) {
      let res;
      let body;
      try {
        res = await fetch(userInfoUrl, {
          headers: { Authorization: `Bearer ${accessToken}` }
        });
        body = await res.json();
      } catch (err) {
        throw new OAuthProfileError(redactSecrets(err, [accessToken]));
      }

      if (!res.ok || !body?.sub || !body?.email) {
        throw new OAuthProfileError(`Failed to fetch userinfo (HTTP ${res.status})`);
      }

      const sub = String(body.sub);
      return {
        sub,
        ownerId: `google_${sub}`,
        email: String(body.email),
        name: typeof body.name === 'string' ? body.name : '',
        picture: typeof body.picture === 'string' ? body.picture : '',
        emailVerified: Boolean(body.email_verified)
      };
    },

    async revokeToken({ token, clientSecret }) {
      if (!token) return { ok: true };
      const params = new URLSearchParams({ token });
      let res;
      try {
        res = await fetch(revokeUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: params.toString()
        });
      } catch (err) {
        throw new Error(redactSecrets(err, [token, clientSecret]), { cause: err });
      }
      if (!res.ok) {
        throw new Error(`Token revocation failed (HTTP ${res.status})`);
      }
      return { ok: true };
    }
  };
}
