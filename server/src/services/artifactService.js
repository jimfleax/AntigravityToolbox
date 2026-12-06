import fs from "node:fs";
import path from "node:path";
import { getAntigravityPaths } from "../config/paths.js";
import {
  resolveWorkspacePath,
  resolveProjectName,
  loadProjectsJson,
} from "./projectService.js";
import {
  buildRootWorkspaceMap,
  resolveConversationWorkspace,
} from "./shared/workspaceResolution.js";
import { getDb, getSummariesDb } from "../db/connection.js";
import { createHttpError } from "../utils/httpError.js";
import {
  assertCanonicalContainment,
  assertValidConversationId,
  resolveExistingEntryInDir,
} from "../utils/pathSecurity.js";

function getExistingCanonicalBrainRoots(rootDir) {
  const paths = getAntigravityPaths(rootDir);
  return [paths.cli.brainDir, paths.ide.brainDir]
    .filter((dir) => fs.existsSync(dir))
    .map((dir) => fs.realpathSync(dir));
}

function readSafeCompanionMetadata(
  metaPath,
  allowedRoots,
  { throwOnEscape = false } = {},
) {
  try {
    const safeMetaPath = assertCanonicalContainment(metaPath, allowedRoots, {
      lexicalErrorCode: "FORBIDDEN_PATH",
      notFoundCode: "METADATA_NOT_FOUND",
    });
    const canonicalRoots = (allowedRoots || [])
      .filter(Boolean)
      .map((r) => path.resolve(r))
      .filter((r) => fs.existsSync(r))
      .map((r) => fs.realpathSync(r));
    for (const root of canonicalRoots) {
      const prefix = root.endsWith(path.sep) ? root : root + path.sep;
      if (safeMetaPath === root || safeMetaPath.startsWith(prefix)) {
        return JSON.parse(fs.readFileSync(safeMetaPath, "utf8"));
      }
    }
    throw createHttpError(
      403,
      "FORBIDDEN_PATH",
      "Access denied: metadata path escapes allowed directories",
    );
  } catch (err) {
    if (
      throwOnEscape &&
      err &&
      (err.code === "PATH_TRAVERSAL" || err.code === "FORBIDDEN_PATH")
    ) {
      throw err;
    }
    return null;
  }
}

const MIME_TYPES = {
  md: "text/markdown; charset=utf-8",
  markdown: "text/markdown; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  json: "application/json; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  ts: "text/typescript; charset=utf-8",
  html: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  py: "text/x-python; charset=utf-8",
  sh: "text/x-shellscript; charset=utf-8",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  svg: "image/svg+xml",
  webp: "image/webp",
};

let scanCache = null;
let lastScanTime = 0;
let inFlightArtifactScan = null;
const CACHE_TTL_MS = 5000;

export function clearArtifactCache() {
  scanCache = null;
  lastScanTime = 0;
  inFlightArtifactScan = null;
}

/**
 * Safely resolves an open SQLite connection if the database file exists.
 */
export function getSafeDb(db, rootDir) {
  if (db) return db;
  try {
    if (rootDir) {
      const paths = getAntigravityPaths(rootDir);
      if (fs.existsSync(paths.cli.summariesDb)) {
        return getSummariesDb({ rootDir });
      }
      return null;
    }
    return getDb();
  } catch {
    return null;
  }
}

/**
 * Finds the brain directory path across CLI and IDE storage.
 * @param {string} conversationId
 * @param {string} [rootDir]
 * @returns {string|null}
 */
export function findBrainDir(conversationId, rootDir) {
  const safeId = assertValidConversationId(conversationId);
  const paths = getAntigravityPaths(rootDir);
  const brainRoots = [paths.cli.brainDir, paths.ide.brainDir];

  for (const brainRoot of brainRoots) {
    const resolvedDir = resolveExistingEntryInDir(brainRoot, safeId);
    if (!resolvedDir) {
      continue;
    }
    let canonicalRoot;
    try {
      canonicalRoot = fs.realpathSync(brainRoot);
    } catch {
      continue;
    }
    const rootPrefix = canonicalRoot.endsWith(path.sep)
      ? canonicalRoot
      : canonicalRoot + path.sep;
    if (resolvedDir !== canonicalRoot && !resolvedDir.startsWith(rootPrefix)) {
      throw createHttpError(
        403,
        "FORBIDDEN_PATH",
        "Access denied: brain directory resolves outside allowed directories",
      );
    }
    return resolvedDir;
  }

  return null;
}

/**
 * Determines file category based on extension, filename, and location.
 */
export function categorizeFile(fileName, isScratch = false) {
  if (isScratch) {
    return "scratch";
  }
  const lower = fileName.toLowerCase();
  const ext = path.extname(lower).replace(".", "");

  if (["png", "jpg", "jpeg", "gif", "svg", "webp"].includes(ext)) {
    return "image";
  }
  if (lower.includes("plan") || lower.includes("walkthrough")) {
    return "plan";
  }
  if (
    [
      "js",
      "ts",
      "jsx",
      "tsx",
      "py",
      "sh",
      "json",
      "css",
      "html",
      "sql",
      "yaml",
      "yml",
    ].includes(ext)
  ) {
    return "code";
  }
  return "document";
}

