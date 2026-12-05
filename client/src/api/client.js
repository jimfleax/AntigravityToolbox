export class ApiError extends Error {
  constructor(message, status = 500, code = "INTERNAL_ERROR", details = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * Builds a query string from an object, omitting empty or undefined parameters.
 * @param {Record<string, any>} params
 * @returns {string}
 */
export function buildQueryString(params = {}) {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      searchParams.set(key, String(value));
    }
  }
  const query = searchParams.toString();
  return query ? `?${query}` : "";
}

/**
 * Parses and validates a loopback TCP port number (1..65535).
 * @param {unknown} rawPort
 * @returns {number | null}
 */
export function parseValidLoopbackPort(rawPort) {
  if (rawPort === null || rawPort === undefined) return null;
  const str = String(rawPort).trim();
  if (!/^\d{1,5}$/.test(str)) return null;
  const port = Number(str);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return port;
}

/**
 * Resolves the initial API base URL from window globals or validated ?apiPort query parameter.
 * @returns {string}
 */
export function getInitialApiBase() {
  if (typeof window === "undefined") return "";
  if (window.__API_BASE__) return window.__API_BASE__;

  // Check URL query parameters (e.g. ?apiPort=34567 passed in dev mode)
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const apiPort = parseValidLoopbackPort(urlParams.get("apiPort"));
    if (apiPort !== null) {
      return `http://127.0.0.1:${apiPort}`;
    }
  } catch {}

  const electronPort = parseValidLoopbackPort(window.__ELECTRON_PORT__);
  if (electronPort !== null) {
    return `http://127.0.0.1:${electronPort}`;
  }

  return import.meta.env?.VITE_API_BASE_URL || "";
}

const API_BASE_URL = getInitialApiBase();

/**
 * Returns the resolved API base URL for the current runtime.
 * @returns {string}
 */
export function getApiBaseUrl() {
  if (typeof window !== "undefined" && window.__API_BASE__) {
    return window.__API_BASE__;
  }
  return API_BASE_URL;
}

/**
 * Builds a full API URL with optional query parameters.
 * @param {string} endpoint
 * @param {Record<string, any>} [params]
 * @returns {string}
 */
export function buildApiUrl(endpoint, params) {
  return `${getApiBaseUrl()}${endpoint}${buildQueryString(params)}`;
}

// Ephemeral in-memory Bearer token (Electron dev cross-origin fallback; never persisted)
let inMemoryAuthToken = null;
// Ephemeral in-memory double-submit CSRF token for cookie-authenticated web sessions
let inMemoryCsrfToken = null;
let inFlightCsrfPromise = null;
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function setAuthToken(token) {
  inMemoryAuthToken =
    typeof token === "string" && token.length > 0 ? token : null;
}

export function getAuthToken() {
  return inMemoryAuthToken;
}

export function clearAuthToken() {
  inMemoryAuthToken = null;
}

/**
 * Sets the cached in-memory CSRF token used for cookie-authenticated mutations.
 * @param {string | null} token
 */
export function setCsrfToken(token) {
  inMemoryCsrfToken =
    typeof token === "string" && token.length > 0 ? token : null;
}

/**
 * Returns the currently cached in-memory CSRF token, or null if unset.
 * @returns {string | null}
 */
export function getCsrfToken() {
  return inMemoryCsrfToken;
}

/**
 * Clears the cached in-memory CSRF token.
 */
export function clearCsrfToken() {
  inMemoryCsrfToken = null;
}

function fetchFreshCsrfToken(credentials, signal) {
  if (!inFlightCsrfPromise) {
    inFlightCsrfPromise = (async () => {
      const csrfRes = await fetch(buildApiUrl("/api/auth/csrf"), {
        credentials,
        ...(signal ? { signal } : {}),
      });
      if (!csrfRes.ok) {
        return null;
      }
      const csrfData = await csrfRes.json();
      if (
        csrfData &&
        typeof csrfData.csrfToken === "string" &&
        csrfData.csrfToken
      ) {
        setCsrfToken(csrfData.csrfToken);
        return csrfData.csrfToken;
      }
      return null;
    })().finally(() => {
      inFlightCsrfPromise = null;
    });
  }
  return inFlightCsrfPromise;
}

