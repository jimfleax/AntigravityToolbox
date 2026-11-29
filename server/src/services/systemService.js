import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { getAntigravityPaths, verifyPaths } from "../config/paths.js";
import { validateTerminalCommand, validateCliResumeTemplate } from "../utils/commandSecurity.js";
import { assertCanonicalContainment } from "../utils/pathSecurity.js";
import { getWritableDb } from "../db/connection.js";

/**
 * Default persistent configuration for Antigravity Hub.
 */
export const DEFAULT_CONFIG = Object.freeze({
  terminal_emulator: "auto",
  custom_terminal_command: "",
  cli_resume_template: "agy --conversation {id}",
  launch_cwd_mode: "workspace"
});

/**
 * Candidate Linux terminal emulator binaries to detect.
 */
export const LINUX_TERMINAL_CANDIDATES = [
  "ptyxis",
  "gnome-terminal",
  "x-terminal-emulator",
  "konsole",
  "kitty",
  "alacritty",
  "xterm"
];

const VALID_LAUNCH_CWD_MODES = new Set(["workspace", "current", "hub"]);

/**
 * Resolves the absolute path to hub-config.json.
 * @param {string} [rootDir]
 * @returns {string}
 */
export function getHubConfigPath(rootDir) {
  const paths = getAntigravityPaths(rootDir);
  return path.join(paths.cli.root, "hub-config.json");
}

/**
 * Reads and parses hub-config.json safely, merging with DEFAULT_CONFIG.
 * @param {string} [rootDir]
 * @returns {object}
 */
export function getSystemConfig(rootDir) {
  const configPath = getHubConfigPath(rootDir);
  if (!fs.existsSync(configPath)) {
    return { ...DEFAULT_CONFIG };
  }
  try {
    const raw = fs.readFileSync(configPath, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ...DEFAULT_CONFIG };
    }
    return {
      ...DEFAULT_CONFIG,
      ...parsed
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

/**
 * Validates updates, merges with current configuration, and writes to hub-config.json.
 * @param {object} updates
 * @param {string} [rootDir]
 * @returns {object}
 */
export function updateSystemConfig(updates, rootDir) {
  if (!updates || typeof updates !== "object" || Array.isArray(updates)) {
    const error = new Error("Invalid updates: configuration updates must be a non-null object");
    error.status = 400;
    error.code = "INVALID_CONFIG_UPDATES";
    throw error;
  }

  if (updates.launch_cwd_mode !== undefined && !VALID_LAUNCH_CWD_MODES.has(updates.launch_cwd_mode)) {
    const error = new Error("Invalid launch_cwd_mode: \"" + updates.launch_cwd_mode + "\". Allowed: workspace, current, hub");
    error.status = 400;
    error.code = "INVALID_LAUNCH_CWD_MODE";
    throw error;
  }

  const current = getSystemConfig(rootDir);
  const allowedKeys = ["terminal_emulator", "custom_terminal_command", "cli_resume_template", "launch_cwd_mode"];
  const sanitizedUpdates = {};
  for (const key of allowedKeys) {
    if (updates[key] !== undefined) {
      sanitizedUpdates[key] = typeof updates[key] === "string" ? updates[key].trim() : updates[key];
    }
  }

  if (sanitizedUpdates.cli_resume_template !== undefined) {
    validateCliResumeTemplate(sanitizedUpdates.cli_resume_template);
  }
  if (sanitizedUpdates.custom_terminal_command !== undefined && sanitizedUpdates.custom_terminal_command !== "") {
    validateTerminalCommand(sanitizedUpdates.custom_terminal_command);
  }
  if (
    sanitizedUpdates.terminal_emulator !== undefined &&
    sanitizedUpdates.terminal_emulator !== "" &&
    sanitizedUpdates.terminal_emulator !== "auto" &&
    sanitizedUpdates.terminal_emulator !== "custom"
  ) {
    validateTerminalCommand(sanitizedUpdates.terminal_emulator);
  }

  const merged = {
    ...current,
    ...sanitizedUpdates
  };

  const configPath = getHubConfigPath(rootDir);
  const configDir = path.dirname(configPath);
  fs.mkdirSync(configDir, { recursive: true });
  const tmpPath = path.join(configDir, `hub-config.${process.pid}.${crypto.randomUUID()}.tmp`);
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(merged, null, 2), "utf8");
    fs.renameSync(tmpPath, configPath);
  } catch (err) {
    try { fs.rmSync(tmpPath, { force: true }); } catch {}
    throw err;
  }

  return merged;
}