/**
 * Validates and safely resolves a file path strictly within a conversation brain directory.
 * Throws 404 if not found; throws 403 if path escapes the brain directory.
 */
export function resolveSafeArtifactPath(conversationId, relativePath, rootDir) {
  const brainDir = findBrainDir(conversationId, rootDir);
  if (!brainDir) {
    const error = new Error(
      `Brain directory not found for conversation ${conversationId}`,
    );
    error.code = "CONVERSATION_NOT_FOUND";
    error.status = 404;
    throw error;
  }

  const normalizedBrain = path.resolve(brainDir);
  const allowedBrainRoots = getExistingCanonicalBrainRoots(rootDir);
  let canonicalBrain = null;
  for (const root of allowedBrainRoots) {
    const prefix = root.endsWith(path.sep) ? root : root + path.sep;
    if (normalizedBrain === root || normalizedBrain.startsWith(prefix)) {
      canonicalBrain = fs.realpathSync(normalizedBrain);
      break;
    }
  }
  if (!canonicalBrain) {
    throw createHttpError(
      403,
      "FORBIDDEN_PATH",
      "Access denied: brain directory resolves outside allowed directories",
    );
  }

  const brainPrefix = canonicalBrain.endsWith(path.sep)
    ? canonicalBrain
    : canonicalBrain + path.sep;
  const targetPath = path.resolve(canonicalBrain, relativePath || "");
  if (targetPath !== canonicalBrain && !targetPath.startsWith(brainPrefix)) {
    throw createHttpError(
      403,
      "FORBIDDEN_PATH",
      "Access denied: target path escapes brain directory",
    );
  }

  const realTarget = assertCanonicalContainment(targetPath, [canonicalBrain], {
    lexicalErrorCode: "FORBIDDEN_PATH",
    lexicalErrorMessage: "Access denied: target path escapes brain directory",
    notFoundCode: "ARTIFACT_NOT_FOUND",
    notFoundMessage: `Artifact file not found: ${relativePath}`,
  });

  if (realTarget !== canonicalBrain && !realTarget.startsWith(brainPrefix)) {
    throw createHttpError(
      403,
      "FORBIDDEN_PATH",
      "Access denied: target path escapes brain directory",
    );
  }

  // Reconstruct target from canonicalBrain via directory-entry matching so no user-derived string flows to fs sinks.
  const verifiedRelative = path.relative(canonicalBrain, realTarget);
  const segments = verifiedRelative
    ? verifiedRelative.split(path.sep).filter(Boolean)
    : [];

  let safeTarget = canonicalBrain;
  for (const seg of segments) {
    const resolvedEntry = resolveExistingEntryInDir(safeTarget, seg);
    if (!resolvedEntry) {
      throw createHttpError(
        404,
        "ARTIFACT_NOT_FOUND",
        `Artifact file not found: ${relativePath}`,
      );
    }
    safeTarget = resolvedEntry;
  }

  if (!fs.statSync(safeTarget).isFile()) {
    const error = new Error(`Artifact file not found: ${relativePath}`);
    error.code = "ARTIFACT_NOT_FOUND";
    error.status = 404;
    throw error;
  }

  return {
    brainDir: canonicalBrain,
    targetPath: safeTarget,
    relativePath: path.relative(canonicalBrain, safeTarget).split(path.sep).join("/"),
  };
}

/**
 * Resolves metadata for a specific conversation from SQLite or transcript fallback.
 */
