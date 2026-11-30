import fs from "node:fs/promises";
import path from "node:path";
import { getAntigravityPaths } from "../config/paths.js";
import { getSummariesDb } from "../db/connection.js";
import { isLockFileHeld, getLivePresenceLocks } from "./presenceLockService.js";

/**
 * Scans physical directories across CLI and IDE storage roots.
 * @param {object} [options]
 * @returns {Promise<Map<string, object>>}
 */
export async function scanDiskConversations(options = {}) {
  const { rootDir, verifyLive = true, heldInodes, procLocksPath } = options;
  const paths = getAntigravityPaths(rootDir);
  const diskMap = new Map();

  function getOrCreateEntry(id, source) {
    if (!diskMap.has(id)) {
      diskMap.set(id, {
        conversationId: id,
        source,
        hasDbFile: false,
        dbPath: null,
        hasBrainDir: false,
        brainPath: null,
        hasPresenceLock: false,
        lockPath: null,
      });
    }
    const entry = diskMap.get(id);
    if (entry.source !== source && entry.source !== "both") {
      entry.source = "both";
    }
    return entry;
  }

  // 1. Scan CLI conversation dbs
  try {
    const cliDbFiles = await fs.readdir(paths.cli.conversationsDir);
    for (const file of cliDbFiles) {
      if (file.endsWith(".db")) {
        const id = file.slice(0, -3);
        const entry = getOrCreateEntry(id, "antigravity-cli");
        entry.hasDbFile = true;
        entry.dbPath = path.join(paths.cli.conversationsDir, file);
      }
    }
  } catch {}

  // 2. Scan CLI brain directories
  try {
    const cliBrainDirs = await fs.readdir(paths.cli.brainDir);
    for (const dir of cliBrainDirs) {
      const entry = getOrCreateEntry(dir, "antigravity-cli");
      entry.hasBrainDir = true;
      entry.brainPath = path.join(paths.cli.brainDir, dir);
    }
  } catch {}

  // 3. Scan IDE conversation dbs
  try {
    const ideDbFiles = await fs.readdir(paths.ide.conversationsDir);
    for (const file of ideDbFiles) {
      if (file.endsWith(".db")) {
        const id = file.slice(0, -3);
        const entry = getOrCreateEntry(id, "antigravity");
        entry.hasDbFile = true;
        entry.dbPath = path.join(paths.ide.conversationsDir, file);
      }
    }
  } catch {}

  // 4. Scan IDE brain directories
  try {
    const ideBrainDirs = await fs.readdir(paths.ide.brainDir);
    for (const dir of ideBrainDirs) {
      const entry = getOrCreateEntry(dir, "antigravity");
      entry.hasBrainDir = true;
      entry.brainPath = path.join(paths.ide.brainDir, dir);
    }
  } catch {}

  // 5. Scan CLI presence locks
  try {
    const locks = await fs.readdir(paths.cli.presenceDir);
    for (const file of locks) {
      if (file.endsWith(".lock")) {
        const id = file.slice(0, -5);
        const entry = getOrCreateEntry(id, "antigravity-cli");
        const lockFilePath = path.join(paths.cli.presenceDir, file);
        entry.lockPath = lockFilePath;
        if (verifyLive) {
          const isHeld = isLockFileHeld(lockFilePath, {
            heldInodes,
            procLocksPath,
          });
          entry.hasPresenceLock = isHeld;
          entry.isPresenceLockStale = !isHeld;
        } else {
          entry.hasPresenceLock = true;
          entry.isPresenceLockStale = false;
        }
      }
    }
  } catch {}

  return diskMap;
}

/**
 * Returns list of conversation IDs that currently have presence lock files.
 * @param {object} [options]
 * @returns {Promise<string[]>}
 */
export async function getActiveLocks(options = {}) {
  const { rootDir, verifyLive = true, heldInodes, procLocksPath } = options;
  const paths = getAntigravityPaths(rootDir);
  const live = getLivePresenceLocks(paths.cli.presenceDir, {
    verifyLive,
    heldInodes,
    procLocksPath,
  });
  return Array.from(live);
}

/**
 * Performs full audit reconciling SQLite conversation_summaries against disk files.
 * @param {object} [options]
 * @returns {Promise<object>}
 */
export async function auditConversations(options = {}) {
  const {
    rootDir,
    dbInstance,
    verifyLive = true,
    heldInodes,
    procLocksPath,
  } = options;
  const db = dbInstance || getSummariesDb({ rootDir });

  const diskMap = await scanDiskConversations({
    rootDir,
    verifyLive,
    heldInodes,
    procLocksPath,
  });
  const dbRows = db.all(`
    SELECT conversation_id, title, step_count, last_modified_time, app_data_dir 
    FROM conversation_summaries
  `);

  const dbIds = new Set();
  const missingOnDisk = [];
  let syncedCount = 0;

  for (const row of dbRows) {
    dbIds.add(row.conversation_id);
    const diskInfo = diskMap.get(row.conversation_id);

    if (diskInfo && (diskInfo.hasDbFile || diskInfo.hasBrainDir)) {
      syncedCount++;
    } else {
      missingOnDisk.push({
        conversationId: row.conversation_id,
        appDataDir: row.app_data_dir || "antigravity-cli",
        title: row.title || "",
        stepCount: row.step_count || 0,
      });
    }
  }

  const orphanedOnDisk = [];
  const activeLocks = [];
  const staleLocks = [];

  for (const [id, info] of diskMap.entries()) {
    if (info.hasPresenceLock) {
      activeLocks.push(id);
    }
    if (info.isPresenceLockStale) {
      staleLocks.push(id);
    }
    if (!dbIds.has(id)) {
      orphanedOnDisk.push(info);
    }
  }

  return {
    timestamp: new Date().toISOString(),
    summary: {
      totalIndexedInDb: dbRows.length,
      totalUniqueOnDisk: diskMap.size,
      syncedCount,
      orphanedCount: orphanedOnDisk.length,
      missingCount: missingOnDisk.length,
      activeLocksCount: activeLocks.length,
      staleLocksCount: staleLocks.length,
    },
    orphanedOnDisk,
    missingOnDisk,
    activeLocks,
    staleLocks,
  };
}

/**
 * Returns orphaned sessions existing on disk but absent in SQLite.
 * @param {object} [options]
 * @returns {Promise<Array>}
 */
export async function getOrphanedConversations(options = {}) {
  const audit = await auditConversations(options);
  return audit.orphanedOnDisk;
}
