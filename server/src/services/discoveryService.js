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
        hasPbFile: false,
        pbPath: null,
        hasBrainDir: false,
        brainPath: null,
        hasAnnotations: false,
        annotationsPath: null,
        hasImplicit: false,
        implicitPath: null,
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

  async function scanSurface(surfacePaths, sourceName) {
    if (!surfacePaths) return;

    // Conversation DBs (.db) and Protobuf trajectories (.pb)
    try {
      const convFiles = await fs.readdir(surfacePaths.conversationsDir);
      for (const file of convFiles) {
        if (file.endsWith(".db")) {
          const id = file.slice(0, -3);
          const entry = getOrCreateEntry(id, sourceName);
          entry.hasDbFile = true;
          entry.dbPath = path.join(surfacePaths.conversationsDir, file);
        } else if (file.endsWith(".pb")) {
          const id = file.slice(0, -3);
          const entry = getOrCreateEntry(id, sourceName);
          entry.hasPbFile = true;
          entry.pbPath = path.join(surfacePaths.conversationsDir, file);
        }
      }
    } catch {}

    // Brain directories
    try {
      const brainDirs = await fs.readdir(surfacePaths.brainDir, {
        withFileTypes: true,
      });
      for (const dirEntry of brainDirs) {
        if (dirEntry.isDirectory() && !dirEntry.name.startsWith(".")) {
          const entry = getOrCreateEntry(dirEntry.name, sourceName);
          entry.hasBrainDir = true;
          entry.brainPath = path.join(surfacePaths.brainDir, dirEntry.name);
        }
      }
    } catch {}

    // Annotations (.pbtxt)
    if (surfacePaths.annotationsDir) {
      try {
        const annotFiles = await fs.readdir(surfacePaths.annotationsDir);
        for (const file of annotFiles) {
          if (file.endsWith(".pbtxt")) {
            const id = file.slice(0, -6);
            const entry = getOrCreateEntry(id, sourceName);
            entry.hasAnnotations = true;
            entry.annotationsPath = path.join(
              surfacePaths.annotationsDir,
              file,
            );
          }
        }
      } catch {}
    }

    // Implicit buffers (.pb)
    if (surfacePaths.implicitDir) {
      try {
        const implicitFiles = await fs.readdir(surfacePaths.implicitDir);
        for (const file of implicitFiles) {
          if (file.endsWith(".pb")) {
            const id = file.slice(0, -3);
            const entry = getOrCreateEntry(id, sourceName);
            entry.hasImplicit = true;
            entry.implicitPath = path.join(surfacePaths.implicitDir, file);
          }
        }
      } catch {}
    }
  }

  await scanSurface(paths.cli, "antigravity-cli");
  await scanSurface(paths.ide, "antigravity");
  if (paths.ideLegacy) {
    await scanSurface(paths.ideLegacy, "antigravity-ide");
  }

  // Scan CLI presence locks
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
            allowedRoots: [paths.cli.presenceDir],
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

    if (
      diskInfo &&
      (diskInfo.hasDbFile || diskInfo.hasPbFile || diskInfo.hasBrainDir)
    ) {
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