export function getConversationMeta(db, conversationId, paths) {
  if (!conversationId) return null;

  if (db) {
    try {
      const row = db
        .prepare(
          `
        SELECT conversation_id, title, preview, workspace_uris, project_id, app_data_dir, nesting_depth, parent_conversation_id, agent_name
        FROM conversation_summaries
        WHERE conversation_id = ?
      `,
        )
        .get(conversationId);

      if (row) {
        const projectsJson = loadProjectsJson(paths?.projectsJson);
        let wsPath = resolveWorkspacePath(row.workspace_uris);
        const normalizedWs = wsPath ? wsPath.replaceAll("\\", "/") : "";

        if (
          (!wsPath ||
            normalizedWs.includes("/worktrees/") ||
            normalizedWs.includes("/brain/")) &&
          row.parent_conversation_id
        ) {
          const parentRow = db
            .prepare(
              `
            SELECT workspace_uris, title FROM conversation_summaries WHERE conversation_id = ?
          `,
            )
            .get(row.parent_conversation_id);
          if (parentRow) {
            const parentWs = resolveWorkspacePath(parentRow.workspace_uris);
            if (parentWs) wsPath = parentWs;
          }
        }

        const projName = resolveProjectName(
          wsPath,
          row.project_id,
          projectsJson,
        );
        let title = row.title || row.preview;
        if (!title && row.parent_conversation_id) {
          const parentRow = db
            .prepare(
              `
            SELECT title FROM conversation_summaries WHERE conversation_id = ?
          `,
            )
            .get(row.parent_conversation_id);
          if (parentRow && parentRow.title) {
            title = row.agent_name
              ? `${parentRow.title} (${row.agent_name})`
              : parentRow.title;
          }
        }

        return {
          conversation_id: row.conversation_id,
          conversation_title: title || "Untitled Conversation",
          project_name: projName,
          project_id: row.project_id,
          workspace_path: wsPath || "",
          app_data_dir: row.app_data_dir || "antigravity-cli",
        };
      }
    } catch {
      // ignore
    }
  }

  // Fallback: Check transcript in brain directory if conversation is not indexed in SQLite
  try {
    const brainDir = findBrainDir(conversationId, paths?.geminiRoot);
    if (brainDir) {
      const rawTranscriptFile = path.join(
        brainDir,
        ".system_generated",
        "logs",
        "transcript.jsonl",
      );
      let transcriptFile = null;
      try {
        transcriptFile = assertCanonicalContainment(
          rawTranscriptFile,
          [brainDir],
          {
            notFoundCode: "TRANSCRIPT_NOT_FOUND",
          },
        );
      } catch (err) {
        if (
          err &&
          (err.code === "PATH_TRAVERSAL" || err.code === "FORBIDDEN_PATH")
        ) {
          throw err;
        }
      }
      if (transcriptFile) {
        const resolvedBrain = path.resolve(brainDir);
        const brainPrefix = resolvedBrain.endsWith(path.sep)
          ? resolvedBrain
          : resolvedBrain + path.sep;
        const resolvedTranscript = path.resolve(transcriptFile);
        if (
          resolvedTranscript !== resolvedBrain &&
          !resolvedTranscript.startsWith(brainPrefix)
        ) {
          throw createHttpError(
            403,
            "FORBIDDEN_PATH",
            "Access denied: transcript path escapes brain directory",
          );
        }
        const content = fs.readFileSync(resolvedTranscript, "utf8");
        let title = "";
        const lines = content.split("\n");
        for (const line of lines.slice(0, 15)) {
          if (!line.trim()) continue;
          try {
            const parsed = JSON.parse(line);
            if (parsed.type === "USER_INPUT" && parsed.content) {
              const match = parsed.content.match(
                /<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/,
              );
              const raw = match ? match[1].trim() : parsed.content.trim();
              title = raw.split("\n")[0].slice(0, 80);
              break;
            }
          } catch {}
        }

        const wsMatch =
          content.match(/Active Workspaces:[\s\S]*?- ([^\n\r]+)/) ||
          content.match(/Command Working Directory:\s*([^\n\r]+)/);
        const wsPath = wsMatch ? wsMatch[1].trim() : "";
        const projectsJson = loadProjectsJson(paths?.projectsJson);
        const projName = wsPath
          ? resolveProjectName(wsPath, "", projectsJson)
          : "Unknown";

        return {
          conversation_id: conversationId,
          conversation_title: title || "Untitled Conversation",
          project_name: projName,
          project_id: "",
          workspace_path: wsPath,
          app_data_dir: brainDir.includes("antigravity-cli")
            ? "antigravity-cli"
            : "antigravity",
        };
      }
    }
  } catch (err) {
    if (
      err &&
      (err.code === "PATH_TRAVERSAL" || err.code === "FORBIDDEN_PATH")
    ) {
      throw err;
    }
  }

  return null;
}

/**
 * Scans conversation brain workspace for artifacts, plans, walkthroughs, images, and scratch files.
 * @param {string} conversationId
 * @param {object} options
 * @returns {object}
 */
