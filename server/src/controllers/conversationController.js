import {
  listConversations as fetchConversations,
  getConversationStats as fetchStats,
  getConversationTree as fetchTree
} from '../services/conversationService.js';
import { getProjectsList } from '../services/projectService.js';
import { isValidConversationId } from '../utils/pathSecurity.js';
import {
  sendApiError,
  resolveRequestDb,
  validatePaginationQuery,
  normalizeQueryString
} from '../utils/httpError.js';

export function listConversations(req, res, next) {
  try {
    const db = resolveRequestDb(req);
    const paging = validatePaginationQuery(req, res, { defaultPage: 1, defaultPageSize: 20, maxPageSize: 100 });
    if (!paging) return;

    const { sort, order, project, source, status, dateRange, from, to, locked, nesting, search, q } = req.query;

    const normSearch = normalizeQueryString(search, 'search');
    const normQ = normalizeQueryString(q, 'q');
    const searchTerm = (normSearch || normQ || '').trim();

    const filters = {
      project: normalizeQueryString(project, 'project'),
      source: normalizeQueryString(source, 'source'),
      status: normalizeQueryString(status, 'status'),
      dateRange: normalizeQueryString(dateRange, 'dateRange'),
      from: normalizeQueryString(from, 'from'),
      to: normalizeQueryString(to, 'to'),
      locked: normalizeQueryString(locked, 'locked'),
      nesting: normalizeQueryString(nesting, 'nesting'),
      sort: normalizeQueryString(sort, 'sort'),
      order: normalizeQueryString(order, 'order'),
      search: searchTerm
    };
    const pagination = {
      page: paging.page,
      pageSize: paging.pageSize,
      sort: filters.sort,
      order: filters.order
    };
    const presenceLocks = req.app.locals.presenceLocks || null;

    const result = fetchConversations(db, filters, pagination, presenceLocks, {
      rootDir: req.app.locals.rootDir
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export function getConversationStats(req, res, next) {
  try {
    const db = resolveRequestDb(req);
    const presenceLocks = req.app.locals.presenceLocks || null;
    const stats = fetchStats(db, presenceLocks, { rootDir: req.app.locals.rootDir });
    res.json(stats);
  } catch (err) {
    next(err);
  }
}

export function getProjects(req, res, next) {
  try {
    const db = resolveRequestDb(req);
    const projects = getProjectsList(db, null, { rootDir: req.app.locals.rootDir });
    res.json({
      projects,
      total: projects.length
    });
  } catch (err) {
    next(err);
  }
}

export function getConversationTree(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidConversationId(id)) {
      return sendApiError(res, 400, 'INVALID_CONVERSATION_ID', 'Invalid conversation ID format');
    }

    const db = resolveRequestDb(req);
    const tree = fetchTree(db, id, { rootDir: req.app.locals.rootDir });
    if (!tree) {
      return sendApiError(res, 404, 'CONVERSATION_NOT_FOUND', 'Conversation not found');
    }
    res.json(tree);
  } catch (err) {
    next(err);
  }
}