const AUTH_REDIRECT_COOLDOWN_MS = 3000;
let isRedirectingToSignin = false;
let redirectResetTimer = null;
let authHandlers = {
  onUnauthorized: null,
  onToast: null,
  onRedirect: null,
  getCurrentPath: null,
};

/**
 * Registers callbacks for 401 session-expiry handling and returns an unregister function.
 */
export function registerAuthHandlers(handlers = {}) {
  const prev = { ...authHandlers };
  authHandlers = {
    onUnauthorized: handlers.onUnauthorized ?? null,
    onToast: handlers.onToast ?? null,
    onRedirect: handlers.onRedirect ?? null,
    getCurrentPath: handlers.getCurrentPath ?? null,
  };
  return () => {
    authHandlers = prev;
  };
}

/**
 * Resets module-level auth client state (used by unit tests).
 */
export function resetAuthClientState() {
  clearAuthToken();
  clearCsrfToken();
  inFlightCsrfPromise = null;
  isRedirectingToSignin = false;
  if (redirectResetTimer) {
    clearTimeout(redirectResetTimer);
    redirectResetTimer = null;
  }
  authHandlers = {
    onUnauthorized: null,
    onToast: null,
    onRedirect: null,
    getCurrentPath: null,
  };
}

function shouldHandleUnauthorized(endpoint, skipAuthRedirect) {
  if (skipAuthRedirect || typeof endpoint !== "string") return false;
  const normalized = endpoint.replace(/^\/+/, "/");
  return !normalized.startsWith("/api/auth/");
}

function handleUnauthorizedResponse(endpoint) {
  clearAuthToken();
  clearCsrfToken();
  if (typeof window === "undefined") return;

  const currentPath = authHandlers.getCurrentPath
    ? authHandlers.getCurrentPath()
    : window.location.pathname;

  if (typeof currentPath === "string" && currentPath.startsWith("/signin")) {
    return;
  }
  if (isRedirectingToSignin) {
    return;
  }

  // Flip synchronously before throwing so concurrent 401s emit only one toast + redirect.
  isRedirectingToSignin = true;
  if (redirectResetTimer) {
    clearTimeout(redirectResetTimer);
  }
  redirectResetTimer = setTimeout(() => {
    isRedirectingToSignin = false;
    redirectResetTimer = null;
  }, AUTH_REDIRECT_COOLDOWN_MS);

  const redirectUrl = "/signin?error=session_expired";
  if (authHandlers.onUnauthorized) {
    authHandlers.onUnauthorized({ endpoint, redirectUrl });
    return;
  }

  authHandlers.onToast?.({
    title: "Session expired",
    description: "Your session expired. Please sign in again.",
    variant: "destructive",
  });
  const redirectFn =
    authHandlers.onRedirect || ((u) => window.location.assign(u));
  redirectFn(redirectUrl);
}

/**
 * Standard fetch wrapper for JSON and text requests with error mapping, timeouts, and signal support.
 * @param {string} endpoint
 * @param {RequestInit & { params?: Record<string, any>, timeout?: number, skipAuthRedirect?: boolean }} [options]
 * @returns {Promise<any>}
 */