export function getConversationArtifacts(conversationId, options = {}) {
  const { category = "all", rootDir, db } = options;
  const brainDir = findBrainDir(conversationId, rootDir);

  if (!brainDir) {
    const error = new Error(
      `Brain directory not found for conversation ${conversationId}`,
    );
    error.code = "CONVERSATION_NOT_FOUND";
    error.status = 404;
    throw error;
  }

  const paths = getAntigravityPaths(rootDir);
  const activeDb = getSafeDb(db, rootDir);
  const convMeta = getConversationMeta(activeDb, conversationId, paths) || {
    conversation_id: conversationId,
    conversation_title: "Untitled Conversation",
    project_name: "Unknown",
    project_id: "",
    workspace_path: "",
    app_data_dir: brainDir.includes("antigravity-cli")
      ? "antigravity-cli"
      : "antigravity",
  };

  const allowedBrainRoots = getExistingCanonicalBrainRoots(rootDir);
  const resolvedBrain = path.resolve(brainDir);
  let safeBrain = null;
  for (const root of allowedBrainRoots) {
    const prefix = root.endsWith(path.sep) ? root : root + path.sep;
    if (resolvedBrain === root || resolvedBrain.startsWith(prefix)) {
      safeBrain = resolvedBrain;
      break;
    }
  }
  if (!safeBrain) {
    throw createHttpError(
      403,
      "FORBIDDEN_PATH",
      "Access denied: brain directory resolves outside allowed directories",
    );
  }
  const brainPrefix = safeBrain.endsWith(path.sep)
    ? safeBrain
    : safeBrain + path.sep;

  const entries = fs.readdirSync(safeBrain, { withFileTypes: true });
  const artifacts = [];

  for (const ent of entries) {
    if (ent.name.startsWith(".")) {
      continue;
    }

    if (ent.isDirectory() && ent.name === "scratch") {
      const rawScratchDir = path.join(safeBrain, "scratch");
      let safeScratchDir;
      try {
        safeScratchDir = assertCanonicalContainment(rawScratchDir, [safeBrain]);
      } catch {
        continue;
      }
      if (
        safeScratchDir !== safeBrain &&
        !safeScratchDir.startsWith(brainPrefix)
      ) {
        continue;
      }
      if (fs.existsSync(safeScratchDir)) {
        const scratchFiles = fs.readdirSync(safeScratchDir, {
          withFileTypes: true,
        });
        for (const sf of scratchFiles) {
          if (sf.isFile() && !sf.name.startsWith(".")) {
            const rawScratchPath = path.join(safeScratchDir, sf.name);
            let filePath;
            try {
              filePath = assertCanonicalContainment(rawScratchPath, [
                safeBrain,
              ]);
            } catch {
              continue;
            }
            if (filePath !== safeBrain && !filePath.startsWith(brainPrefix)) {
              continue;
            }
            const stat = fs.statSync(filePath);
            artifacts.push({
              name: sf.name,
              path: filePath,
              relative_path: path.join("scratch", sf.name),
              category: "scratch",
              size: stat.size,
              modified_at: stat.mtime.toISOString(),
              extension: path.extname(sf.name).replace(".", "").toLowerCase(),
              metadata: null,
              ...convMeta,
            });
          }
        }
      }
      continue;
    }

    if (ent.isFile()) {
      if (ent.name.endsWith(".metadata.json")) {
        continue;
      }

      const rawFilePath = path.join(safeBrain, ent.name);
      let filePath;
      try {
        filePath = assertCanonicalContainment(rawFilePath, [safeBrain]);
      } catch {
        continue;
      }
      if (filePath !== safeBrain && !filePath.startsWith(brainPrefix)) {
        continue;
      }
      const stat = fs.statSync(filePath);
      const metaPath = path.join(safeBrain, `${ent.name}.metadata.json`);
      const metadata = readSafeCompanionMetadata(metaPath, [safeBrain], {
        throwOnEscape: false,
      });

      const ext = path.extname(ent.name).replace(".", "").toLowerCase();
      const fileCategory = categorizeFile(ent.name, false);

      artifacts.push({
        name: ent.name,
        path: filePath,
        relative_path: ent.name,
        category: fileCategory,
        size: stat.size,
        modified_at: stat.mtime.toISOString(),
        extension: ext,
        metadata,
        ...convMeta,
      });
    }
  }

  const filtered =
    category === "all"
      ? artifacts
      : artifacts.filter((a) => a.category === category);

  return {
    conversation_id: conversationId,
    total: filtered.length,
    artifacts: filtered,
  };
}

/**
 * Reads text content, metadata, and details of a single artifact securely.
 */
export function getArtifactContent(conversationId, relativePath, options = {}) {
  const { rootDir, db } = options;
  const {
    brainDir,
    targetPath,
    relativePath: safeRelPath,
  } = resolveSafeArtifactPath(conversationId, relativePath, rootDir);

  const resolvedBrain = path.resolve(brainDir);
  const brainPrefix = resolvedBrain.endsWith(path.sep)
    ? resolvedBrain
    : resolvedBrain + path.sep;
  const resolvedTarget = path.resolve(targetPath);
  if (
    resolvedTarget !== resolvedBrain &&
    !resolvedTarget.startsWith(brainPrefix)
  ) {
    throw createHttpError(
      403,
      "FORBIDDEN_PATH",
      "Access denied: target path escapes brain directory",
    );
  }

  const allowedBrainRoots = getExistingCanonicalBrainRoots(rootDir);
  let safeTargetPath = null;
  for (const root of allowedBrainRoots) {
    const prefix = root.endsWith(path.sep) ? root : root + path.sep;
    if (resolvedTarget === root || resolvedTarget.startsWith(prefix)) {
      safeTargetPath = resolvedTarget;
      break;
    }
  }
  if (!safeTargetPath) {
    throw createHttpError(
      403,
      "FORBIDDEN_PATH",
      "Access denied: target path escapes brain directory",
    );
  }

  const stat = fs.statSync(safeTargetPath);
  const ext = path.extname(safeTargetPath).replace(".", "").toLowerCase();
  const isScratch =
    safeRelPath.startsWith("scratch") || safeRelPath.includes("/scratch/");
  const category = categorizeFile(path.basename(safeTargetPath), isScratch);

  // Check companion metadata if present (enforce canonical containment before reading)
  const metaPath = path.join(resolvedBrain, `${safeRelPath}.metadata.json`);
  const metadata = readSafeCompanionMetadata(metaPath, [resolvedBrain], {
    throwOnEscape: true,
  });

  // Read content (if text/markdown)
  const isImage = ["png", "jpg", "jpeg", "gif", "svg", "webp"].includes(ext);
  let content = "";
  if (!isImage) {
    content = fs.readFileSync(safeTargetPath, "utf8");
  }

  // Resolve conversation metadata for title, project name, etc.
  const paths = getAntigravityPaths(rootDir);
  const activeDb = getSafeDb(db, rootDir);
  const convMeta = getConversationMeta(activeDb, conversationId, paths) || {
    conversation_id: conversationId,
    conversation_title: "Untitled Conversation",
    project_name: "Unknown",
    project_id: "",
    workspace_path: "",
    app_data_dir: brainDir.includes("antigravity-cli")
      ? "antigravity-cli"
      : "antigravity",
  };

  return {
    conversation_id: conversationId,
    name: path.basename(targetPath),
    path: targetPath,
    relative_path: safeRelPath,
    content,
    size: stat.size,
    modified_at: stat.mtime.toISOString(),
    category,
    extension: ext,
    metadata,
    conversation_title: convMeta.conversation_title,
    project_name: convMeta.project_name,
    project_id: convMeta.project_id,
    workspace_path: convMeta.workspace_path,
    app_data_dir: convMeta.app_data_dir,
  };
}