/**
 * Formats a byte number into a human-readable string (B, KB, MB, GB, TB).
 * @param {number} bytes
 * @returns {string}
 */
export function formatBytes(bytes) {
  if (!bytes || bytes <= 0 || isNaN(bytes)) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const val = parseFloat((bytes / Math.pow(k, i)).toFixed(2));
  return val + " " + sizes[i];
}

/**
 * Detects available and preferred terminal emulators for the active host environment.
 * @returns {{ detected: string|null, available: string[] }}
 */
export function detectTerminals() {
  const platform = process.platform;
  if (platform === "darwin") {
    return {
      detected: "Terminal",
      available: ["Terminal"]
    };
  }
  if (platform === "win32") {
    return {
      detected: "cmd.exe",
      available: ["cmd.exe", "powershell.exe"]
    };
  }

  const pathEnv = process.env.PATH || "";
  const pathDirs = pathEnv.split(path.delimiter).filter(Boolean);
  const available = [];

  for (const bin of LINUX_TERMINAL_CANDIDATES) {
    for (const dir of pathDirs) {
      const fullPath = path.join(dir, bin);
      try {
        if (fs.existsSync(fullPath)) {
          if (!available.includes(bin)) {
            available.push(bin);
          }
          break;
        }
      } catch {}
    }
  }

  const detected = process.env.TERMINAL || (available.length > 0 ? available[0] : null);

  return {
    detected,
    available
  };
}

/**
 * Gathers complete diagnostic snapshot of the Antigravity Hub environment.
 * @param {object} db
 * @param {string} [rootDir]
 * @returns {object}
 */
export function getSystemStatus(db, rootDir) {
  const paths = getAntigravityPaths(rootDir);
  const pathCheck = verifyPaths(paths);
  const dbPath = db?.dbPath || db?.path || paths.cli.summariesDb;

  let sizeBytes = 0;
  if (typeof dbPath === "string" && fs.existsSync(dbPath)) {
    try {
      const stat = fs.statSync(dbPath);
      sizeBytes = stat.size;
    } catch {}
  }

  let walMode = false;
  try {
    const jm = db.prepare("PRAGMA journal_mode;").get();
    if (jm && typeof jm === "object") {
      const mode = String(Object.values(jm)[0] || "").toLowerCase();
      walMode = mode === "wal";
    }
  } catch {}

  let totalConversations = 0;
  try {
    const row = db.prepare("SELECT COUNT(*) as count FROM conversation_summaries;").get();
    totalConversations = row?.count ?? 0;
  } catch {}

  const termInfo = detectTerminals();

  return {
    driver: db?.driver || "better-sqlite3",
    database: {
      path: dbPath,
      size_bytes: sizeBytes,
      size_formatted: formatBytes(sizeBytes),
      wal_mode: walMode,
      total_conversations: totalConversations
    },
    paths: {
      valid: pathCheck.valid,
      geminiRoot: paths.geminiRoot,
      projectsJsonExists: pathCheck.projectsJsonExists,
      summariesDbExists: pathCheck.summariesDbExists,
      missing: pathCheck.missing
    },
    terminal: {
      detected: termInfo.detected,
      available: termInfo.available
    },
    system: {
      platform: process.platform,
      node_version: process.version,
      uptime_seconds: Math.floor(process.uptime())
    }
  };
}

/**
 * Executes SQLite PRAGMA quick_check to verify database health.
 * @param {object} db
 * @returns {object}
 */
export function checkDatabaseIntegrity(db) {
  const rows = db.prepare("PRAGMA quick_check;").all();
  const isOk = rows.length === 1 && (rows[0].quick_check === "ok" || Object.values(rows[0])[0] === "ok");
  return {
    success: true,
    integrity: isOk ? "ok" : "corrupted",
    raw: rows,
    checked_at: new Date().toISOString()
  };
}

