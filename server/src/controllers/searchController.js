import { searchConversations as executeSearch } from "../services/searchService.js";
import {
  sendApiError,
  resolveRequestDb,
  validatePaginationQuery,
  normalizeQueryString,
} from "../utils/httpError.js";

/**
 * Handles full-text search requests across conversation chunks and summaries.
 */
export function searchConversations(req, res, next) {
  try {
    const db = resolveRequestDb(req);
    const { q, project, source, nesting } = req.query;

    if (q === undefined || typeof q !== "string" || !q.trim()) {
      return sendApiError(
        res,
        400,
        "INVALID_QUERY_PARAMS",
        "Query parameter 'q' is required and cannot be empty",
      );
    }

    const paging = validatePaginationQuery(req, res, {
      defaultPage: 1,
      defaultPageSize: 20,
      maxPageSize: 100,
    });
    if (!paging) return;

    const options = {
      page: paging.page,
      pageSize: paging.pageSize,
      project: normalizeQueryString(project, "project"),
      source: normalizeQueryString(source, "source"),
      nesting: normalizeQueryString(nesting, "nesting"),
      rootDir: req.app.locals.rootDir,
    };

    const result = executeSearch(db, q, options);
    res.json(result);
  } catch (err) {
    next(err);
  }
}
