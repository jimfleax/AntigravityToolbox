import { getDb } from '../db/connection.js';
import {
  listConversations as fetchConversations,
  getConversationStats as fetchStats,
  getConversationTree as fetchTree
} from '../services/conversationService.js';
import { getProjectsList } from '../services/projectService.js';

export function listConversations(req, res, next) {
  try {
    const db = req.app.locals.db || getDb();
    const {
      page, pageSize, sort, order,
      project, source, status, dateRange, from, to, locked, nesting, search, q
    } = req.query;

    if (page !== undefined && (!Number.isInteger(Number(page)) || Number(page) < 1)) {
      return res.status(400).json({
        error: {
          message: 'Invalid query parameters: page must be an integer >= 1',
          code: 'INVALID_QUERY_PARAMS'
        }
      });
    }

    if (pageSize !== undefined && (!Number.isInteger(Number(pageSize)) || Number(pageSize) < 1 || Number(pageSize) > 100)) {
      return res.status(400).json({
        error: {
          message: 'Invalid query parameters: pageSize must be an integer between 1 and 100',
          code: 'INVALID_QUERY_PARAMS'
        }
      });
    }

    const searchTerm = (search || q || '').trim();
    const filters = { project, source, status, dateRange, from, to, locked, nesting, sort, order, search: searchTerm };
    const pagination = { page, pageSize, sort, order };
    const presenceLocks = req.app.locals.presenceLocks || null;

    const result = fetchConversations(db, filters, pagination, presenceLocks);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export function getConversationStats(req, res, next) {
  try {
    const db = req.app.locals.db || getDb();
    const presenceLocks = req.app.locals.presenceLocks || null;
    const stats = fetchStats(db, presenceLocks);
    res.json(stats);
  } catch (err) {
    next(err);
  }
}

export function getProjects(req, res, next) {
  try {
    const db = req.app.locals.db || getDb();
    const projects = getProjectsList(db);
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
    const db = req.app.locals.db || getDb();
    const { id } = req.params;
    const tree = fetchTree(db, id);
    if (!tree) {
      return res.status(404).json({
        error: {
          message: 'Conversation not found',
          code: 'CONVERSATION_NOT_FOUND'
        }
      });
    }
    res.json(tree);
  } catch (err) {
    next(err);
  }
}