/**
 * Storage breakdown cache map keyed by root directory path.
 */
const storageCacheMap = new Map();
const STORAGE_CACHE_TTL_MS = 30 * 1000; // 30 seconds

/**
 * Clears the in-memory storage breakdown cache.
 * @param {string} [rootDir]
 */
export function clearStorageCache(rootDir) {
  if (rootDir) {
    const paths = getAntigravityPaths(rootDir);
    storageCacheMap.delete(paths.geminiRoot);
  } else {
    storageCacheMap.clear();
  }
}

/**
 * Recursively scans a directory for files and appends them to itemsList.
 * @param {string} dirPath
 * @param {Array<{ name: string, path: string, bytes: number }>} itemsList
 * @param {Function} [filterFn]
 */
function scanDirRecursive(dirPath, itemsList, filterFn = null) {
  if (!fs.existsSync(dirPath)) return;
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === '.git' || entry.isSymbolicLink()) continue;
      const fullPath = path.join(dirPath, entry.name);
      try {
        if (entry.isDirectory()) {
          scanDirRecursive(fullPath, itemsList, filterFn);
        } else if (entry.isFile()) {
          if (filterFn && !filterFn(fullPath, entry)) continue;
          const stat = fs.statSync(fullPath);
          itemsList.push({
            name: entry.name,
            path: fullPath,
            bytes: stat.size
          });
        }
      } catch {}
    }
  } catch {}
}

/**
 * Adds a single file to itemsList if it exists and is a file.
 * @param {string} filePath
 * @param {Array<{ name: string, path: string, bytes: number }>} itemsList
 */
function addSingleFile(filePath, itemsList) {
  if (fs.existsSync(filePath)) {
    try {
      const stat = fs.statSync(filePath);
      if (stat.isFile()) {
        itemsList.push({
          name: path.basename(filePath),
          path: filePath,
          bytes: stat.size
        });
      }
    } catch {}
  }
}

/**
 * Constructs a storage category descriptor with sorted top 5 items.
 */
function createCategory(id, name, targetPath, items, description, appRoute, cleanable) {
  let bytes = 0;
  for (const item of items) {
    bytes += item.bytes;
  }
  const topItems = items
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 5)
    .map(it => ({
      name: it.name,
      path: it.path,
      bytes: it.bytes,
      formatted_size: formatBytes(it.bytes)
    }));

  return {
    id,
    name,
    path: targetPath,
    bytes,
    formatted_size: formatBytes(bytes),
    percentage: 0,
    file_count: items.length,
    description,
    app_route: appRoute,
    cleanable,
    top_items: topItems
  };
}

/**
 * Scans ~/.gemini and categorizes disk usage into 8 discrete categories.
 * Includes in-memory caching with 30s TTL.
 * @param {string} [rootDir]
 * @param {object} [options]
 * @returns {object}
 */
