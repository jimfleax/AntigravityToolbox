import {
  listConversations as fetchConversations,
  getConversationStats as fetchStats,
  getConversationTree as fetchTree,
} from "../services/conversationService.js";
import { getProjectsList } from "../services/projectService.js";
import { isValidConversationId } from "../utils/pathSecurity.js";
import {
  sendApiError,
  resolveRequestDb,
  validatePaginationQuery,
  normalizeQueryString,
} from "../utils/httpError.js";

export function listConversations(req, res, next) {
  try {
    const db = resolveRequestDb(req);
    const paging = validatePaginationQuery(req, res, {
      defaultPage: 1,
      defaultPageSize: 20,
      maxPageSize: 100,
    });
    if (!paging) return;

    const {
      sort,
      order,
      project,
      source,
      status,
      dateRange,
      from,
      to,
      locked,
      nesting,
      search,
      q,
    } = req.query;

    const normSearch = normalizeQueryString(search, "search");
    const normQ = normalizeQueryString(q, "q");
    const searchTerm = (normSearch || normQ || "").trim();

    const filters = {
      project: normalizeQueryString(project, "project"),
      source: normalizeQueryString(source, "source"),
      status: normalizeQueryString(status, "status"),
      dateRange: normalizeQueryString(dateRange, "dateRange"),
      from: normalizeQueryString(from, "from"),
      to: normalizeQueryString(to, "to"),
      locked: normalizeQueryString(locked, "locked"),
      nesting: normalizeQueryString(nesting, "nesting"),
      sort: normalizeQueryString(sort, "sort"),
      order: normalizeQueryString(order, "order"),
      search: searchTerm,
    };
    const pagination = {
      page: paging.page,
      pageSize: paging.pageSize,
      sort: filters.sort,
      order: filters.order,
    };
    const presenceLocks = req.app.locals.presenceLocks || null;

    const result = fetchConversations(db, filters, pagination, presenceLocks, {
      rootDir: req.app.locals.rootDir,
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
    const stats = fetchStats(db, presenceLocks, {
      rootDir: req.app.locals.rootDir,
    });
    res.json(stats);
  } catch (err) {
    next(err);
  }
}

export function getProjects(req, res, next) {
  try {
    const db = resolveRequestDb(req);
    const allProjects = getProjectsList(db, null, {
      rootDir: req.app.locals.rootDir,
    });

    if (req.query.page === undefined && req.query.pageSize === undefined) {
      return res.json({
        projects: allProjects,
        total: allProjects.length,
      });
    }

    const paging = validatePaginationQuery(req, res, {
      defaultPage: 1,
      defaultPageSize: 12,
      maxPageSize: 100,
    });
    if (!paging) return;

    const search = (normalizeQueryString(req.query.search, "search") || "")
      .trim()
      .toLowerCase();
    const activity =
      normalizeQueryString(req.query.activity, "activity") || "all";
    const type = normalizeQueryString(req.query.type, "type") || "all";
    const sort =
      normalizeQueryString(req.query.sort, "sort") || "conversations";
    const order =
      (
        normalizeQueryString(req.query.order, "order") || "desc"
      ).toLowerCase() === "asc"
        ? 1
        : -1;

    let filtered = [...allProjects];
    if (search) {
      filtered = filtered.filter(
        (p) =>
          p.name.toLowerCase().includes(search) ||
          (p.workspace_path &&
            p.workspace_path.toLowerCase().includes(search)) ||
          (p.project_id && p.project_id.toLowerCase().includes(search)),
      );
    }
    if (activity === "active7d") {
      const cutoff = Date.now() - 7 * 86400 * 1000;
      filtered = filtered.filter(
        (p) => p.last_activity && Date.parse(p.last_activity) >= cutoff,
      );
    } else if (activity === "active30d") {
      const cutoff = Date.now() - 30 * 86400 * 1000;
      filtered = filtered.filter(
        (p) => p.last_activity && Date.parse(p.last_activity) >= cutoff,
      );
    } else if (activity === "highVolume") {
      filtered = filtered.filter((p) => (p.conversation_count || 0) >= 10);
    }

    if (type === "local") {
      filtered = filtered.filter((p) => p.is_local_dir);
    } else if (type === "subagents") {
      filtered = filtered.filter((p) => (p.subagent_count || 0) > 0);
    } else if (type === "roots") {
      filtered = filtered.filter(
        (p) => (p.root_count || 0) > 0 && (p.subagent_count || 0) === 0,
      );
    }

    filtered.sort((a, b) => {
      let cmp;
      if (sort === "last_activity") {
        cmp =
          (Date.parse(a.last_activity || "") || 0) -
          (Date.parse(b.last_activity || "") || 0);
      } else if (sort === "name") {
        cmp = a.name.localeCompare(b.name);
      } else if (sort === "root_count") {
        cmp = (a.root_count || 0) - (b.root_count || 0);
      } else if (sort === "subagent_count") {
        cmp = (a.subagent_count || 0) - (b.subagent_count || 0);
      } else {
        cmp = (a.conversation_count || 0) - (b.conversation_count || 0);
      }
      return cmp * order;
    });

    const total = filtered.length;
    const offset = (paging.page - 1) * paging.pageSize;
    const paged = filtered.slice(offset, offset + paging.pageSize);
    const totalPages = Math.max(1, Math.ceil(total / paging.pageSize));
    const hasMore = paging.page * paging.pageSize < total;

    res.json({
      projects: paged,
      total,
      pagination: {
        page: paging.page,
        pageSize: paging.pageSize,
        total,
        totalPages,
        hasMore,
        nextPage: hasMore ? paging.page + 1 : null,
      },
    });
  } catch (err) {
    next(err);
  }
}

export function getConversationTree(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidConversationId(id)) {
      return sendApiError(
        res,
        400,
        "INVALID_CONVERSATION_ID",
        "Invalid conversation ID format",
      );
    }

    const db = resolveRequestDb(req);
    const tree = fetchTree(db, id, { rootDir: req.app.locals.rootDir });
    if (!tree) {
      return sendApiError(
        res,
        404,
        "CONVERSATION_NOT_FOUND",
        "Conversation not found",
      );
    }
    res.json(tree);
  } catch (err) {
    next(err);
  }
}