export async function apiClient(endpoint, options = {}) {
  const {
    params,
    headers = {},
    timeout = 30000,
    skipAuthRedirect = false,
    _isCsrfRetry = false,
    ...customConfig
  } = options;
  const url = buildApiUrl(endpoint, params);
  const method = String(customConfig.method || "GET").toUpperCase();

  const mergedHeaders = {
    Accept: "application/json, text/plain, */*",
    ...headers,
  };

  if (
    inMemoryAuthToken &&
    !mergedHeaders.Authorization &&
    !mergedHeaders.authorization
  ) {
    mergedHeaders.Authorization = `Bearer ${inMemoryAuthToken}`;
  }

  if (_isCsrfRetry) {
    delete mergedHeaders["X-CSRF-Token"];
    delete mergedHeaders["x-csrf-token"];
  }

  const hasBearerHeader = Boolean(
    mergedHeaders.Authorization || mergedHeaders.authorization,
  );
  if (
    MUTATING_METHODS.has(method) &&
    !hasBearerHeader &&
    inMemoryCsrfToken &&
    !mergedHeaders["X-CSRF-Token"] &&
    !mergedHeaders["x-csrf-token"]
  ) {
    mergedHeaders["X-CSRF-Token"] = inMemoryCsrfToken;
  }

  const config = {
    credentials: customConfig.credentials ?? "include",
    ...customConfig,
    method,
    headers: mergedHeaders,
  };

  if (
    config.body &&
    typeof config.body === "object" &&
    !(config.body instanceof FormData)
  ) {
    config.headers["Content-Type"] = "application/json";
    config.body = JSON.stringify(config.body);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(new Error("Request timed out")),
    timeout,
  );

  let response;
  try {
    const signal = customConfig.signal
      ? typeof AbortSignal.any === "function"
        ? AbortSignal.any([customConfig.signal, controller.signal])
        : customConfig.signal
      : controller.signal;

    response = await fetch(url, { ...config, signal });
  } catch (err) {
    if (err.name === "AbortError") {
      throw err; // Preserve native AbortError for TanStack Query
    }
    throw new ApiError(`Network error: ${err.message}`, 0, "NETWORK_ERROR");
  } finally {
    clearTimeout(timeoutId);
  }

  const contentType = response.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");

  let data;
  if (isJson) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  } else {
    data = await response.text();
  }

  if (!response.ok) {
    let message = response.statusText || "Request failed";
    let code = `HTTP_${response.status}`;

    if (typeof data === "string") {
      message = data.startsWith("<")
        ? `Server Error (${response.status})`
        : data;
    } else if (data && typeof data === "object") {
      if (typeof data.error === "string") {
        message = data.error;
      } else if (data.error && typeof data.error.message === "string") {
        message = data.error.message;
        code = data.error.code || code;
      } else if (typeof data.message === "string") {
        message = data.message;
      }
    }

    if (
      response.status === 403 &&
      code === "CSRF_TOKEN_INVALID" &&
      !hasBearerHeader &&
      !_isCsrfRetry
    ) {
      clearCsrfToken();
      try {
        const refreshedToken = await fetchFreshCsrfToken(
          customConfig.credentials ?? "include",
          customConfig.signal,
        );
        if (refreshedToken) {
          return apiClient(endpoint, { ...options, _isCsrfRetry: true });
        }
      } catch {
        // Fall through and throw the original CSRF error
      }
    }

    if (
      typeof endpoint === "string" &&
      endpoint.replace(/^\/+/, "/").startsWith("/api/auth/signout")
    ) {
      clearCsrfToken();
    }

    if (
      response.status === 401 &&
      code !== "INTEGRATION_ERROR" &&
      shouldHandleUnauthorized(endpoint, skipAuthRedirect)
    ) {
      handleUnauthorizedResponse(endpoint);
    }

    throw new ApiError(message, response.status, code, data);
  }

  if (
    data &&
    typeof data === "object" &&
    typeof data.csrfToken === "string" &&
    data.csrfToken
  ) {
    setCsrfToken(data.csrfToken);
  }
  if (
    typeof endpoint === "string" &&
    endpoint.replace(/^\/+/, "/").startsWith("/api/auth/signout")
  ) {
    clearCsrfToken();
  }

  return data;
}

export default apiClient;
