import rateLimit from "express-rate-limit";
import { sendApiError } from "../utils/httpError.js";

const DEFAULT_WINDOW_MS = 60_000;

/**
 * Builds express-rate-limit options returning the standard JSON error envelope.
 */
export function buildRateLimitOptions({
  windowMs = DEFAULT_WINDOW_MS,
  limit = 1000,
  message = "Too many requests. Please slow down and try again.",
  skip,
} = {}) {
  return {
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    ...(typeof skip === "function" ? { skip } : {}),
    validate: {
      trustProxy: false,
      xForwardedForHeader: false,
    },
    handler: (_req, res) =>
      sendApiError(res, 429, "RATE_LIMIT_EXCEEDED", message, {
        retryable: true,
      }),
  };
}

/**
 * Builds an express-rate-limit middleware returning the standard JSON error envelope.
 */
export function createRateLimiter(options = {}) {
  return rateLimit(buildRateLimitOptions(options));
}

export function isAuthTxPollRequest(req) {
  return req.method === "GET" && /^\/tx\/[^/]+$/.test(req.path);
}

export function createApiRateLimitOptions(overrides = {}) {
  return buildRateLimitOptions({
    windowMs: overrides.windowMs ?? DEFAULT_WINDOW_MS,
    limit: overrides.apiLimit ?? 1000,
  });
}

export function createAuthRateLimitOptions(overrides = {}) {
  return buildRateLimitOptions({
    windowMs: overrides.windowMs ?? DEFAULT_WINDOW_MS,
    limit: overrides.authLimit ?? 120,
    message: "Too many authentication requests. Please try again shortly.",
    skip: isAuthTxPollRequest,
  });
}

export function createTxPollRateLimitOptions(overrides = {}) {
  return buildRateLimitOptions({
    windowMs: overrides.windowMs ?? DEFAULT_WINDOW_MS,
    limit: overrides.txPollLimit ?? 600,
    message: "Too many transaction poll requests. Please try again shortly.",
  });
}

export function createSensitiveRateLimitOptions(overrides = {}) {
  return buildRateLimitOptions({
    windowMs: overrides.windowMs ?? DEFAULT_WINDOW_MS,
    limit: overrides.sensitiveLimit ?? 120,
  });
}

/**
 * Builds the standard loopback-safe rate limiters for API, Auth, tx polling, and sensitive FS/SPA endpoints.
 */
export function createRateLimiters(overrides = {}) {
  return {
    apiLimiter: rateLimit(createApiRateLimitOptions(overrides)),
    apiRouterLimiter: rateLimit(createApiRateLimitOptions(overrides)),
    authLimiter: rateLimit(createAuthRateLimitOptions(overrides)),
    txPollLimiter: rateLimit(createTxPollRateLimitOptions(overrides)),
    sensitiveLimiter: rateLimit(createSensitiveRateLimitOptions(overrides)),
  };
}
