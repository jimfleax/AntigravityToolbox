import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { getAntigravityPaths, verifyPaths } from "../config/paths.js";
import {
  validateTerminalCommand,
  validateCliResumeTemplate,
} from "../utils/commandSecurity.js";
import { assertCanonicalContainment } from "../utils/pathSecurity.js";
import { getWritableDb, inspectSqliteDatabase } from "../db/connection.js";
import {
  LINUX_TERMINAL_CANDIDATES,
  detectTerminals,
  detectCliTools,
} from "../config/terminalRegistry.js";

export { LINUX_TERMINAL_CANDIDATES, detectTerminals, detectCliTools };

/**
 * Default persistent configuration for Antigravity Hub.
 */
export const DEFAULT_CONFIG = Object.freeze({
  terminal_emulator: "auto",
  custom_terminal_command: "",
  cli_resume_template: "agy --conversation {id}",
  launch_cwd_mode: "workspace",
});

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
      ...parsed,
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
    const error = new Error(
      "Invalid updates: configuration updates must be a non-null object",
    );
    error.status = 400;
    error.code = "INVALID_CONFIG_UPDATES";
    throw error;
  }

  if (
    updates.launch_cwd_mode !== undefined &&
    !VALID_LAUNCH_CWD_MODES.has(updates.launch_cwd_mode)
  ) {
    const error = new Error(
      'Invalid launch_cwd_mode: "' +
        updates.launch_cwd_mode +
        '". Allowed: workspace, current, hub',
    );
    error.status = 400;
    error.code = "INVALID_LAUNCH_CWD_MODE";
    throw error;
  }

  const current = getSystemConfig(rootDir);
  const allowedKeys = [
    "terminal_emulator",
    "custom_terminal_command",
    "cli_resume_template",
    "launch_cwd_mode",
  ];
  const sanitizedUpdates = {};
  for (const key of allowedKeys) {
    if (updates[key] !== undefined) {
      sanitizedUpdates[key] =
        typeof updates[key] === "string" ? updates[key].trim() : updates[key];
    }
  }

  if (sanitizedUpdates.cli_resume_template !== undefined) {
    validateCliResumeTemplate(sanitizedUpdates.cli_resume_template);
  }
  if (
    sanitizedUpdates.custom_terminal_command !== undefined &&
    sanitizedUpdates.custom_terminal_command !== ""
  ) {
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
    ...sanitizedUpdates,
  };

  const configPath = getHubConfigPath(rootDir);
  const configDir = path.dirname(configPath);
  fs.mkdirSync(configDir, { recursive: true });
  const tmpPath = path.join(
    configDir,
    `hub-config.${process.pid}.${crypto.randomUUID()}.tmp`,
  );
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(merged, null, 2), "utf8");
    fs.renameSync(tmpPath, configPath);
  } catch (err) {
    try {
      fs.rmSync(tmpPath, { force: true });
    } catch {}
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

async function pathExists(targetPath) {
  try {
    await fsp.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Gathers complete diagnostic snapshot of the Antigravity Hub environment.
 * @param {object} db
 * @param {string} [rootDir]
 * @returns {Promise<object>}
 */
export async function getSystemStatus(db, rootDir) {
  const paths = getAntigravityPaths(rootDir);
  const pathCheck = verifyPaths(paths);
  const dbPath = db?.dbPath || db?.path || paths.cli.summariesDb;
  const isInMemoryDb = dbPath === ":memory:";
  const dbInspection =
    typeof dbPath === "string" && !isInMemoryDb
      ? inspectSqliteDatabase(dbPath)
      : null;

  let sizeBytes = dbInspection?.sizeBytes || 0;
  if (!sizeBytes && typeof dbPath === "string" && !isInMemoryDb) {
    try {
      const stat = await fsp.stat(dbPath);
      sizeBytes = stat.size;
    } catch {}
  }

  let walMode = false;
  if (db) {
    try {
      const jm = db.prepare("PRAGMA journal_mode;").get();
      if (jm && typeof jm === "object") {
        const mode = String(Object.values(jm)[0] || "").toLowerCase();
        walMode = mode === "wal";
      }
    } catch {}
  }

  let totalConversations = 0;
  if (db) {
    try {
      const row = db
        .prepare("SELECT COUNT(*) as count FROM conversation_summaries;")
        .get();
      totalConversations = row?.count ?? 0;
    } catch {}
  }

  const ideStateInfo = pathCheck.ideStateVscdb
    ? inspectSqliteDatabase(pathCheck.ideStateVscdb)
    : null;

  const [termInfo, cliInfo] = await Promise.all([
    detectTerminals(),
    detectCliTools(),
  ]);
  const dbAvailable = Boolean(
    db && (isInMemoryDb || dbInspection?.validSqlite !== false),
  );
  const dbProfile = isInMemoryDb
    ? "summaries_v3"
    : dbInspection?.profile || (db ? "unknown" : "missing");

  return {
    driver: db?.driver || "better-sqlite3",
    database: {
      available: dbAvailable,
      profile: dbProfile,
      valid_sqlite: isInMemoryDb
        ? Boolean(db)
        : Boolean(dbInspection?.validSqlite),
      path: dbPath,
      size_bytes: sizeBytes,
      size_formatted: formatBytes(sizeBytes),
      sidecar_bytes: dbInspection?.sidecarBytes || 0,
      has_wal_sidecar: Boolean(dbInspection?.hasWal),
      has_shm_sidecar: Boolean(dbInspection?.hasShm),
      wal_mode: walMode,
      total_conversations: totalConversations,
    },
    ide_state_db: ideStateInfo
      ? {
          path: ideStateInfo.path,
          available: ideStateInfo.validSqlite,
          profile: ideStateInfo.profile,
          has_antigravity_sync_keys: ideStateInfo.hasAntigravitySyncKeys,
          size_bytes: ideStateInfo.sizeBytes,
          size_formatted: formatBytes(ideStateInfo.sizeBytes),
        }
      : null,
    paths: {
      valid: pathCheck.valid,
      hasAnySurface: pathCheck.hasAnySurface,
      geminiRoot: paths.geminiRoot,
      rootSource: pathCheck.rootSource,
      projectsJsonExists: pathCheck.projectsJsonExists,
      summariesDbExists: pathCheck.summariesDbExists,
      cliConversationsExists: pathCheck.cliConversationsExists,
      cliBrainExists: pathCheck.cliBrainExists,
      cliPresenceExists: pathCheck.cliPresenceExists,
      ideConversationsExists: pathCheck.ideConversationsExists,
      ideBrainExists: pathCheck.ideBrainExists,
      ideStateVscdb: pathCheck.ideStateVscdb,
      surfaces: pathCheck.surfaces,
      missing: pathCheck.missing,
    },
    terminal: {
      detected: termInfo.detected,
      source: termInfo.source || null,
      available: termInfo.available,
    },
    cli_tools: {
      detected: cliInfo.detected,
      available: cliInfo.available,
      paths: cliInfo.paths,
    },
    system: {
      platform: process.platform,
      node_version: process.version,
      uptime_seconds: Math.floor(process.uptime()),
    },
  };
}

const VALID_SUMMARIES_PROFILES = new Set(["summaries_v3", "summaries_legacy"]);

const BOOT_FAILURE_CATALOG = Object.freeze({
  DATA_DIR_MISSING: {
    severity: "warning",
    title: "Antigravity workspace data wasn't found",
    message:
      "Antigravity Toolbox couldn't locate your local Antigravity data folder on this device. Without workspace data to read from, the dashboard can't open yet.",
    tip: "Open Antigravity (IDE or CLI) once and start a brief session so it creates your local workspace folder, or point your data folder setting to an existing backup, then check again.",
  },
  INDEX_MISSING: {
    severity: "warning",
    title: "Session history index is missing",
    message:
      "Your Antigravity folder was found, but the session index needed to load conversations and projects isn't there yet. The dashboard needs this index before it can open.",
    tip: "Launch Antigravity and start or open a session so it builds your conversation index, or restore your data from a backup, then check again.",
  },
  INDEX_UNREADABLE: {
    severity: "error",
    title: "Session history index couldn't be read",
    message:
      "Antigravity Toolbox found your session index file, but couldn't verify or open its contents right now. It may be incomplete, busy, or damaged.",
    tip: "Close any running Antigravity sessions that might be updating the file and check again. If it still fails, restore from a recent backup or let Antigravity rebuild its index.",
  },
  WORKSPACE_DIRS_MISSING: {
    severity: "warning",
    title: "Essential workspace folders are missing",
    message:
      "Your Antigravity data folder exists, but the folders that store your conversation records and workspace files are missing. Without them, sessions and artifacts can't load.",
    tip: "Open a session in Antigravity so those workspace folders are created, or restore a complete Antigravity data folder from backup, then check again.",
  },
});

function buildMissingLabels(pathCheck, dbInspection) {
  const labels = [];
  if (!pathCheck.rootExists || !pathCheck.hasAnySurface) {
    labels.push("Antigravity data folder");
  }
  if (!pathCheck.summariesDbExists) {
    labels.push("Session history index");
  } else if (
    dbInspection &&
    (!dbInspection.validSqlite ||
      !VALID_SUMMARIES_PROFILES.has(dbInspection.profile))
  ) {
    labels.push("Readable session index");
  }
  if (!pathCheck.cliConversationsExists && !pathCheck.ideConversationsExists) {
    labels.push("Conversation records folder");
  }
  if (!pathCheck.cliBrainExists && !pathCheck.ideBrainExists) {
    labels.push("Workspace artifacts folder");
  }
  return labels;
}

/**
 * Evaluates whether crucial local Antigravity paths and files are present and readable
 * before allowing the UI to boot into the dashboard.
 * Fast, side-effect-free, and exposes only non-sensitive plain-language guidance.
 *
 * @param {{ db?: object | null, rootDir?: string }} [options]
 * @returns {{
 *   ready: boolean,
 *   status: 'ready' | 'unready',
 *   reason: string,
 *   severity: 'ok' | 'warning' | 'error',
 *   title: string | null,
 *   message: string | null,
 *   tip: string | null,
 *   missingLabels: string[],
 *   checkedAt: string,
 * }}
 */
export function evaluateBootReadiness({ db = null, rootDir } = {}) {
  const checkedAt = new Date().toISOString();

  // Injected test databases (e.g. :memory:) satisfy readiness when valid
  if (db && typeof db.prepare === "function") {
    return {
      ready: true,
      status: "ready",
      reason: "READY",
      severity: "ok",
      title: null,
      message: null,
      tip: null,
      missingLabels: [],
      checkedAt,
    };
  }

  const paths = getAntigravityPaths(rootDir);
  const pathCheck = verifyPaths(paths);

  let reason = null;
  let dbInspection = null;

  if (!pathCheck.rootExists || !pathCheck.hasAnySurface) {
    reason = "DATA_DIR_MISSING";
  } else if (!pathCheck.summariesDbExists) {
    reason = "INDEX_MISSING";
  } else {
    dbInspection = inspectSqliteDatabase(paths.cli.summariesDb);
    if (
      !dbInspection.validSqlite ||
      !VALID_SUMMARIES_PROFILES.has(dbInspection.profile)
    ) {
      reason = "INDEX_UNREADABLE";
    } else if (
      (!pathCheck.cliConversationsExists && !pathCheck.ideConversationsExists) ||
      (!pathCheck.cliBrainExists && !pathCheck.ideBrainExists)
    ) {
      reason = "WORKSPACE_DIRS_MISSING";
    }
  }

  if (!reason) {
    return {
      ready: true,
      status: "ready",
      reason: "READY",
      severity: "ok",
      title: null,
      message: null,
      tip: null,
      missingLabels: [],
      checkedAt,
    };
  }

  const descriptor = BOOT_FAILURE_CATALOG[reason];
  return {
    ready: false,
    status: "unready",
    reason,
    severity: descriptor.severity,
    title: descriptor.title,
    message: descriptor.message,
    tip: descriptor.tip,
    missingLabels: buildMissingLabels(pathCheck, dbInspection),
    checkedAt,
  };
}

/**
 * Executes SQLite PRAGMA quick_check to verify database health.
 * @param {object} db
 * @returns {object}
 */
export function checkDatabaseIntegrity(db) {
  const rows = db.prepare("PRAGMA quick_check;").all();
  const isOk =
    rows.length === 1 &&
    (rows[0].quick_check === "ok" || Object.values(rows[0])[0] === "ok");
  return {
    success: true,
    integrity: isOk ? "ok" : "corrupted",
    raw: rows,
    checked_at: new Date().toISOString(),
  };
}

/**
 * Storage breakdown cache map keyed by root directory path.
 */
const storageCacheMap = new Map();
const storageInFlightMap = new Map();
const STORAGE_CACHE_TTL_MS = 30 * 1000; // 30 seconds

/**
 * Clears the in-memory storage breakdown cache.
 * @param {string} [rootDir]
 */
export function clearStorageCache(rootDir) {
  if (rootDir) {
    const paths = getAntigravityPaths(rootDir);
    storageCacheMap.delete(paths.geminiRoot);
    storageInFlightMap.delete(paths.geminiRoot);
  } else {
    storageCacheMap.clear();
    storageInFlightMap.clear();
  }
}

/**
 * Recursively scans a directory asynchronously for files and appends them to itemsList.
 * Yields to the event loop between directories so embedded Electron/HTTP stays responsive.
 * @param {string} dirPath
 * @param {Array<{ name: string, path: string, bytes: number }>} itemsList
 * @param {Function} [filterFn]
 */
async function scanDirRecursive(dirPath, itemsList, filterFn = null) {
  let entries;
  try {
    entries = await fsp.readdir(dirPath, { withFileTypes: true });
  } catch {
    return;
  }

  const subdirs = [];
  const fileStatPromises = [];

  for (const entry of entries) {
    if (entry.name === ".git" || entry.isSymbolicLink()) continue;
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      subdirs.push(fullPath);
    } else if (entry.isFile()) {
      if (filterFn && !filterFn(fullPath, entry)) continue;
      fileStatPromises.push(
        fsp.stat(fullPath).then(
          (stat) => {
            itemsList.push({
              name: entry.name,
              path: fullPath,
              bytes: stat.size,
            });
          },
          () => {},
        ),
      );
    }
  }

  if (fileStatPromises.length > 0) {
    await Promise.all(fileStatPromises);
  }

  for (const subdir of subdirs) {
    await scanDirRecursive(subdir, itemsList, filterFn);
  }
}

/**
 * Adds a single file to itemsList if it exists and is a file.
 * @param {string} filePath
 * @param {Array<{ name: string, path: string, bytes: number }>} itemsList
 */
async function addSingleFile(filePath, itemsList) {
  try {
    const stat = await fsp.stat(filePath);
    if (stat.isFile()) {
      itemsList.push({
        name: path.basename(filePath),
        path: filePath,
        bytes: stat.size,
      });
    }
  } catch {}
}

/**
 * Constructs a storage category descriptor with sorted top 5 items.
 */
function createCategory(
  id,
  name,
  targetPath,
  items,
  description,
  appRoute,
  cleanable,
) {
  let bytes = 0;
  for (const item of items) {
    bytes += item.bytes;
  }
  const topItems = items
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 5)
    .map((it) => ({
      name: it.name,
      path: it.path,
      bytes: it.bytes,
      formatted_size: formatBytes(it.bytes),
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
    top_items: topItems,
  };
}

/**
 * Scans ~/.gemini and categorizes disk usage into 8 discrete categories.
 * Includes in-memory caching with 30s TTL.
 * @param {string} [rootDir]
 * @param {object} [options]
 * @returns {object}
 */
export async function getStorageBreakdown(rootDir, options = {}) {
  const paths = getAntigravityPaths(rootDir);
  const cacheKey = paths.geminiRoot;

  if (!options.refresh) {
    const cached = storageCacheMap.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < STORAGE_CACHE_TTL_MS) {
      return cached.data;
    }
    const inFlight = storageInFlightMap.get(cacheKey);
    if (inFlight) {
      return inFlight;
    }
  }

  const scanPromise = (async () => {
    const convItems = [];
    const transcriptItems = [];
    const tempItems = [];
    const ideItems = [];
    const skillsConfigItems = [];
    const artifactItems = [];
    const scratchItems = [];
    const metadataItems = [];

    const scanConversations = async () => {
      try {
        const entries = await fsp.readdir(paths.cli.conversationsDir, {
          withFileTypes: true,
        });
        await Promise.all(
          entries
            .filter((entry) => entry.isFile())
            .map((entry) =>
              addSingleFile(
                path.join(paths.cli.conversationsDir, entry.name),
                convItems,
              ),
            ),
        );
      } catch {}
    };

    const scanBrain = async () => {
      try {
        const convEntries = await fsp.readdir(paths.cli.brainDir, {
          withFileTypes: true,
        });
        for (const convEntry of convEntries) {
          if (!convEntry.isDirectory()) continue;
          const convDir = path.join(paths.cli.brainDir, convEntry.name);
          try {
            const innerEntries = await fsp.readdir(convDir, {
              withFileTypes: true,
            });
            for (const inner of innerEntries) {
              const innerPath = path.join(convDir, inner.name);
              if (inner.isDirectory()) {
                if (inner.name === "scratch") {
                  await scanDirRecursive(innerPath, scratchItems);
                } else if (inner.name === ".system_generated") {
                  await scanDirRecursive(innerPath, transcriptItems);
                } else {
                  await scanDirRecursive(innerPath, artifactItems);
                }
              } else if (inner.isFile()) {
                await addSingleFile(innerPath, artifactItems);
              }
            }
          } catch {}
        }
      } catch {}
    };

    const scanMetadata = async () => {
      try {
        const cliEntries = await fsp.readdir(paths.cli.root, {
          withFileTypes: true,
        });
        await Promise.all(
          cliEntries
            .filter(
              (entry) =>
                entry.isFile() &&
                (entry.name.startsWith("conversation_summaries.db") ||
                  entry.name === "agyhub_summaries_proto.pb" ||
                  entry.name === "jetbox_summaries_proto.pb" ||
                  entry.name === "history.jsonl"),
            )
            .map((entry) =>
              addSingleFile(
                path.join(paths.cli.root, entry.name),
                metadataItems,
              ),
            ),
        );
      } catch {}
      try {
        const hubEntries = await fsp.readdir(paths.hub.root, {
          withFileTypes: true,
        });
        await Promise.all(
          hubEntries
            .filter(
              (entry) =>
                entry.isFile() && entry.name.startsWith("hub.db"),
            )
            .map((entry) =>
              addSingleFile(
                path.join(paths.hub.root, entry.name),
                metadataItems,
              ),
            ),
        );
      } catch {}
      await Promise.all([
        addSingleFile(paths.projectsJson, metadataItems),
        addSingleFile(paths.settingsJson, metadataItems),
        addSingleFile(paths.stateJson, metadataItems),
        addSingleFile(paths.trustedFoldersJson, metadataItems),
        addSingleFile(paths.cli.hubConfigJson, metadataItems),
      ]);
    };

    await Promise.all([
      scanConversations(),
      scanBrain(),
      scanDirRecursive(path.join(paths.cli.root, "log"), transcriptItems),
      addSingleFile(path.join(paths.cli.root, "cli.log"), transcriptItems),
      scanDirRecursive(paths.tmpDir, tempItems),
      scanDirRecursive(paths.cli.cacheDir, tempItems),
      scanDirRecursive(paths.cli.worktreesDir, tempItems),
      scanDirRecursive(paths.ide.root, ideItems),
      scanDirRecursive(
        path.join(paths.geminiRoot, "skills"),
        skillsConfigItems,
      ),
      scanDirRecursive(
        path.join(paths.geminiRoot, "config"),
        skillsConfigItems,
      ),
      scanMetadata(),
    ]);

    const categories = [
      createCategory(
        "conversations",
        "Conversation Databases",
        paths.cli.conversationsDir,
        convItems,
        "Per-conversation SQLite databases storing step history, tool invocations, and workspace checkpoints.",
        "/conversations",
        false,
      ),
      createCategory(
        "transcripts_logs",
        "Transcripts & Task Logs",
        path.join(paths.cli.root, "log"),
        transcriptItems,
        "JSONL transcripts, full session dumps, execution logs, and background task output logs.",
        "/transcript",
        true,
      ),
      createCategory(
        "temp_cache",
        "Temporary Workspaces & Cache",
        path.join(paths.geminiRoot, "tmp"),
        tempItems,
        "Ephemeral temporary workspace clones, build artifacts, git checkouts, and package manager caches.",
        null,
        true,
      ),
      createCategory(
        "ide_storage",
        "IDE Extension Storage",
        paths.ide.root,
        ideItems,
        "VS Code / Cursor IDE companion extension storage, language server indexes, and IDE session states.",
        null,
        false,
      ),
      createCategory(
        "skills_config",
        "Agent Skills & Config",
        path.join(paths.geminiRoot, "skills"),
        skillsConfigItems,
        "Custom agent skills, workflow definitions, system prompt templates, and hub configurations.",
        null,
        false,
      ),
      createCategory(
        "artifacts",
        "Brain Artifacts & Plans",
        paths.cli.brainDir,
        artifactItems,
        "User-facing markdown artifacts, architecture plans, implementation roadmaps, and synthesized reports.",
        "/artifacts",
        false,
      ),
      createCategory(
        "scratches",
        "Scratch Scripts & Data",
        path.join(paths.cli.brainDir, "*", "scratch"),
        scratchItems,
        "Temporary scratchpad scripts, test payloads, intermediate analysis files, and transient test data.",
        null,
        true,
      ),
      createCategory(
        "metadata_dbs",
        "Summary Index & Metadata",
        paths.cli.summariesDb,
        metadataItems,
        "Global SQLite conversation index, full-text search virtual tables, and project registry metadata.",
        null,
        false,
      ),
    ];

    const totalBytes = categories.reduce((sum, c) => sum + c.bytes, 0);
    for (const cat of categories) {
      cat.percentage =
        totalBytes > 0
          ? parseFloat(((cat.bytes / totalBytes) * 100).toFixed(1))
          : 0;
    }

    const breakdown = {
      total_bytes: totalBytes,
      total_formatted: formatBytes(totalBytes),
      categories,
      timestamp: new Date().toISOString(),
    };

    storageCacheMap.set(cacheKey, {
      timestamp: Date.now(),
      data: breakdown,
    });

    return breakdown;
  })();

  storageInFlightMap.set(cacheKey, scanPromise);
  try {
    return await scanPromise;
  } finally {
    if (storageInFlightMap.get(cacheKey) === scanPromise) {
      storageInFlightMap.delete(cacheKey);
    }
  }
}

/**
 * Resolves a cleanup target canonically inside allowedRoots; returns null if absent,
 * and rethrows 403 PATH_TRAVERSAL on escaping symlinks.
 */
function resolveSafeCleanupTarget(targetPath, allowedRoots) {
  try {
    return assertCanonicalContainment(targetPath, allowedRoots, {
      notFoundCode: "CLEANUP_TARGET_NOT_FOUND",
    });
  } catch (err) {
    if (err && err.code === "CLEANUP_TARGET_NOT_FOUND") {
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
export async function executeStorageCleanup(target, options = {}) {
  const validTargets = new Set(["tmp", "scratches", "logs", "vacuum", "all"]);
  if (!validTargets.has(target)) {
    const error = new Error(
      `Invalid cleanup target: "${target}". Allowed targets: tmp, scratches, logs, vacuum, all`,
    );
    error.status = 400;
    error.code = "INVALID_CLEANUP_TARGET";
    throw error;
  }

  const paths = getAntigravityPaths(options.rootDir);
  const dryRun = Boolean(options.dryRun);
  let filesAffected = 0;
  let reclaimedBytes = 0;

  // Clean TMP
  if (target === "tmp" || target === "all") {
    const safeTmpDir = resolveSafeCleanupTarget(
      path.join(paths.geminiRoot, "tmp"),
      [paths.geminiRoot],
    );
    if (safeTmpDir) {
      const entries = await fsp.readdir(safeTmpDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name === ".git") continue;
        const safeFullPath = resolveSafeCleanupTarget(
          path.join(safeTmpDir, entry.name),
          [safeTmpDir],
        );
        if (!safeFullPath) continue;

        const items = [];
        const stat = await fsp.lstat(safeFullPath);
        if (stat.isDirectory()) {
          await scanDirRecursive(safeFullPath, items);
        } else if (stat.isFile()) {
          await addSingleFile(safeFullPath, items);
        }
        filesAffected += items.length;
        reclaimedBytes += items.reduce((sum, it) => sum + it.bytes, 0);

        if (!dryRun) {
          await fsp.rm(safeFullPath, { recursive: true, force: true });
        }
      }
    }
  }

  // Clean SCRATCHES
  if (target === "scratches" || target === "all") {
    const safeBrainDir = resolveSafeCleanupTarget(paths.cli.brainDir, [
      paths.geminiRoot,
    ]);
    if (safeBrainDir) {
      const convEntries = await fsp.readdir(safeBrainDir, {
        withFileTypes: true,
      });
      for (const convEntry of convEntries) {
        const safeConvDir = resolveSafeCleanupTarget(
          path.join(safeBrainDir, convEntry.name),
          [safeBrainDir],
        );
        if (!safeConvDir) continue;
        const convStat = await fsp.stat(safeConvDir);
        if (!convStat.isDirectory()) continue;

        const safeScratchDir = resolveSafeCleanupTarget(
          path.join(safeConvDir, "scratch"),
          [safeConvDir],
        );
        if (safeScratchDir && (await fsp.stat(safeScratchDir)).isDirectory()) {
          const entries = await fsp.readdir(safeScratchDir, {
            withFileTypes: true,
          });
          for (const entry of entries) {
            const safeFullPath = resolveSafeCleanupTarget(
              path.join(safeScratchDir, entry.name),
              [safeScratchDir],
            );
            if (!safeFullPath) continue;

            const items = [];
            const stat = await fsp.lstat(safeFullPath);
            if (stat.isDirectory()) {
              await scanDirRecursive(safeFullPath, items);
            } else if (stat.isFile()) {
              await addSingleFile(safeFullPath, items);
            }
            filesAffected += items.length;
            reclaimedBytes += items.reduce((sum, it) => sum + it.bytes, 0);

            if (!dryRun) {
              await fsp.rm(safeFullPath, { recursive: true, force: true });
            }
          }
        }
      }
    }
  }

  // Clean LOGS
  if (target === "logs" || target === "all") {
    const safeLogDir = resolveSafeCleanupTarget(
      path.join(paths.cli.root, "log"),
      [paths.geminiRoot],
    );
    if (safeLogDir && (await fsp.stat(safeLogDir)).isDirectory()) {
      const entries = await fsp.readdir(safeLogDir, { withFileTypes: true });
      for (const entry of entries) {
        const safeFullPath = resolveSafeCleanupTarget(
          path.join(safeLogDir, entry.name),
          [safeLogDir],
        );
        if (!safeFullPath) continue;
        const stat = await fsp.lstat(safeFullPath);
        if (stat.isFile()) {
          filesAffected += 1;
          reclaimedBytes += stat.size;
          if (!dryRun) {
            await fsp.unlink(safeFullPath);
          }
        }
      }
    }

    const safeCliLog = resolveSafeCleanupTarget(
      path.join(paths.cli.root, "cli.log"),
      [paths.geminiRoot],
    );
    if (safeCliLog) {
      const stat = await fsp.lstat(safeCliLog);
      if (stat.isFile() && stat.size > 0) {
        filesAffected += 1;
        reclaimedBytes += stat.size;
        if (!dryRun) {
          await fsp.writeFile(safeCliLog, "", "utf8");
        }
      }
    }
  }

  // Clean VACUUM
  if (target === "vacuum" || target === "all") {
    const summariesPath = paths.cli.summariesDb;
    const db =
      options.db ||
      ((await pathExists(summariesPath))
        ? getWritableDb({ rootDir: options.rootDir })
        : null);
    if (db && typeof db.prepare === "function") {
      if (dryRun) {
        const rowPages = db.prepare("PRAGMA freelist_count;").get();
        const rowSize = db.prepare("PRAGMA page_size;").get();
        const freelistCount = rowPages ? Object.values(rowPages)[0] || 0 : 0;
        const pageSize = rowSize ? Object.values(rowSize)[0] || 4096 : 4096;
        const estFreelist = freelistCount * pageSize;
        if (estFreelist > 0) {
          filesAffected += 1;
          reclaimedBytes += estFreelist;
        }
      } else {
        let sizeBefore = 0;
        if (await pathExists(summariesPath)) {
          sizeBefore = (await fsp.stat(summariesPath)).size;
        }
        db.exec("VACUUM;");
        let sizeAfter = 0;
        if (await pathExists(summariesPath)) {
          sizeAfter = (await fsp.stat(summariesPath)).size;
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
    message,
  };
}
