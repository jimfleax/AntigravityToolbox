export class ApiError extends Error {
  constructor(message, status = 500, code = 'INTERNAL_ERROR', details = null) {
    super(message);
    this.name = 'ApiError';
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
    if (value !== undefined && value !== null && value !== '') {
      searchParams.set(key, String(value));
    }
  }
  const query = searchParams.toString();
  return query ? `?${query}` : '';
}

function getInitialApiBase() {
  if (typeof window === 'undefined') return '';
  if (window.__API_BASE__) return window.__API_BASE__;

  // Check URL query parameters (e.g. ?apiPort=34567 passed in dev mode)
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const apiPort = urlParams.get('apiPort');
    if (apiPort) {
      return `http://127.0.0.1:${apiPort}`;
    }
  } catch {}

  if (window.__ELECTRON_PORT__) {
    return `http://127.0.0.1:${window.__ELECTRON_PORT__}`;
  }

  return import.meta.env?.VITE_API_BASE_URL || '';
}

const API_BASE_URL = getInitialApiBase();

/**
 * Standard fetch wrapper for JSON and text requests with error mapping, timeouts, and signal support.
 * @param {string} endpoint
 * @param {RequestInit & { params?: Record<string, any>, timeout?: number }} [options]
 * @returns {Promise<any>}
 */
export async function apiClient(endpoint, options = {}) {
  const { params, headers = {}, timeout = 30000, ...customConfig } = options;
  const queryString = buildQueryString(params);
  const url = `${API_BASE_URL}${endpoint}${queryString}`;

  const config = {
    method: customConfig.method || 'GET',
    headers: {
      Accept: 'application/json, text/plain, */*',
      ...headers
    },
    ...customConfig
  };

  if (config.body && typeof config.body === 'object' && !(config.body instanceof FormData)) {
    config.headers['Content-Type'] = 'application/json';
    config.body = JSON.stringify(config.body);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(new Error('Request timed out')), timeout);

  let response;
  try {
    const signal = customConfig.signal
      ? (typeof AbortSignal.any === 'function' ? AbortSignal.any([customConfig.signal, controller.signal]) : customConfig.signal)
      : controller.signal;

    response = await fetch(url, { ...config, signal });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw err; // Preserve native AbortError for TanStack Query
    }
    throw new ApiError(`Network error: ${err.message}`, 0, 'NETWORK_ERROR');
  } finally {
    clearTimeout(timeoutId);
  }

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');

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
    let message = response.statusText || 'Request failed';
    let code = `HTTP_${response.status}`;

    if (typeof data === 'string') {
      message = data.startsWith('<') ? `Server Error (${response.status})` : data;
    } else if (data && typeof data === 'object') {
      if (typeof data.error === 'string') {
        message = data.error;
      } else if (data.error && typeof data.error.message === 'string') {
        message = data.error.message;
        code = data.error.code || code;
      } else if (typeof data.message === 'string') {
        message = data.message;
      }
    }

    throw new ApiError(message, response.status, code, data);
  }

  return data;
}

export default apiClient;
