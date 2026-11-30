import {
  resolveWorkspacePath,
  resolveProjectName,
  loadProjectsJson,
} from "./projectService.js";
import { getAntigravityPaths } from "../config/paths.js";

/**
 * Sanitizes user search query into safe SQLite FTS5 syntax with prefix wildcard matching.
 * @param {string} rawQuery
 * @returns {string}
 */
export function sanitizeFtsQuery(rawQuery) {
  if (!rawQuery || typeof rawQuery !== "string") {
    return "";
  }

  // Strip apostrophes so contractions stay contiguous, then replace other punctuation with space
  const cleaned = rawQuery
    .replace(/['’]/g, "")
    .replace(/["*^:(){}[\]~+\-<>=\\;,?]/g, " ")
    .trim();
  if (!cleaned) {
    return "";
  }

  const tokens = cleaned.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return "";
  }

  return tokens
    .map((token, index) => {
      // Append prefix wildcard to the final token for type-ahead / partial matching
      if (index === tokens.length - 1) {
        return `"${token}"*`;
      }
      return `"${token}"`;
    })
    .join(" ");
}

/**
 * Checks if the conversations_fts virtual table exists in the database.
 * @param {object} db
 * @returns {boolean}
 */
export function checkFtsTableExists(db) {
  try {
    const row = db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'conversations_fts'",
      )
      .get();
    return Boolean(row);
  } catch {
    return false;
  }
}

/**
 * Fallback search using LIKE query on conversation_summaries when FTS5 is unavailable or fails.
 * @param {object} db
 * @param {string} rawQuery
 * @param {object} options
 * @param {number} startTime
 * @returns {object}
 */
export function searchFallbackLike(
  db,
  rawQuery,
  options = {},
  startTime = performance.now(),
) {
  const {
    page: rawPage = 1,
    pageSize: rawPageSize = 20,
    project,
    source,
    nesting,
    rootDir,
  } = options;

  const page = Math.max(1, parseInt(rawPage, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(rawPageSize, 10) || 20));
  const offset = (page - 1) * pageSize;

  const trimmedQuery = typeof rawQuery === "string" ? rawQuery.trim() : "";
  if (!trimmedQuery) {
    return {
      data: [],
      pagination: { total: 0, page, pageSize, totalPages: 0, hasMore: false },
      query: rawQuery,
      executionTimeMs: Number((performance.now() - startTime).toFixed(1)),
    };
  }

  const likeTerm = `%${trimmedQuery}%`;
  const whereClauses = ["(cs.title LIKE ? OR cs.preview LIKE ?)"];
  const params = [likeTerm, likeTerm];

  if (project && project !== "all") {
    whereClauses.push("(cs.project_id = ? OR cs.workspace_uris LIKE ?)");
    params.push(project, `%${project}%`);
  }

  if (source && source !== "all") {
    if (source === "cli" || source === "antigravity-cli") {
      whereClauses.push("cs.app_data_dir = 'antigravity-cli'");
    } else if (source === "ide" || source === "antigravity") {
      whereClauses.push("cs.app_data_dir = 'antigravity'");
    }
  }

  if (nesting && nesting !== "all") {
    if (nesting === "root") {
      whereClauses.push("cs.nesting_depth = 0");
    } else if (nesting === "subagents" || nesting === "subagent") {
      whereClauses.push("cs.nesting_depth > 0");
    }
  }

  const whereSql = `WHERE ${whereClauses.join(" AND ")}`;

  const countRow = db
    .prepare(
      `SELECT COUNT(*) AS total FROM conversation_summaries cs ${whereSql}`,
    )
    .get(...params);
  const total = countRow ? countRow.total : 0;

  const selectSql = `
    SELECT 
      cs.conversation_id,
      cs.title,
      cs.preview,
      cs.step_count,
      cs.last_modified_time,
      cs.project_id,
      cs.workspace_uris,
      cs.app_data_dir,
      cs.nesting_depth,
      cs.parent_conversation_id,
      0 AS rank,
      cs.preview AS snippet
    FROM conversation_summaries cs
    ${whereSql}
    ORDER BY cs.last_modified_time DESC
    LIMIT ? OFFSET ?
  `;

  const rows = db.prepare(selectSql).all(...params, pageSize, offset);
  const projectsJson = loadProjectsJson(
    rootDir ? getAntigravityPaths(rootDir).projectsJson : undefined,
  );

  const data = rows.map((r) => {
    const wsPath = resolveWorkspacePath(r.workspace_uris);
    const projectName = resolveProjectName(wsPath, r.project_id, projectsJson);
    return {
      conversation_id: r.conversation_id,
      title: r.title || r.preview || "Untitled Conversation",
      preview: r.preview || "",
      step_count: r.step_count,
      last_modified_time: r.last_modified_time,
      project_name: projectName,
      project_id: r.project_id,
      source: r.app_data_dir === "antigravity-cli" ? "cli" : "ide",
      nesting_depth: r.nesting_depth ?? 0,
      parent_conversation_id: r.parent_conversation_id || null,
      parent_id: r.parent_conversation_id || null,
      rank: 0,
      snippet: r.snippet || r.preview || "",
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
    query: rawQuery,
    executionTimeMs: Number((performance.now() - startTime).toFixed(1)),
  };
}

/**
 * Searches conversations using SQLite FTS5 BM25 ranking and dynamic snippet extraction.
 * Falls back gracefully to searchFallbackLike if FTS5 is not available or query errors.
 * @param {object} db
 * @param {string} rawQuery
 * @param {object} options
 * @returns {object}
 */
export function searchConversations(db, rawQuery, options = {}) {
  const startTime = performance.now();
  const {
    page: rawPage = 1,
    pageSize: rawPageSize = 20,
    project,
    source,
    nesting,
    snippetLength = 20,
    rootDir,
  } = options;

  const page = Math.max(1, parseInt(rawPage, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(rawPageSize, 10) || 20));
  const offset = (page - 1) * pageSize;

  const sanitized = sanitizeFtsQuery(rawQuery);
  if (!sanitized) {
    return {
      data: [],
      pagination: {
        total: 0,
        page,
        pageSize,
        totalPages: 0,
        hasMore: false,
      },
      query: rawQuery,
      executionTimeMs: 0,
    };
  }

  if (!checkFtsTableExists(db)) {
    return searchFallbackLike(db, rawQuery, options, startTime);
  }

  try {
    const whereClauses = [];
    const filterParams = [];

    if (project && project !== "all") {
      whereClauses.push("(cs.project_id = ? OR cs.workspace_uris LIKE ?)");
      filterParams.push(project, `%${project}%`);
    }

    if (source && source !== "all") {
      if (source === "cli" || source === "antigravity-cli") {
        whereClauses.push("cs.app_data_dir = 'antigravity-cli'");
      } else if (source === "ide" || source === "antigravity") {
        whereClauses.push("cs.app_data_dir = 'antigravity'");
      }
    }

    if (nesting && nesting !== "all") {
      if (nesting === "root") {
        whereClauses.push("cs.nesting_depth = 0");
      } else if (nesting === "subagents" || nesting === "subagent") {
        whereClauses.push("cs.nesting_depth > 0");
      }
    }

    const whereSql =
      whereClauses.length > 0 ? `AND ${whereClauses.join(" AND ")}` : "";

    const countSql = `
      SELECT COUNT(DISTINCT f.conversation_id) AS total
      FROM conversations_fts f
      JOIN conversation_summaries cs ON cs.conversation_id = f.conversation_id
      WHERE conversations_fts MATCH ?
      ${whereSql}
    `;

    const countRow = db.prepare(countSql).get(sanitized, ...filterParams);
    const total = countRow ? countRow.total : 0;

    const querySql = `
      WITH matches AS (
        SELECT 
          f.conversation_id,
          f.chunk_index,
          bm25(conversations_fts) AS rank,
          snippet(conversations_fts, -1, '<mark>', '</mark>', '...', ?) AS snippet
        FROM conversations_fts f
        WHERE conversations_fts MATCH ?
      ),
      ranked AS (
        SELECT 
          conversation_id,
          chunk_index,
          rank,
          snippet,
          ROW_NUMBER() OVER (PARTITION BY conversation_id ORDER BY rank ASC) AS rn
        FROM matches
      )
      SELECT 
        cs.conversation_id,
        cs.title,
        cs.preview,
        cs.step_count,
        cs.last_modified_time,
        cs.project_id,
        cs.workspace_uris,
        cs.app_data_dir,
        cs.nesting_depth,
        cs.parent_conversation_id,
        r.rank,
        r.snippet
      FROM ranked r
      JOIN conversation_summaries cs ON cs.conversation_id = r.conversation_id
      WHERE r.rn = 1
      ${whereSql}
      ORDER BY r.rank ASC
      LIMIT ? OFFSET ?
    `;

    const rows = db
      .prepare(querySql)
      .all(snippetLength, sanitized, ...filterParams, pageSize, offset);

    const projectsJson = loadProjectsJson(
      rootDir ? getAntigravityPaths(rootDir).projectsJson : undefined,
    );

    const data = rows.map((r) => {
      const wsPath = resolveWorkspacePath(r.workspace_uris);
      const projectName = resolveProjectName(
        wsPath,
        r.project_id,
        projectsJson,
      );
      return {
        conversation_id: r.conversation_id,
        title: r.title || r.preview || "Untitled Conversation",
        preview: r.preview || "",
        step_count: r.step_count,
        last_modified_time: r.last_modified_time,
        project_name: projectName,
        project_id: r.project_id,
        source: r.app_data_dir === "antigravity-cli" ? "cli" : "ide",
        nesting_depth: r.nesting_depth ?? 0,
        parent_conversation_id: r.parent_conversation_id || null,
        parent_id: r.parent_conversation_id || null,
        rank: r.rank,
        snippet: r.snippet,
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
      query: rawQuery,
      executionTimeMs: Number((performance.now() - startTime).toFixed(1)),
    };
  } catch {
    // If FTS fails (e.g. malformed MATCH or corrupted table), fall back to LIKE search
    return searchFallbackLike(db, rawQuery, options, startTime);
  }
}
