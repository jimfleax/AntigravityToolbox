import { apiClient, buildApiUrl } from './client.js';

let browserRedirectHandler = null;

/**
 * Allows tests to intercept top-level OAuth browser redirects without mutating window.location.
 * @param {((url: string) => void) | null} handler
 */
export function setBrowserRedirectHandler(handler) {
  browserRedirectHandler = typeof handler === 'function' ? handler : null;
}

/**
 * Navigates the top-level browser window (used for OAuth full-page redirects).
 * @param {string} url
 */
export function redirectBrowserTo(url) {
  if (browserRedirectHandler) {
    browserRedirectHandler(url);
    return;
  }
  if (typeof window !== 'undefined' && window.location) {
    window.location.assign(url);
  }
}

/**
 * Sanitizes a post-login redirect path to prevent open redirects and /signin loops.
 * @param {string | null | undefined} rawPath
 * @returns {string}
 */
export function sanitizeRedirectPath(rawPath) {
  if (typeof rawPath !== 'string') return '/';
  const trimmed = rawPath.trim();
  if (!trimmed || !trimmed.startsWith('/')) return '/';
  if (trimmed.startsWith('//') || trimmed.includes('\\')) return '/';

  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return '/';
  }

  if (/^\/signin(?:$|[/?#])/i.test(trimmed)) {
    return '/';
  }

  return trimmed;
}

export function fetchAuthConfig() {
  return apiClient('/api/auth/config', { skipAuthRedirect: true });
}

export function saveAuthConfig({ clientId, clientSecret }) {
  const payload = { clientId };
  if (clientSecret) {
    payload.clientSecret = clientSecret;
  }
  return apiClient('/api/auth/config', {
    method: 'POST',
    body: payload,
    skipAuthRedirect: true
  });
}

export function deleteAuthConfig() {
  return apiClient('/api/auth/config', {
    method: 'DELETE',
    skipAuthRedirect: true
  });
}

export function fetchAuthSession() {
  return apiClient('/api/auth/session', { skipAuthRedirect: true });
}

export function getGoogleAuthStartUrl(redirectTo = '/') {
  const safePath = sanitizeRedirectPath(redirectTo);
  return buildApiUrl('/api/auth/google', {
    redirectTo: safePath,
    mode: 'web'
  });
}

export function createElectronAuthTx({ redirectTo = '/' } = {}) {
  const safePath = sanitizeRedirectPath(redirectTo);
  return apiClient('/api/auth/tx', {
    method: 'POST',
    body: {
      mode: 'electron',
      redirectTo: safePath
    },
    skipAuthRedirect: true
  });
}

export function pollElectronAuthTx(txId, txSecret, { signal } = {}) {
  return apiClient(`/api/auth/tx/${encodeURIComponent(txId)}`, {
    headers: {
      'X-Tx-Secret': txSecret
    },
    signal,
    skipAuthRedirect: true
  });
}

export function claimElectronAuthTx(txId, txSecret, { signal } = {}) {
  return apiClient(`/api/auth/tx/${encodeURIComponent(txId)}/claim`, {
    method: 'POST',
    body: { txSecret },
    signal,
    skipAuthRedirect: true
  });
}

export function cancelElectronAuthTx(txId, txSecret) {
  return apiClient(`/api/auth/tx/${encodeURIComponent(txId)}/cancel`, {
    method: 'POST',
    body: { txSecret },
    skipAuthRedirect: true
  });
}

export function signOutAuth() {
  return apiClient('/api/auth/signout', {
    method: 'POST',
    skipAuthRedirect: true
  });
}