/**
 * Returns the verified absolute path and MIME type for raw streaming.
 */
export function getArtifactRawPath(conversationId, relativePath, options = {}) {
  const { rootDir } = options;
  const { targetPath } = resolveSafeArtifactPath(
    conversationId,
    relativePath,
    rootDir,
  );
  const ext = path.extname(targetPath).replace(".", "").toLowerCase();
  const mimeType = MIME_TYPES[ext] || "application/octet-stream";

  return {
    targetPath,
    mimeType,
  };
}

/**
 * Lists all artifacts across all conversation brain directories, enriched with conversation and project metadata.
 * Supports filtering by project, conversationId, category, search, sorting, and pagination.
 */
export function listAllArtifacts(db, options = {}) {
  const {
    project,
    conversationId,
    category = "all",
    search,
    sort = "modified_at",
    order = "desc",
    page = 1,
    pageSize = 24,
    rootDir,
  } = options;

  const now = Date.now();
  let rawList;

  // Use cached scan if valid and not rootDir overridden for tests
  if (!rootDir && scanCache && now - lastScanTime < CACHE_TTL_MS) {
    rawList = scanCache;
  } else {
    // 1. Build conversation lookup map from SQLite
    const paths = getAntigravityPaths(rootDir);
    const projectsJson = loadProjectsJson(paths.projectsJson);
    const { convMap, activeDb } = buildConversationLookupMap(
      db,
      rootDir,
      paths,
      projectsJson,
    );

    // 2. Scan both CLI and IDE brain directories
    const brainRoots = [
      { dir: paths.cli.brainDir, app_data_dir: "antigravity-cli" },
      { dir: paths.ide.brainDir, app_data_dir: "antigravity" },
    ];

    const collected = [];

    for (const { dir: brainRoot, app_data_dir } of brainRoots) {
      if (!fs.existsSync(brainRoot)) {
        continue;
      }

      let canonicalConvRoot;
      let convDirs;
      try {
        canonicalConvRoot = fs.realpathSync(brainRoot);
        convDirs = fs.readdirSync(canonicalConvRoot, { withFileTypes: true });
      } catch {
        continue;
      }
      const convPrefix = canonicalConvRoot.endsWith(path.sep)
        ? canonicalConvRoot
        : canonicalConvRoot + path.sep;

      for (const ent of convDirs) {
        if (!ent.isDirectory() || ent.name.startsWith(".")) {
          continue;
        }

        const cid = ent.name;
        const convDir = path.join(canonicalConvRoot, cid);
        let canonicalConvDir;
        try {
          canonicalConvDir = assertCanonicalContainment(convDir, [
            canonicalConvRoot,
          ]);
        } catch {
          continue;
        }
        if (
          canonicalConvDir !== canonicalConvRoot &&
          !canonicalConvDir.startsWith(convPrefix)
        ) {
          continue;
        }
        const convDirPrefix = canonicalConvDir.endsWith(path.sep)
          ? canonicalConvDir
          : canonicalConvDir + path.sep;

        let fallbackMeta = null;
        if (!convMap.has(cid)) {
          try {
            fallbackMeta = getConversationMeta(activeDb, cid, paths);
          } catch {
            // Skip unsafe or unreadable transcript fallback during catalog scan
          }
        }
        const meta = convMap.get(cid) ||
          fallbackMeta || {
            conversation_id: cid,
            conversation_title: "Untitled Conversation",
            project_name: "Unknown",
            project_id: "",
            workspace_path: "",
            app_data_dir,
          };

        let files;
        try {
          files = fs.readdirSync(canonicalConvDir, { withFileTypes: true });
        } catch {
          continue;
        }

        for (const fileEnt of files) {
          if (fileEnt.name.startsWith(".")) {
            continue;
          }

          if (fileEnt.isDirectory() && fileEnt.name === "scratch") {
            let scratchDir;
            let scratchFiles = [];
            try {
              scratchDir = assertCanonicalContainment(
                path.join(canonicalConvDir, "scratch"),
                [canonicalConvDir],
                { notFoundCode: "SCRATCH_NOT_FOUND" },
              );
              if (
                scratchDir === canonicalConvDir ||
                scratchDir.startsWith(convDirPrefix)
              ) {
                scratchFiles = fs.readdirSync(scratchDir, {
                  withFileTypes: true,
                });
              }
            } catch {}

            for (const sf of scratchFiles) {
              if (sf.isFile() && !sf.name.startsWith(".")) {
                const rawFilePath = path.join(scratchDir, sf.name);
                let filePath;
                let stat;
                try {
                  filePath = assertCanonicalContainment(rawFilePath, [
                    canonicalConvDir,
                  ]);
                  if (
                    filePath !== canonicalConvDir &&
                    !filePath.startsWith(convDirPrefix)
                  ) {
                    continue;
                  }
                  stat = fs.statSync(filePath);
                } catch {
                  continue;
                }

                collected.push({
                  name: sf.name,
                  path: filePath,
                  relative_path: path.join("scratch", sf.name),
                  category: "scratch",
                  size: stat.size,
                  modified_at: stat.mtime.toISOString(),
                  extension: path
                    .extname(sf.name)
                    .replace(".", "")
                    .toLowerCase(),
                  metadata: null,
                  ...meta,
                });
              }
            }
            continue;
          }

          if (fileEnt.isFile()) {
            if (fileEnt.name.endsWith(".metadata.json")) {
              continue;
            }

            const rawFilePath = path.join(canonicalConvDir, fileEnt.name);
            let filePath;
            let stat;
            try {
              filePath = assertCanonicalContainment(rawFilePath, [
                canonicalConvDir,
              ]);
              if (
                filePath !== canonicalConvDir &&
                !filePath.startsWith(convDirPrefix)
              ) {
                continue;
              }
              stat = fs.statSync(filePath);
            } catch {
              continue;
            }

            const metaPath = path.join(
              canonicalConvDir,
              `${fileEnt.name}.metadata.json`,
            );
            const fileMeta = readSafeCompanionMetadata(
              metaPath,
              [canonicalConvDir],
              {
                throwOnEscape: false,
              },
            );

            const ext = path
              .extname(fileEnt.name)
              .replace(".", "")
              .toLowerCase();
            const cat = categorizeFile(fileEnt.name, false);

            collected.push({
              name: fileEnt.name,
              path: filePath,
              relative_path: fileEnt.name,
              category: cat,
              size: stat.size,
              modified_at: stat.mtime.toISOString(),
              extension: ext,
              metadata: fileMeta,
              ...meta,
            });
          }
        }
      }
    }

    rawList = collected;
    if (!rootDir && activeDb) {
      scanCache = collected;
      lastScanTime = now;
    }
  }

  return filterAndPaginateArtifacts(rawList, {
    project,
    conversationId,
    category,
    search,
    sort,
    order,
    page,
    pageSize,
  });
}