export function getStorageBreakdown(rootDir, options = {}) {
  const paths = getAntigravityPaths(rootDir);
  const cacheKey = paths.geminiRoot;

  if (!options.refresh) {
    const cached = storageCacheMap.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp < STORAGE_CACHE_TTL_MS)) {
      return cached.data;
    }
  }

  const convItems = [];
  const transcriptItems = [];
  const tempItems = [];
  const ideItems = [];
  const skillsConfigItems = [];
  const artifactItems = [];
  const scratchItems = [];
  const metadataItems = [];

  // 1. Conversations: ${antigravityCli}/conversations
  if (fs.existsSync(paths.cli.conversationsDir)) {
    try {
      const entries = fs.readdirSync(paths.cli.conversationsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isFile()) {
          const fullPath = path.join(paths.cli.conversationsDir, entry.name);
          addSingleFile(fullPath, convItems);
        }
      }
    } catch {}
  }

  // 2, 6, 7. Brain directory walk: artifacts, scratches, transcripts_logs
  if (fs.existsSync(paths.cli.brainDir)) {
    try {
      const convEntries = fs.readdirSync(paths.cli.brainDir, { withFileTypes: true });
      for (const convEntry of convEntries) {
        if (!convEntry.isDirectory()) continue;
        const convDir = path.join(paths.cli.brainDir, convEntry.name);
        try {
          const innerEntries = fs.readdirSync(convDir, { withFileTypes: true });
          for (const inner of innerEntries) {
            const innerPath = path.join(convDir, inner.name);
            if (inner.isDirectory()) {
              if (inner.name === 'scratch') {
                scanDirRecursive(innerPath, scratchItems);
              } else if (inner.name === '.system_generated') {
                scanDirRecursive(innerPath, transcriptItems);
              } else {
                scanDirRecursive(innerPath, artifactItems);
              }
            } else if (inner.isFile()) {
              addSingleFile(innerPath, artifactItems);
            }
          }
        } catch {}
      }
    } catch {}
  }

  // 2b. Transcripts & logs from antigravity-cli/log and cli.log
  const logDir = path.join(paths.cli.root, 'log');
  scanDirRecursive(logDir, transcriptItems);
  addSingleFile(path.join(paths.cli.root, 'cli.log'), transcriptItems);

  // 3. Temp & cache: ~/.gemini/tmp and antigravity-cli/cache
  const tmpDir = path.join(paths.geminiRoot, 'tmp');
  scanDirRecursive(tmpDir, tempItems);
  const cacheDir = path.join(paths.cli.root, 'cache');
  scanDirRecursive(cacheDir, tempItems);

  // 4. IDE storage: ~/.gemini/antigravity
  scanDirRecursive(paths.ide.root, ideItems);

  // 5. Skills & config: ~/.gemini/skills and ~/.gemini/config
  scanDirRecursive(path.join(paths.geminiRoot, 'skills'), skillsConfigItems);
  scanDirRecursive(path.join(paths.geminiRoot, 'config'), skillsConfigItems);

  // 8. Metadata DBs: conversation_summaries.db* and json files
  if (fs.existsSync(paths.cli.root)) {
    try {
      const cliEntries = fs.readdirSync(paths.cli.root, { withFileTypes: true });
      for (const entry of cliEntries) {
        if (entry.isFile() && entry.name.startsWith('conversation_summaries.db')) {
          addSingleFile(path.join(paths.cli.root, entry.name), metadataItems);
        }
      }
    } catch {}
  }
  addSingleFile(paths.projectsJson, metadataItems);
  addSingleFile(path.join(paths.geminiRoot, 'settings.json'), metadataItems);
  addSingleFile(path.join(paths.geminiRoot, 'state.json'), metadataItems);
  addSingleFile(path.join(paths.cli.root, 'hub-config.json'), metadataItems);

  const categories = [
    createCategory('conversations', 'Conversation Databases', paths.cli.conversationsDir, convItems, 'Per-conversation SQLite databases storing step history, tool invocations, and workspace checkpoints.', '/conversations', false),
    createCategory('transcripts_logs', 'Transcripts & Task Logs', path.join(paths.cli.root, 'log'), transcriptItems, 'JSONL transcripts, full session dumps, execution logs, and background task output logs.', '/transcript', true),
    createCategory('temp_cache', 'Temporary Workspaces & Cache', path.join(paths.geminiRoot, 'tmp'), tempItems, 'Ephemeral temporary workspace clones, build artifacts, git checkouts, and package manager caches.', null, true),
    createCategory('ide_storage', 'IDE Extension Storage', paths.ide.root, ideItems, 'VS Code / Cursor IDE companion extension storage, language server indexes, and IDE session states.', null, false),
    createCategory('skills_config', 'Agent Skills & Config', path.join(paths.geminiRoot, 'skills'), skillsConfigItems, 'Custom agent skills, workflow definitions, system prompt templates, and hub configurations.', null, false),
    createCategory('artifacts', 'Brain Artifacts & Plans', paths.cli.brainDir, artifactItems, 'User-facing markdown artifacts, architecture plans, implementation roadmaps, and synthesized reports.', '/artifacts', false),
    createCategory('scratches', 'Scratch Scripts & Data', path.join(paths.cli.brainDir, '*', 'scratch'), scratchItems, 'Temporary scratchpad scripts, test payloads, intermediate analysis files, and transient test data.', null, true),
    createCategory('metadata_dbs', 'Summary Index & Metadata', paths.cli.summariesDb, metadataItems, 'Global SQLite conversation index, full-text search virtual tables, and project registry metadata.', null, true)
  ];

  const totalBytes = categories.reduce((sum, c) => sum + c.bytes, 0);
  for (const cat of categories) {
    cat.percentage = totalBytes > 0 ? parseFloat(((cat.bytes / totalBytes) * 100).toFixed(1)) : 0;
  }

  const breakdown = {
    total_bytes: totalBytes,
    total_formatted: formatBytes(totalBytes),
    categories,
    timestamp: new Date().toISOString()
  };

  storageCacheMap.set(cacheKey, {
    timestamp: Date.now(),
    data: breakdown
  });

  return breakdown;
}

