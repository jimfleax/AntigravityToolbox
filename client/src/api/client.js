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

/**
 * Standard fetch wrapper for JSON and text requests with error mapping.
 * @param {string} endpoint
 * @param {RequestInit & { params?: Record<string, any> }} [options]
 * @returns {Promise<any>}
 */
export async function apiClient(endpoint, options = {}) {
  const { params, headers = {}, ...customConfig } = options;
  const queryString = buildQueryString(params);
  const url = `${endpoint}${queryString}`;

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

  let response;
  try {
    response = await fetch(url, config);
  } catch (err) {
    throw new ApiError(`Network error: ${err.message}`, 0, 'NETWORK_ERROR');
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
    const errorData = data?.error || {};
    const message = errorData.message || (typeof data === 'string' ? data : response.statusText) || 'Request failed';
    const code = errorData.code || `HTTP_${response.status}`;
    throw new ApiError(message, response.status, code, data);
  }

  return data;
}