function buildConversationLookupMap(db, rootDir, paths, projectsJson) {
  const convMap = new Map();
  const activeDb = getSafeDb(db, rootDir);
  if (!activeDb) return { convMap, activeDb: null };

  try {
    const rows = activeDb
      .prepare(
        `
      SELECT conversation_id, title, preview, workspace_uris, project_id, app_data_dir, nesting_depth, parent_conversation_id, agent_name
      FROM conversation_summaries
    `,
      )
      .all();

    const rootWorkspaces = buildRootWorkspaceMap(rows, resolveWorkspacePath);
    const rootTitles = new Map();

    for (const r of rows) {
      if (r.nesting_depth === 0 && r.title) {
        rootTitles.set(r.conversation_id, r.title);
      }
    }

    for (const r of rows) {
      const wsPath = resolveConversationWorkspace(
        r,
        rootWorkspaces,
        resolveWorkspacePath,
      );
      const projName = resolveProjectName(wsPath, r.project_id, projectsJson);

      let title = r.title || r.preview;
      if (!title && r.parent_conversation_id) {
        const parentTitle = rootTitles.get(r.parent_conversation_id);
        if (parentTitle) {
          title = r.agent_name
            ? `${parentTitle} (${r.agent_name})`
            : parentTitle;
        }
      }

      convMap.set(r.conversation_id, {
        conversation_id: r.conversation_id,
        conversation_title: title || "Untitled Conversation",
        project_name: projName,
        project_id: r.project_id,
        workspace_path: wsPath || "",
        app_data_dir: r.app_data_dir || "antigravity-cli",
      });
    }
  } catch (err) {
    console.warn(
      "[artifactService] Failed to query conversation_summaries:",
      err.message,
    );
  }
  return { convMap, activeDb };
}

