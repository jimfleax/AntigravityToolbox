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

let cachedBrandIconDataUri;

function getBrandIconDataUri() {
  if (cachedBrandIconDataUri !== undefined) {
    return cachedBrandIconDataUri;
  }
  const candidates = [
    path.resolve(__dirname, '../../../../client/dist/icon-192x192.png'),
    path.resolve(__dirname, '../../../../client/public/icon-192x192.png')
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const b64 = fs.readFileSync(candidate).toString('base64');
        cachedBrandIconDataUri = `data:image/png;base64,${b64}`;
        return cachedBrandIconDataUri;
      }
    } catch {
      // Ignore read errors and try next candidate
    }
  }
  cachedBrandIconDataUri = null;
  return null;
}

function getFlowIconSvg(flow) {
  if (flow === 'drive') {
    return `<svg width="16" height="16" viewBox="0 0 87.3 78" aria-hidden="true">
      <path d="M6.6 66.85l3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3L27.5 53H0c0 1.55.4 3.1 1.2 4.5z" fill="#0066da"/>
      <path d="M43.65 25L29.9 1.2C28.55 2 27.4 3.1 26.6 4.5L1.2 48.5A9.06 9.06 0 0 0 0 53h27.5z" fill="#00ac47"/>
      <path d="M73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75L86.1 57.5c.8-1.4 1.2-2.95 1.2-4.5H59.8l5.85 11.5z" fill="#ea4335"/>
      <path d="M43.65 25L57.4 1.2C56.05.4 54.5 0 52.9 0H34.4c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d"/>
      <path d="M59.8 53H27.5L13.75 76.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc"/>
      <path d="M73.4 26.5l-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3L43.65 25 59.8 53h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00"/>
    </svg>`;
  }
  return `<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3.01h3.88c2.27-2.09 3.54-5.17 3.54-8.88Z"/>
    <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.88-3.01c-1.08.72-2.46 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.11A12 12 0 0 0 12 24Z"/>
    <path fill="#FBBC05" d="M5.27 14.27A7.2 7.2 0 0 1 4.89 12c0-.79.14-1.56.38-2.27V6.62H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.38l4-3.11Z"/>
    <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0A12 12 0 0 0 1.27 6.62l4 3.11c.95-2.85 3.6-4.96 6.73-4.96Z"/>
  </svg>`;
}

