import fs from "node:fs";
import { getDb } from "../db/connection.js";
import { getAntigravityPaths } from "../config/paths.js";

/**
 * Sends a standard backend error envelope response matching 4.6-backend-api-contracts/PRD.md.
 */
export function sendApiError(
  res,
  status,
  code,
  message,
  { retryable = false, details = {} } = {},
) {
  return res.status(status).json({
    error: {
      code,
      message,
      retryable,
      details,
    },
  });
}

/**
 * Creates a structured Error carrying HTTP status, code, and optional retryable/details metadata.
 */
export function createHttpError(
  status,
  code,
  message,
  { retryable = false, details = {} } = {},
) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  err.retryable = retryable;
  err.details = details;
  return err;
}

/**
 * Resolves the active SQLite database instance for an Express request.
 */
export function resolveRequestDb(req) {
  return (
    req.app.locals.db || getDb(undefined, { rootDir: req.app.locals.rootDir })
  );
}

/**
 * Resolves the active SQLite database instance if present, returning null when missing or unreadable.
 */
export function resolveOptionalRequestDb(req) {
  if (req.app.locals.db) {
    return req.app.locals.db;
  }
  const summariesPath = getAntigravityPaths(req.app.locals.rootDir).cli
    .summariesDb;
  if (!fs.existsSync(summariesPath)) {
    return null;
  }
  try {
    return getDb(undefined, { rootDir: req.app.locals.rootDir });
  } catch {
    return null;
  }
}

/**
 * Normalizes a query parameter value to a string (using first element if Express parsed duplicate keys as an array).
 * Returns undefined when absent, or throws 400 INVALID_QUERY_PARAMS if rejectArray is true.
 */
export function normalizeQueryString(
  value,
  paramName = "parameter",
  { rejectArray = false } = {},
) {
  if (value === undefined) return undefined;
  if (Array.isArray(value)) {
    if (rejectArray) {
      throw createHttpError(
        400,
        "INVALID_QUERY_PARAMS",
        `Query parameter '${paramName}' must be a single string`,
      );
    }
    return typeof value[0] === "string" ? value[0] : String(value[0] ?? "");
  }
  return typeof value === "string" ? value : String(value);
}

/**
 * Validates optional page & pageSize query parameters (integer >= 1, pageSize <= maxPageSize).
 * Returns { page, pageSize } when valid, or null after writing a 400 error response.
 */
export function validatePaginationQuery(
  req,
  res,
  { defaultPage = 1, defaultPageSize = 20, maxPageSize = 100 } = {},
) {
  const rawPage = req.query.page;
  const rawPageSize = req.query.pageSize;

  if (rawPage !== undefined) {
    if (
      Array.isArray(rawPage) ||
      typeof rawPage !== "string" ||
      !rawPage.trim() ||
      !Number.isInteger(Number(rawPage)) ||
      Number(rawPage) < 1
    ) {
      sendApiError(
        res,
        400,
        "INVALID_QUERY_PARAMS",
        "Invalid query parameters: page must be an integer >= 1",
      );
      return null;
    }
  }

  if (rawPageSize !== undefined) {
    if (
      Array.isArray(rawPageSize) ||
      typeof rawPageSize !== "string" ||
      !rawPageSize.trim() ||
      !Number.isInteger(Number(rawPageSize)) ||
      Number(rawPageSize) < 1 ||
      Number(rawPageSize) > maxPageSize
    ) {
      sendApiError(
        res,
        400,
        "INVALID_QUERY_PARAMS",
        `Invalid query parameters: pageSize must be an integer between 1 and ${maxPageSize}`,
      );
      return null;
    }
  }

  return {
    page: rawPage !== undefined ? parseInt(rawPage, 10) : defaultPage,
    pageSize:
      rawPageSize !== undefined ? parseInt(rawPageSize, 10) : defaultPageSize,
  };
}