async function readSafeCompanionMetadataAsync(metaPath, allowedRoots) {
  try {
    const safeMetaPath = assertCanonicalContainment(metaPath, allowedRoots, {
      lexicalErrorCode: "FORBIDDEN_PATH",
      notFoundCode: "METADATA_NOT_FOUND",
    });
    const canonicalRoots = (allowedRoots || [])
      .filter(Boolean)
      .map((r) => path.resolve(r))
      .filter((r) => fs.existsSync(r))
      .map((r) => fs.realpathSync(r));
    for (const root of canonicalRoots) {
      const prefix = root.endsWith(path.sep) ? root : root + path.sep;
      if (safeMetaPath === root || safeMetaPath.startsWith(prefix)) {
        const raw = await fs.promises.readFile(safeMetaPath, "utf8");
        return JSON.parse(raw);
      }
    }
    return null;
  } catch {
    return null;
  }
}

async function scanSingleBrainDirAsync(
  brainRoot,
  appDataDir,
  ent,
  convMap,
  activeDb,
  paths,
) {
  const items = [];
  if (!ent.isDirectory() || ent.name.startsWith(".")) return items;

  const cid = ent.name;
  let convDir;
  let canonicalBrainRoot;
  try {
    canonicalBrainRoot = fs.realpathSync(brainRoot);
    const rawConvDir = path.join(canonicalBrainRoot, cid);
    convDir = assertCanonicalContainment(rawConvDir, [canonicalBrainRoot]);
  } catch {
    return items;
  }
  const convDirPrefix = convDir.endsWith(path.sep)
    ? convDir
    : convDir + path.sep;

  let fallbackMeta = null;
  if (!convMap.has(cid)) {
    try {
      fallbackMeta = getConversationMeta(activeDb, cid, paths);
    } catch {
      // Skip unsafe fallback
    }
  }
  const meta = convMap.get(cid) ||
    fallbackMeta || {
      conversation_id: cid,
      conversation_title: "Untitled Conversation",
      project_name: "Unknown",
      project_id: "",
      workspace_path: "",
      app_data_dir: appDataDir,
    };

  let files;
  try {
    files = await fs.promises.readdir(convDir, { withFileTypes: true });
  } catch {
    return items;
  }

  for (const fileEnt of files) {
    if (fileEnt.name.startsWith(".")) continue;

    if (fileEnt.isDirectory() && fileEnt.name === "scratch") {
      let scratchDir;
      let scratchFiles = [];
      try {
        scratchDir = assertCanonicalContainment(
          path.join(convDir, "scratch"),
          [convDir],
          { notFoundCode: "SCRATCH_NOT_FOUND" },
        );
        if (scratchDir === convDir || scratchDir.startsWith(convDirPrefix)) {
          scratchFiles = await fs.promises.readdir(scratchDir, {
            withFileTypes: true,
          });
        }
      } catch {}

      for (const sf of scratchFiles) {
        if (sf.isFile() && !sf.name.startsWith(".")) {
          const rawFilePath = path.join(scratchDir, sf.name);
          try {
            const filePath = assertCanonicalContainment(rawFilePath, [convDir]);
            if (filePath !== convDir && !filePath.startsWith(convDirPrefix)) {
              continue;
            }
            const stat = await fs.promises.stat(filePath);
            items.push({
              name: sf.name,
              path: filePath,
              relative_path: path.join("scratch", sf.name),
              category: "scratch",
              size: stat.size,
              modified_at: stat.mtime.toISOString(),
              extension: path.extname(sf.name).replace(".", "").toLowerCase(),
              metadata: null,
              ...meta,
            });
          } catch {}
        }
      }
      continue;
    }

    if (fileEnt.isFile() && !fileEnt.name.endsWith(".metadata.json")) {
      const rawFilePath = path.join(convDir, fileEnt.name);
      try {
        const filePath = assertCanonicalContainment(rawFilePath, [convDir]);
        if (filePath !== convDir && !filePath.startsWith(convDirPrefix)) {
          continue;
        }
        const stat = await fs.promises.stat(filePath);
        const metaPath = path.join(convDir, `${fileEnt.name}.metadata.json`);
        const fileMeta = await readSafeCompanionMetadataAsync(metaPath, [
          convDir,
        ]);
        const ext = path.extname(fileEnt.name).replace(".", "").toLowerCase();
        items.push({
          name: fileEnt.name,
          path: filePath,
          relative_path: fileEnt.name,
          category: categorizeFile(fileEnt.name, false),
          size: stat.size,
          modified_at: stat.mtime.toISOString(),
          extension: ext,
          metadata: fileMeta,
          ...meta,
        });
      } catch {}
    }
  }

  return items;
}

/**
 * Asynchronous, non-blocking artifact catalog scan with single-flight dedupe and TTL cache.
 */
