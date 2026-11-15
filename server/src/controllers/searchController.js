import { getDb } from '../db/connection.js';
import { searchConversations as executeSearch } from '../services/searchService.js';

/**
 * Handles full-text search requests across conversation chunks and summaries.
 */
export function searchConversations(req, res, next) {
  try {
    const db = req.app.locals.db || getDb();
    const { q, page, pageSize, project, source, nesting } = req.query;

    if (q === undefined || typeof q !== 'string' || !q.trim()) {
      return res.status(400).json({
        error: {
          message: "Query parameter 'q' is required and cannot be empty",
          code: 'INVALID_QUERY_PARAMS'
        }
      });
    }

    if (page !== undefined && (!Number.isInteger(Number(page)) || Number(page) < 1)) {
      return res.status(400).json({
        error: {
          message: 'Invalid query parameters: page must be an integer >= 1',
          code: 'INVALID_QUERY_PARAMS'
        }
      });
    }

    if (
      pageSize !== undefined &&
      (!Number.isInteger(Number(pageSize)) || Number(pageSize) < 1 || Number(pageSize) > 100)
    ) {
      return res.status(400).json({
        error: {
          message: 'Invalid query parameters: pageSize must be an integer between 1 and 100',
          code: 'INVALID_QUERY_PARAMS'
        }
      });
    }

    const options = {
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 20,
      project,
      source,
      nesting,
      rootDir: req.app.locals.rootDir
    };

    const result = executeSearch(db, q, options);
    res.json(result);
  } catch (err) {
    next(err);
  }
}
