import rateLimit from "express-rate-limit";
import { sendApiError } from "../utils/httpError.js";

const DEFAULT_WINDOW_MS = 60_000;

/**
 * Builds an express-rate-limit middleware returning the standard JSON error envelope.
 */
export function createRateLimiter({
  windowMs = DEFAULT_WINDOW_MS,
  limit = 1000,
  message = "Too many requests. Please slow down and try again.",
  skip,
} = {}) {
  return rateLimit({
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
  });
}

export function isAuthTxPollRequest(req) {
  return req.method === "GET" && /^\/tx\/[^/]+$/.test(req.path);
}

/**
 * Builds the standard loopback-safe rate limiters for API, Auth, tx polling, and sensitive FS/SPA endpoints.
 */
export function createRateLimiters(overrides = {}) {
  const windowMs = overrides.windowMs ?? DEFAULT_WINDOW_MS;
  return {
    apiLimiter: createRateLimiter({
      windowMs,
      limit: overrides.apiLimit ?? 1000,
    }),
    apiRouterLimiter: createRateLimiter({
      windowMs,
      limit: overrides.apiLimit ?? 1000,
    }),
    authLimiter: createRateLimiter({
      windowMs,
      limit: overrides.authLimit ?? 120,
      message: "Too many authentication requests. Please try again shortly.",
      skip: isAuthTxPollRequest,
    }),
    txPollLimiter: createRateLimiter({
      windowMs,
      limit: overrides.txPollLimit ?? 600,
      message: "Too many transaction poll requests. Please try again shortly.",
    }),
    sensitiveLimiter: createRateLimiter({
      windowMs,
      limit: overrides.sensitiveLimit ?? 120,
    }),
  };
}