/**
 * Resolves a cleanup target canonically inside allowedRoots; returns null if absent,
 * and rethrows 403 PATH_TRAVERSAL on escaping symlinks.
 */
function resolveSafeCleanupTarget(targetPath, allowedRoots) {
  try {
    return assertCanonicalContainment(targetPath, allowedRoots, {
      notFoundCode: 'CLEANUP_TARGET_NOT_FOUND'
    });
  } catch (err) {
    if (err && err.code === 'CLEANUP_TARGET_NOT_FOUND') {
      return null;
    }
    throw err;
  }
}

/**
 * Safely executes disk cleanup on selected target or dry-runs calculation.
 * Targets: 'tmp', 'scratches', 'logs', 'vacuum', 'all'.
 * @param {string} target
 * @param {object} [options]
 * @returns {object}
 */
export function executeStorageCleanup(target, options = {}) {
  const validTargets = new Set(['tmp', 'scratches', 'logs', 'vacuum', 'all']);
  if (!validTargets.has(target)) {
    const error = new Error(`Invalid cleanup target: "${target}". Allowed targets: tmp, scratches, logs, vacuum, all`);
    error.status = 400;
    error.code = 'INVALID_CLEANUP_TARGET';
    throw error;
  }

  const paths = getAntigravityPaths(options.rootDir);
  const dryRun = Boolean(options.dryRun);
  let filesAffected = 0;
  let reclaimedBytes = 0;

  // Clean TMP
  if (target === 'tmp' || target === 'all') {
    const safeTmpDir = resolveSafeCleanupTarget(path.join(paths.geminiRoot, 'tmp'), [paths.geminiRoot]);
    if (safeTmpDir) {
      const entries = fs.readdirSync(safeTmpDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name === '.git') continue;
        const safeFullPath = resolveSafeCleanupTarget(path.join(safeTmpDir, entry.name), [safeTmpDir]);
        if (!safeFullPath) continue;

        const items = [];
        const stat = fs.lstatSync(safeFullPath);
        if (stat.isDirectory()) {
          scanDirRecursive(safeFullPath, items);
        } else if (stat.isFile()) {
          addSingleFile(safeFullPath, items);
        }
        filesAffected += items.length;
        reclaimedBytes += items.reduce((sum, it) => sum + it.bytes, 0);

        if (!dryRun) {
          fs.rmSync(safeFullPath, { recursive: true, force: true });
        }
      }
    }
  }

  // Clean SCRATCHES
  if (target === 'scratches' || target === 'all') {
    const safeBrainDir = resolveSafeCleanupTarget(paths.cli.brainDir, [paths.geminiRoot]);
    if (safeBrainDir) {
      const convEntries = fs.readdirSync(safeBrainDir, { withFileTypes: true });
      for (const convEntry of convEntries) {
        const safeConvDir = resolveSafeCleanupTarget(path.join(safeBrainDir, convEntry.name), [safeBrainDir]);
        if (!safeConvDir || !fs.statSync(safeConvDir).isDirectory()) continue;

        const safeScratchDir = resolveSafeCleanupTarget(path.join(safeConvDir, 'scratch'), [safeConvDir]);
        if (safeScratchDir && fs.statSync(safeScratchDir).isDirectory()) {
          const entries = fs.readdirSync(safeScratchDir, { withFileTypes: true });
          for (const entry of entries) {
            const safeFullPath = resolveSafeCleanupTarget(path.join(safeScratchDir, entry.name), [safeScratchDir]);
            if (!safeFullPath) continue;

            const items = [];
            const stat = fs.lstatSync(safeFullPath);
            if (stat.isDirectory()) {
              scanDirRecursive(safeFullPath, items);
            } else if (stat.isFile()) {
              addSingleFile(safeFullPath, items);
            }
            filesAffected += items.length;
            reclaimedBytes += items.reduce((sum, it) => sum + it.bytes, 0);

            if (!dryRun) {
              fs.rmSync(safeFullPath, { recursive: true, force: true });
            }
          }
        }
      }
    }
  }

  // Clean LOGS
  if (target === 'logs' || target === 'all') {
    const safeLogDir = resolveSafeCleanupTarget(path.join(paths.cli.root, 'log'), [paths.geminiRoot]);
    if (safeLogDir && fs.statSync(safeLogDir).isDirectory()) {
      const entries = fs.readdirSync(safeLogDir, { withFileTypes: true });
      for (const entry of entries) {
        const safeFullPath = resolveSafeCleanupTarget(path.join(safeLogDir, entry.name), [safeLogDir]);
        if (!safeFullPath) continue;
        const stat = fs.lstatSync(safeFullPath);
        if (stat.isFile()) {
          filesAffected += 1;
          reclaimedBytes += stat.size;
          if (!dryRun) {
            fs.unlinkSync(safeFullPath);
          }
        }
      }
    }

    const safeCliLog = resolveSafeCleanupTarget(path.join(paths.cli.root, 'cli.log'), [paths.geminiRoot]);
    if (safeCliLog) {
      const stat = fs.lstatSync(safeCliLog);
      if (stat.isFile() && stat.size > 0) {
        filesAffected += 1;
        reclaimedBytes += stat.size;
        if (!dryRun) {
          fs.writeFileSync(safeCliLog, '', 'utf8');
        }
      }
    }
  }

  // Clean VACUUM
  if (target === 'vacuum' || target === 'all') {
    const summariesPath = paths.cli.summariesDb;
    const db = options.db || (fs.existsSync(summariesPath) ? getWritableDb({ rootDir: options.rootDir }) : null);
    if (db && typeof db.prepare === 'function') {
      if (dryRun) {
        const rowPages = db.prepare('PRAGMA freelist_count;').get();
        const rowSize = db.prepare('PRAGMA page_size;').get();
        const freelistCount = rowPages ? Object.values(rowPages)[0] || 0 : 0;
        const pageSize = rowSize ? Object.values(rowSize)[0] || 4096 : 4096;
        const estFreelist = freelistCount * pageSize;
        if (estFreelist > 0) {
          filesAffected += 1;
          reclaimedBytes += estFreelist;
        }
      } else {
        let sizeBefore = 0;
        if (fs.existsSync(summariesPath)) {
          sizeBefore = fs.statSync(summariesPath).size;
        }
        db.exec('VACUUM;');
        let sizeAfter = 0;
        if (fs.existsSync(summariesPath)) {
          sizeAfter = fs.statSync(summariesPath).size;
        }
        filesAffected += 1;
        reclaimedBytes += Math.max(0, sizeBefore - sizeAfter);
      }
    }
  }

  if (!dryRun) {
    clearStorageCache(options.rootDir);
  }

  const message = dryRun
    ? `Dry run: ${filesAffected} file(s) (${formatBytes(reclaimedBytes)}) can be reclaimed for target "${target}".`
    : `Successfully cleaned target "${target}" and reclaimed ${formatBytes(reclaimedBytes)} (${filesAffected} file(s) affected).`;

  return {
    success: true,
    target,
    dryRun,
    files_affected: filesAffected,
    reclaimed_bytes: reclaimedBytes,
    formatted_reclaimed: formatBytes(reclaimedBytes),
    message
  };
}