function getStatusIconSvg(success) {
  if (success) {
    return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
      <polyline points="22 4 12 14.01 9 11.01"/>
    </svg>`;
  }
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="10"/>
    <line x1="12" y1="8" x2="12" y2="12"/>
    <line x1="12" y1="16" x2="12.01" y2="16"/>
  </svg>`;
}

function getInitials(name, email) {
  const source = String(name || email || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function renderElectronOAuthHtml({
  success,
  flow = 'signin',
  title,
  heading,
  detail,
  user = null,
  errorCode = null,
  badgeText = null
}) {
  const iconDataUri = getBrandIconDataUri();
  const faviconTag = iconDataUri ? `<link rel="icon" type="image/png" href="${iconDataUri}" />` : '';
  const brandLogo = iconDataUri
    ? `<img src="${iconDataUri}" alt="Antigravity Toolbox" class="brand-logo" />`
    : `<div class="brand-logo-fallback" aria-hidden="true">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
          <path d="M12 3L4 20h4.2l1.6-3.6h4.4L15.8 20H20L12 3zm-1 10.2L12 10.8l1 2.4h-2z" fill="#1a73e8"/>
        </svg>
      </div>`;

  const resolvedBadgeText =
    badgeText || (success ? (flow === 'drive' ? 'Drive Connected' : 'Sign-in Complete') : 'Action Required');
  const flowLabel = flow === 'drive' ? 'Google Drive Integration' : 'Google Account Sign-In';
  const flowIcon = getFlowIconSvg(flow);
  const statusIcon = getStatusIconSvg(success);

  const displayName = user?.name || user?.email || '';
  const displayEmail = user?.email || '';
  const initials = displayName ? escapeHtml(getInitials(user?.name, user?.email)) : '';

  const accountCardHtml =
    success && (displayName || displayEmail)
      ? `<div class="account-chip">
          <div class="avatar" aria-hidden="true">${initials}</div>
          <div class="account-meta">
            ${displayName ? `<div class="account-name">${escapeHtml(displayName)}</div>` : ''}
            ${displayEmail && displayEmail !== displayName ? `<div class="account-email">${escapeHtml(displayEmail)}</div>` : ''}
            ${flow === 'drive' ? '<div class="account-scope">App-folder backup &amp; restore access granted</div>' : ''}
          </div>
          <div class="flow-badge" title="${escapeHtml(flowLabel)}">${flowIcon}</div>
        </div>`
      : '';

  const errorBoxHtml =
    !success && errorCode
      ? `<div class="error-box" role="alert">
          <span class="error-label">Error code</span>
          <code class="error-code">${escapeHtml(errorCode)}</code>
        </div>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} — Antigravity Toolbox</title>
  ${faviconTag}
  <style>
    *, *::before, *::after {
      box-sizing: border-box;
    }
    :root {
      --canvas: #f8f9fa;
      --card: rgba(255, 255, 255, 0.94);
      --surface-subtle: #f1f3f4;
      --border: #dadce0;
      --text-main: #202124;
      --text-muted: #5f6368;
      --accent-blue: #1a73e8;
      --accent-blue-surface: #e8f0fe;
      --accent-blue-border: #d2e3fc;
      --status-fg: ${success ? '#137333' : '#c5221f'};
      --status-bg: ${success ? '#e6f4ea' : '#fce8e6'};
      --status-border: ${success ? '#ceead6' : '#fad2cf'};
    }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px 16px;
      background-color: var(--canvas);
      background-image:
        radial-gradient(circle at 20% 20%, rgba(66, 133, 244, 0.08), transparent 45%),
        radial-gradient(circle at 80% 80%, rgba(52, 168, 83, 0.06), transparent 45%);
      color: var(--text-main);
      font-family: 'Product Sans', 'Open Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .card {
      position: relative;
      width: 100%;
      max-width: 448px;
      background: var(--card);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border: 1px solid var(--border);
      border-radius: 16px;
      box-shadow: 0 1px 3px rgba(60, 64, 67, 0.08), 0 12px 32px -8px rgba(60, 64, 67, 0.08);
      overflow: hidden;
    }
    .accent-bar {
      height: 4px;
      width: 100%;
      background: linear-gradient(90deg, #4285f4 0%, #ea4335 33%, #fbbc05 66%, #34a853 100%);
    }
    .card-body {
      padding: 32px 28px 28px;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
    }
    .brand-header {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      margin-bottom: 20px;
    }
    .brand-logo {
      width: 52px;
      height: 52px;
      border-radius: 14px;
      object-fit: contain;
      box-shadow: 0 1px 3px rgba(60, 64, 67, 0.1);
    }
    .brand-logo-fallback {
      width: 52px;
      height: 52px;
      border-radius: 14px;
      background: var(--accent-blue-surface);
      border: 1px solid var(--accent-blue-border);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .brand-title-row {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    .brand-name {
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--text-main);
    }
    .version-badge {
      display: inline-flex;
      align-items: center;
      padding: 2px 8px;
      border-radius: 9999px;
      font-size: 11px;
      font-weight: 600;
      color: var(--text-muted);
      background: var(--surface-subtle);
      border: 1px solid var(--border);
    }
    .status-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: 9999px;
      font-size: 12px;
      font-weight: 600;
      color: var(--status-fg);
      background: var(--status-bg);
      border: 1px solid var(--status-border);
      margin-bottom: 16px;
    }
    .status-pill svg {
      width: 15px;
      height: 15px;
      flex-shrink: 0;
    }
    h1 {
      margin: 0 0 8px;
      font-size: 18px;
      font-weight: 600;
      letter-spacing: -0.01em;
      color: var(--text-main);
      line-height: 1.35;
    }
    .detail {
      margin: 0;
      font-size: 14px;
      line-height: 1.6;
      color: var(--text-muted);
      max-width: 360px;
    }
    .account-chip {
      width: 100%;
      margin-top: 20px;
      padding: 12px 14px;
      border-radius: 12px;
      background: var(--surface-subtle);
      border: 1px solid var(--border);
      display: flex;
      align-items: center;
      gap: 12px;
      text-align: left;
    }
    .avatar {
      width: 36px;
      height: 36px;
      border-radius: 9999px;
      background: var(--accent-blue-surface);
      border: 1px solid var(--accent-blue-border);
      color: var(--accent-blue);
      font-size: 13px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .account-meta {
      min-width: 0;
      flex: 1;
    }
    .account-name {
      font-size: 13px;
      font-weight: 600;
      color: var(--text-main);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .account-email {
      font-size: 12px;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .account-scope {
      margin-top: 2px;
      font-size: 11px;
      color: #137333;
      font-weight: 500;
    }
    .flow-badge {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      background: #ffffff;
      border: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .error-box {
      width: 100%;
      margin-top: 18px;
      padding: 10px 14px;
      border-radius: 10px;
      background: var(--status-bg);
      border: 1px solid var(--status-border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      text-align: left;
    }
    .error-label {
      font-size: 12px;
      font-weight: 600;
      color: var(--status-fg);
    }
    .error-code {
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
      color: var(--status-fg);
      background: rgba(255, 255, 255, 0.72);
      padding: 2px 8px;
      border-radius: 6px;
      border: 1px solid var(--status-border);
      word-break: break-all;
    }
    .footer-note {
      width: 100%;
      margin-top: 22px;
      padding-top: 16px;
      border-top: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      font-size: 12px;
      color: var(--text-muted);
    }
    .footer-dot {
      width: 6px;
      height: 6px;
      border-radius: 9999px;
      background: ${success ? '#34a853' : '#ea4335'};
      flex-shrink: 0;
    }
    @media (max-width: 480px) {
      .card-body {
        padding: 26px 20px 22px;
      }
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="accent-bar" aria-hidden="true"></div>
    <div class="card-body">
      <div class="brand-header">
        ${brandLogo}
        <div class="brand-title-row">
          <span class="brand-name">Antigravity Toolbox</span>
          <span class="version-badge">v1</span>
        </div>
      </div>

      <div class="status-pill" role="${success ? 'status' : 'alert'}">
        ${statusIcon}
        <span>${escapeHtml(resolvedBadgeText)}</span>
      </div>

      <h1>${escapeHtml(heading)}</h1>
      <p class="detail">${escapeHtml(detail)}</p>

      ${accountCardHtml}
      ${errorBoxHtml}

      <div class="footer-note">
        <span class="footer-dot" aria-hidden="true"></span>
        <span>${escapeHtml(flowLabel)} &middot; Safe to close this tab</span>
      </div>
    </div>
  </main>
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
