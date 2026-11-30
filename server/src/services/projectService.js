import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PATHS, getAntigravityPaths } from "../config/paths.js";

/**
 * Loads projects.json mapping from disk.
 * @param {string} [filePath]
 * @returns {Record<string, string>}
 */
export function loadProjectsMap(filePath = PATHS.projectsJson) {
  try {
    if (!fs.existsSync(filePath)) {
      return {};
    }
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    return parsed.projects || {};
  } catch (err) {
    console.warn(
      `[projectService] Failed to read projects.json at "${filePath}":`,
      err.message,
    );
    return {};
  }
}

/**
 * Returns raw projects.json object format ({ projects: { ... } }).
 */
export function loadProjectsJson(projectsJsonPath = PATHS.projectsJson) {
  return { projects: loadProjectsMap(projectsJsonPath) };
}

/**
 * Normalizes a file:/// URI or directory string into a clean absolute path.
 * @param {string} uri
 * @returns {string}
 */
export function normalizeWorkspaceUri(uri) {
  if (!uri || typeof uri !== "string") return "";
  const trimmed = uri.trim();
  let diskPath;

  if (trimmed.startsWith("file://")) {
    try {
      diskPath = fileURLToPath(trimmed);
    } catch {
      // Fallback manual strip and decode
      diskPath = decodeURIComponent(trimmed.replace(/^file:\/\//, ""));
    }
  } else {
    diskPath = trimmed;
  }

  // Normalize path separators and remove trailing slash (except root)
  const normalized = path.normalize(diskPath);
  if (
    normalized.length > 1 &&
    (normalized.endsWith("/") || normalized.endsWith("\\"))
  ) {
    return normalized.slice(0, -1);
  }
  return normalized;
}

/**
 * Extracts first normalized absolute path from a workspace_uris JSON string or array.
 * @param {string|Array} workspaceUrisRaw
 * @returns {string|null}
 */
export function resolveWorkspacePath(workspaceUrisRaw) {
  if (!workspaceUrisRaw) return null;
  const paths = parseWorkspaceUris(workspaceUrisRaw);
  return paths.length > 0 ? paths[0] : null;
}

/**
 * Parses raw workspace_uris into array of normalized paths.
 * @param {any} input
 * @returns {string[]}
 */
export function parseWorkspaceUris(input) {
  if (!input) return [];

  let rawList = [];
  if (Array.isArray(input)) {
    rawList = input;
  } else if (typeof input === "string") {
    const trimmed = input.trim();
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      try {
        rawList = JSON.parse(trimmed);
      } catch {
        rawList = [trimmed];
      }
    } else if (trimmed.length > 0) {
      rawList = [trimmed];
    }
  }

  return rawList.map(normalizeWorkspaceUri).filter(Boolean);
}

/**
 * Derives a clean URL-friendly slug from a name or folder.
 * @param {string} name
 * @returns {string}
 */
function slugify(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Resolves project display name from workspace path and project ID.
 */
export function resolveProjectName(
  workspacePath,
  projectId,
  projectsJson = {},
) {
  const map =
    projectsJson.projects ||
    (typeof projectsJson === "object" && !projectsJson.projects
      ? projectsJson
      : {});
  if (workspacePath) {
    if (map[workspacePath]) return map[workspacePath];
    for (const [configuredPath, slug] of Object.entries(map)) {
      const relative = path.relative(configuredPath, workspacePath);
      if (!relative.startsWith("..") && !path.isAbsolute(relative)) {
        return slug;
      }
    }
    const base = path.basename(workspacePath);
    if (
      base &&
      !base.startsWith("subagent-") &&
      !base.includes(".system_generated")
    ) {
      return base;
    }
  }
  if (projectId && projectId !== "default-cli-project") {
    return projectId;
  }
  return "default";
}

/**
 * Resolves workspace URIs to project slug and metadata.
 * @param {any} workspaceUrisInput
 * @param {object} [options]
 * @returns {object}
 */
export function resolveProject(workspaceUrisInput, options = {}) {
  const { projectIdFallback = "unknown-project", customProjectsMap } = options;
  const projectsMap = customProjectsMap || loadProjectsMap();
  const allPaths = parseWorkspaceUris(workspaceUrisInput);

  if (allPaths.length === 0) {
    return {
      slug: slugify(projectIdFallback) || "unknown-project",
      name: projectIdFallback,
      primaryPath: null,
      allPaths: [],
      isConfigured: false,
    };
  }

  const primaryPath = allPaths[0];

  // 1. Direct match in projects.json
  if (projectsMap[primaryPath]) {
    const slug = projectsMap[primaryPath];
    return {
      slug,
      name: slug,
      primaryPath,
      allPaths,
      isConfigured: true,
    };
  }

  // 2. Parent directory match in projects.json
  for (const [configuredPath, slug] of Object.entries(projectsMap)) {
    const relative = path.relative(configuredPath, primaryPath);
    if (!relative.startsWith("..") && !path.isAbsolute(relative)) {
      return {
        slug,
        name: slug,
        primaryPath,
        allPaths,
        isConfigured: true,
      };
    }
  }

  // 3. Fallback to folder name
  const folderName =
    path.basename(primaryPath) || projectIdFallback || "unknown-project";
  const cleanSlug = slugify(folderName) || "unknown-project";

  return {
    slug: cleanSlug,
    name: folderName,
    primaryPath,
    allPaths,
    isConfigured: false,
  };
}

/**
 * Aggregates conversation counts and activity per project.
 * @param {object} db - SQLite database wrapper or Database instance
 * @param {object} [projectsJson]
 * @returns {Array<object>}
 */
export function getProjectsList(db, projectsJson = null, options = {}) {
  const resolvedPaths = options.rootDir
    ? getAntigravityPaths(options.rootDir)
    : PATHS;
  const json = projectsJson || loadProjectsJson(resolvedPaths.projectsJson);
  const rows = db
    .prepare(
      `
    SELECT conversation_id, parent_conversation_id, workspace_uris, project_id, nesting_depth, last_modified_time
    FROM conversation_summaries
  `,
    )
    .all();

  // Step 1: index root workspaces to resolve subagent worktree paths to main project
  const rootWorkspaces = new Map();
  for (const r of rows) {
    if (r.nesting_depth === 0) {
      const ws = resolveWorkspacePath(r.workspace_uris);
      if (ws) rootWorkspaces.set(r.conversation_id, ws);
    }
  }

  // Step 2: aggregate projects
  const projectMap = new Map();
  for (const r of rows) {
    let ws = resolveWorkspacePath(r.workspace_uris);
    if (
      (!ws || ws.includes("/worktrees/") || ws.includes("/brain/")) &&
      r.parent_conversation_id
    ) {
      const parentWs = rootWorkspaces.get(r.parent_conversation_id);
      if (parentWs) ws = parentWs;
    }

    const name = resolveProjectName(ws, r.project_id, json);

    if (!projectMap.has(name)) {
      projectMap.set(name, {
        name,
        conversation_count: 0,
        root_count: 0,
        subagent_count: 0,
        workspace_path: ws || null,
        last_activity: r.last_modified_time,
      });
    }

    const item = projectMap.get(name);
    item.conversation_count += 1;
    if (r.nesting_depth === 0) item.root_count += 1;
    else item.subagent_count += 1;

    if (r.last_modified_time > item.last_activity) {
      item.last_activity = r.last_modified_time;
    }
  }

  return Array.from(projectMap.values()).sort(
    (a, b) => b.conversation_count - a.conversation_count,
  );
}

/**
 * Lists all configured projects from projects.json.
 * @param {string} [filePath]
 * @returns {Array<{ path: string, slug: string, name: string }>}
 */
export function listConfiguredProjects(filePath = PATHS.projectsJson) {
  const map = loadProjectsMap(filePath);
  return Object.entries(map).map(([projPath, slug]) => ({
    path: projPath,
    slug,
    name: slug,
  }));
}