export async function listAllArtifactsAsync(db, options = {}) {
  const {
    project,
    conversationId,
    category = "all",
    search,
    sort = "modified_at",
    order = "desc",
    page = 1,
    pageSize = 24,
    rootDir,
  } = options;

  const now = Date.now();
  let rawList;

  if (!rootDir && scanCache && now - lastScanTime < CACHE_TTL_MS) {
    rawList = scanCache;
  } else if (!rootDir && inFlightArtifactScan) {
    rawList = await inFlightArtifactScan;
  } else {
    const runScan = async () => {
      const paths = getAntigravityPaths(rootDir);
      const projectsJson = loadProjectsJson(paths.projectsJson);
      const { convMap, activeDb } = buildConversationLookupMap(
        db,
        rootDir,
        paths,
        projectsJson,
      );

      const brainRoots = [
        { dir: paths.cli.brainDir, app_data_dir: "antigravity-cli" },
        { dir: paths.ide.brainDir, app_data_dir: "antigravity" },
      ];

      const collected = [];
      const SCAN_CONCURRENCY = 16;

      for (const { dir: brainRoot, app_data_dir } of brainRoots) {
        let convDirs;
        try {
          convDirs = await fs.promises.readdir(brainRoot, {
            withFileTypes: true,
          });
        } catch {
          continue;
        }

        for (let i = 0; i < convDirs.length; i += SCAN_CONCURRENCY) {
          const chunk = convDirs.slice(i, i + SCAN_CONCURRENCY);
          const chunkResults = await Promise.all(
            chunk.map((ent) =>
              scanSingleBrainDirAsync(
                brainRoot,
                app_data_dir,
                ent,
                convMap,
                activeDb,
                paths,
              ),
            ),
          );
          for (const sub of chunkResults) {
            collected.push(...sub);
          }
        }
      }

      if (!rootDir && activeDb) {
        scanCache = collected;
        lastScanTime = Date.now();
      }
      return collected;
    };

    if (!rootDir) {
      inFlightArtifactScan = runScan().finally(() => {
        inFlightArtifactScan = null;
      });
      rawList = await inFlightArtifactScan;
    } else {
      rawList = await runScan();
    }
  }

  return filterAndPaginateArtifacts(rawList, {
    project,
    conversationId,
    category,
    search,
    sort,
    order,
    page,
    pageSize,
  });
}

function filterAndPaginateArtifacts(
  rawList,
  {
    project,
    conversationId,
    category = "all",
    search,
    sort = "modified_at",
    order = "desc",
    page = 1,
    pageSize = 24,
  },
) {
  // 3. Compute overall Category Stats breakdown
  const categoryStats = {
    plan: 0,
    document: 0,
    code: 0,
    scratch: 0,
    image: 0,
  };

  for (const item of rawList) {
    if (categoryStats[item.category] !== undefined) {
      categoryStats[item.category]++;
    }
  }

  // 4. Apply Filters
  let filtered = rawList;

  if (conversationId) {
    filtered = filtered.filter(
      (item) => item.conversation_id === conversationId,
    );
  }

  if (typeof project === "string" && project && project !== "all") {
    const pLower = project.toLowerCase();
    filtered = filtered.filter(
      (item) =>
        (item.project_name && item.project_name.toLowerCase() === pLower) ||
        (item.project_id && item.project_id.toLowerCase() === pLower),
    );
  }

  if (typeof category === "string" && category && category !== "all") {
    filtered = filtered.filter((item) => item.category === category);
  }

  if (typeof search === "string" && search.trim()) {
    const q = search.trim().toLowerCase();
    filtered = filtered.filter((item) => {
      const nameMatch = item.name && item.name.toLowerCase().includes(q);
      const titleMatch =
        item.conversation_title &&
        item.conversation_title.toLowerCase().includes(q);
      const projMatch =
        item.project_name && item.project_name.toLowerCase().includes(q);
      const summaryMatch =
        item.metadata?.summary &&
        item.metadata.summary.toLowerCase().includes(q);
      return Boolean(nameMatch || titleMatch || projMatch || summaryMatch);
    });
  }

  // 5. Apply Sorting
  const isAsc = String(order).toLowerCase() === "asc";
  filtered = [...filtered].sort((a, b) => {
    let cmp;
    if (sort === "name") {
      cmp = a.name.localeCompare(b.name);
    } else if (sort === "size") {
      cmp = (a.size || 0) - (b.size || 0);
    } else {
      // default: modified_at
      const timeA = new Date(a.modified_at).getTime() || 0;
      const timeB = new Date(b.modified_at).getTime() || 0;
      cmp = timeA - timeB;
    }
    return isAsc ? cmp : -cmp;
  });

  // 6. Apply Pagination
  const total = filtered.length;
  const p = Math.max(1, parseInt(page, 10) || 1);
  const pSize = Math.max(1, parseInt(pageSize, 10) || 24);
  const offset = (p - 1) * pSize;
  const pagedData = filtered.slice(offset, offset + pSize);
  const totalPages = Math.max(1, Math.ceil(total / pSize));
  const hasMore = p * pSize < total;

  return {
    data: pagedData,
    pagination: {
      total,
      page: p,
      pageSize: pSize,
      totalPages,
      hasMore,
      nextPage: hasMore ? p + 1 : null,
    },
    stats: {
      total: rawList.length,
      categories: categoryStats,
    },
  };
}
