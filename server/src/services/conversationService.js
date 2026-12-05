import { PATHS, getAntigravityPaths } from "../config/paths.js";
import { getLivePresenceLocks } from "./presenceLockService.js";
import {
  resolveWorkspacePath,
  resolveProjectName,
  loadProjectsJson,
} from "./projectService.js";
import {
  buildRootWorkspaceMap,
  resolveConversationWorkspace,
} from "./shared/workspaceResolution.js";

const ORDER_BY_CLAUSES = Object.freeze({
  last_modified_time: Object.freeze({
    ASC: "ORDER BY c.last_modified_time ASC",
    DESC: "ORDER BY c.last_modified_time DESC",
  }),
  step_count: Object.freeze({
    ASC: "ORDER BY c.step_count ASC",
    DESC: "ORDER BY c.step_count DESC",
  }),
  last_user_input_time: Object.freeze({
    ASC: "ORDER BY c.last_user_input_time ASC",
    DESC: "ORDER BY c.last_user_input_time DESC",
  }),
  title: Object.freeze({
    ASC: "ORDER BY c.title ASC",
    DESC: "ORDER BY c.title DESC",
  }),
});

export function getPresenceLocks(
  presenceDir = PATHS.cli.presenceDir,
  options = {},
) {
  return getLivePresenceLocks(presenceDir, options);
}

export function listConversations(
  db,
  filters = {},
  pagination = {},
  presenceLocks = null,
  options = {},
) {
  const resolvedPaths = options.rootDir
    ? getAntigravityPaths(options.rootDir)
    : PATHS;
  const locks =
    presenceLocks || getPresenceLocks(resolvedPaths.cli.presenceDir);
  const projectsJson =
    options.projectsJson || loadProjectsJson(resolvedPaths.projectsJson);

  const page = Math.max(1, parseInt(pagination.page, 10) || 1);
  const pageSize = Math.min(
    100,
    Math.max(1, parseInt(pagination.pageSize, 10) || 20),
  );
  const offset = (page - 1) * pageSize;

  const rawSort = filters.sort || pagination.sort;
  const sort = Object.prototype.hasOwnProperty.call(ORDER_BY_CLAUSES, rawSort)
    ? rawSort
    : "last_modified_time";
  const order =
    (filters.order || pagination.order || "desc").toLowerCase() === "asc"
      ? "ASC"
      : "DESC";
  const orderByClause =
    ORDER_BY_CLAUSES[sort][order] || ORDER_BY_CLAUSES.last_modified_time.DESC;

  const whereClauses = [];
  const params = [];

  // 1. Source filter (cli vs ide)
  if (filters.source && filters.source !== "all") {
    if (filters.source === "cli" || filters.source === "antigravity-cli") {
      whereClauses.push("c.app_data_dir = 'antigravity-cli'");
    } else if (filters.source === "ide" || filters.source === "antigravity") {
      whereClauses.push("c.app_data_dir = 'antigravity'");
    }
  }

  // 2. Status filter
  if (filters.status && filters.status !== "all") {
    if (filters.status === "killed") {
      whereClauses.push("c.killed = 1");
    } else if (filters.status === "running") {
      whereClauses.push(
        "(c.status = 'CASCADE_RUN_STATUS_RUNNING' OR c.not_fully_idle = 1)",
      );
    } else if (filters.status === "active") {
      const lockList = Array.from(locks);
      whereClauses.push(
        "(c.conversation_id IN (SELECT value FROM json_each(?)) OR c.status = 'CASCADE_RUN_STATUS_RUNNING' OR c.not_fully_idle = 1)",
      );
      params.push(JSON.stringify(lockList));
    } else if (filters.status === "completed") {
      const lockList = Array.from(locks);
      whereClauses.push(
        "(c.conversation_id NOT IN (SELECT value FROM json_each(?)) AND c.status != 'CASCADE_RUN_STATUS_RUNNING' AND c.not_fully_idle = 0 AND c.killed = 0)",
      );
      params.push(JSON.stringify(lockList));
    } else if (filters.status === "idle") {
      whereClauses.push(
        "(c.status = 'CASCADE_RUN_STATUS_IDLE' OR (c.status = '' AND c.killed = 0))",
      );
    }
  }

  // 3. Nesting filter (root vs subagents)
  if (filters.nesting && filters.nesting !== "all") {
    if (filters.nesting === "root") {
      whereClauses.push("c.nesting_depth = 0");
    } else if (
      filters.nesting === "subagents" ||
      filters.nesting === "subagent"
    ) {
      whereClauses.push("c.nesting_depth > 0");
    }
  }

  // 4. Project filter (by name or workspace path substring)
  if (filters.project && filters.project !== "all") {
    whereClauses.push(
      "(c.workspace_uris LIKE '%' || ? || '%' OR c.project_id = ?)",
    );
    params.push(filters.project, filters.project);
  }

  // 4b. Text search filter (title and preview)
  if (
    filters.search &&
    typeof filters.search === "string" &&
    filters.search.trim()
  ) {
    whereClauses.push(
      "(c.title LIKE '%' || ? || '%' OR c.preview LIKE '%' || ? || '%')",
    );
    params.push(filters.search.trim(), filters.search.trim());
  }

  // 5. Date Range filters
  if (filters.dateRange === "today") {
    whereClauses.push(
      "c.last_modified_time >= datetime('now', 'start of day')",
    );
  } else if (filters.dateRange === "7d" || filters.dateRange === "last7days") {
    whereClauses.push("c.last_modified_time >= datetime('now', '-7 days')");
  } else if (
    filters.dateRange === "30d" ||
    filters.dateRange === "last30days"
  ) {
    whereClauses.push("c.last_modified_time >= datetime('now', '-30 days')");
  }

  if (filters.from) {
    whereClauses.push("c.last_modified_time >= ?");
    params.push(filters.from);
  }
  if (filters.to) {
    whereClauses.push("c.last_modified_time <= ?");
    params.push(filters.to);
  }

  // 6. Presence lock filter
  if (filters.locked !== undefined && filters.locked !== "all") {
    const isLocked =
      filters.locked === true ||
      filters.locked === "true" ||
      filters.locked === "1";
    const lockList = Array.from(locks);
    if (isLocked) {
      whereClauses.push(
        "c.conversation_id IN (SELECT value FROM json_each(?))",
      );
      params.push(JSON.stringify(lockList));
    } else {
      whereClauses.push(
        "c.conversation_id NOT IN (SELECT value FROM json_each(?))",
      );
      params.push(JSON.stringify(lockList));
    }
  }

  const whereSql =
    whereClauses.length > 0 ? `WHERE ${whereClauses.join(" AND ")}` : "";

  // Count total matches
  const countSql = `SELECT COUNT(*) as total FROM conversation_summaries c ${whereSql}`;
  const totalRow = db.prepare(countSql).get(...params);
  const total = totalRow ? totalRow.total : 0;

  // Query records with child_count left-joined
  const selectSql = `
    SELECT 
      c.conversation_id, c.title, c.preview, c.step_count, c.last_modified_time,
      c.workspace_uris, c.status, c.project_id, c.agent_name, c.parent_conversation_id,
      c.nesting_depth, c.killed, c.not_fully_idle, c.last_user_input_time, c.app_data_dir, c.group_id,
      COALESCE(cc.child_count, 0) as child_count
    FROM conversation_summaries c
    LEFT JOIN (
      SELECT parent_conversation_id, COUNT(*) as child_count 
      FROM conversation_summaries 
      WHERE parent_conversation_id != '' 
      GROUP BY parent_conversation_id
    ) cc ON c.conversation_id = cc.parent_conversation_id
    ${whereSql}
    ${orderByClause}
    LIMIT ? OFFSET ?
  `;

  const rows = db.prepare(selectSql).all(...params, pageSize, offset);

  const data = rows.map((r) => {
    const wsPath = resolveWorkspacePath(r.workspace_uris);
    const projectName = resolveProjectName(wsPath, r.project_id, projectsJson);
    return {
      conversation_id: r.conversation_id,
      title: r.title || r.preview || "Untitled Conversation",
      preview: r.preview || "",
      step_count: r.step_count,
      last_modified_time: r.last_modified_time,
      last_user_input_time: r.last_user_input_time,
      workspace_uris: JSON.parse(r.workspace_uris || "[]"),
      workspace_path: wsPath,
      project_name: projectName,
      project_id: r.project_id,
      app_data_dir: r.app_data_dir,
      source: r.app_data_dir === "antigravity-cli" ? "cli" : "ide",
      status: r.status,
      killed: Boolean(r.killed),
      not_fully_idle: Boolean(r.not_fully_idle),
      nesting_depth: r.nesting_depth,
      parent_conversation_id: r.parent_conversation_id,
      child_count: r.child_count,
      has_presence_lock: locks.has(r.conversation_id),
    };
  });

  const totalPages = Math.ceil(total / pageSize);

  return {
    data,
    pagination: {
      total,
      page,
      pageSize,
      totalPages,
      hasMore: page < totalPages,
    },
  };
}

export function getConversationStats(db, presenceLocks = null, options = {}) {
  let resolvedPresenceLocks = presenceLocks;
  let resolvedOptions = options;
  if (
    presenceLocks &&
    typeof presenceLocks === "object" &&
    !(presenceLocks instanceof Set) &&
    typeof presenceLocks.has !== "function" &&
    typeof presenceLocks.size !== "number"
  ) {
    resolvedOptions = presenceLocks;
    resolvedPresenceLocks = null;
  }

  const resolvedPaths = resolvedOptions.rootDir
    ? getAntigravityPaths(resolvedOptions.rootDir)
    : PATHS;
  const locks =
    resolvedPresenceLocks || getPresenceLocks(resolvedPaths.cli.presenceDir);
  const summary = db
    .prepare(
      `
    SELECT
      COUNT(*) as total_conversations,
      COALESCE(SUM(step_count), 0) as total_steps,
      SUM(CASE WHEN nesting_depth = 0 THEN 1 ELSE 0 END) as root_count,
      SUM(CASE WHEN nesting_depth > 0 THEN 1 ELSE 0 END) as subagent_count,
      SUM(CASE WHEN app_data_dir = 'antigravity-cli' THEN 1 ELSE 0 END) as cli_count,
      SUM(CASE WHEN app_data_dir = 'antigravity' THEN 1 ELSE 0 END) as ide_count,
      SUM(CASE WHEN killed = 1 THEN 1 ELSE 0 END) as killed_count,
      SUM(CASE WHEN status = 'CASCADE_RUN_STATUS_RUNNING' OR not_fully_idle = 1 THEN 1 ELSE 0 END) as running_count,
      SUM(CASE WHEN status = 'CASCADE_RUN_STATUS_IDLE' THEN 1 ELSE 0 END) as idle_count,
      SUM(CASE WHEN status = '' AND killed = 0 THEN 1 ELSE 0 END) as unspecified_count
    FROM conversation_summaries
  `,
    )
    .get();

  const projectsJson =
    resolvedOptions.projectsJson ||
    loadProjectsJson(resolvedPaths.projectsJson);
  const rows = db
    .prepare(
      "SELECT conversation_id, workspace_uris, project_id, nesting_depth, parent_conversation_id FROM conversation_summaries",
    )
    .all();

  const rootWorkspaces = buildRootWorkspaceMap(rows, resolveWorkspacePath);

  const projCounts = new Map();
  for (const r of rows) {
    const ws = resolveConversationWorkspace(
      r,
      rootWorkspaces,
      resolveWorkspacePath,
    );
    const name = resolveProjectName(ws, r.project_id, projectsJson);
    projCounts.set(name, (projCounts.get(name) || 0) + 1);
  }

  const topProjects = Array.from(projCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  return {
    total_conversations: summary.total_conversations,
    total_steps: summary.total_steps,
    active_presence_count: locks.size,
    root_conversations_count: summary.root_count,
    subagent_conversations_count: summary.subagent_count,
    source_distribution: {
      cli: summary.cli_count,
      ide: summary.ide_count,
    },
    status_distribution: {
      idle: summary.idle_count,
      running: summary.running_count,
      killed: summary.killed_count,
      unspecified: summary.unspecified_count,
    },
    top_projects: topProjects,
  };
}

export function getConversationTree(db, conversationId, options = {}) {
  const resolvedPaths = options.rootDir
    ? getAntigravityPaths(options.rootDir)
    : PATHS;
  const root = db
    .prepare(
      `
    SELECT conversation_id, title, preview, step_count, last_modified_time,
           nesting_depth, parent_conversation_id, workspace_uris, project_id
    FROM conversation_summaries
    WHERE conversation_id = ?
  `,
    )
    .get(conversationId);

  if (!root) return null;

  const childrenRows = db
    .prepare(
      `
    SELECT conversation_id, title, preview, step_count, last_modified_time,
           nesting_depth, parent_conversation_id, workspace_uris, project_id
    FROM conversation_summaries
    WHERE parent_conversation_id = ?
    ORDER BY last_modified_time ASC
  `,
    )
    .all(conversationId);

  const projectsJson =
    options.projectsJson || loadProjectsJson(resolvedPaths.projectsJson);
  const formatNode = (row) => ({
    conversation_id: row.conversation_id,
    title: row.title || row.preview || "Untitled",
    preview: row.preview || "",
    step_count: row.step_count,
    last_modified_time: row.last_modified_time,
    nesting_depth: row.nesting_depth,
    parent_conversation_id: row.parent_conversation_id,
    project_name: resolveProjectName(
      resolveWorkspacePath(row.workspace_uris),
      row.project_id,
      projectsJson,
    ),
    children: [],
  });

  const rootNode = formatNode(root);
  rootNode.children = childrenRows.map((child) => {
    const childNode = formatNode(child);
    const deeper = getConversationTree(db, child.conversation_id, options);
    if (deeper && deeper.children) {
      childNode.children = deeper.children;
    }
    return childNode;
  });

  return rootNode;
}
