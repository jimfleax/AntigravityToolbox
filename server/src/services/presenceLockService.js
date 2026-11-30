import fs from "node:fs";
import path from "node:path";
import { PATHS } from "../config/paths.js";

/**
 * Parses Linux /proc/locks content to extract held file locks.
 * Specifically targets FLOCK locks (used by flock / fs-ext).
 *
 * Line format in /proc/locks:
 * 1: FLOCK  ADVISORY  WRITE 54907 00:23:4884492 0 EOF
 *
 * @param {string} content - Raw content of /proc/locks
 * @returns {Set<number>} Set of inode numbers for active FLOCK locks.
 *                        Also includes .pids Map (inode -> pid) and .entries array.
 */
export function parseProcLocks(content) {
  const heldInodes = new Set();
  const pids = new Map();
  const entries = [];

  heldInodes.pids = pids;
  heldInodes.entries = entries;

  if (!content || typeof content !== "string") {
    return heldInodes;
  }

  const lines = content.split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const parts = trimmed.split(/\s+/);
    // Format: [ "1:", "FLOCK", "ADVISORY", "WRITE", "54907", "00:23:4884492", "0", "EOF" ]
    if (parts.length >= 6 && parts[1] === "FLOCK") {
      const pid = parseInt(parts[4], 10);
      const devInode = parts[5];
      const colonIdx = devInode.lastIndexOf(":");
      if (colonIdx !== -1) {
        const inode = parseInt(devInode.slice(colonIdx + 1), 10);
        if (!isNaN(inode)) {
          heldInodes.add(inode);
          if (!isNaN(pid)) {
            pids.set(inode, pid);
            entries.push({ pid, inode, mode: parts[3], raw: trimmed });
          }
        }
      }
    }
  }

  return heldInodes;
}

/**
 * Reads /proc/locks (or a specified path) and returns the Set of held inodes.
 * Returns null if the file cannot be read or does not exist (e.g. non-Linux systems).
 *
 * @param {string} [procLocksPath='/proc/locks']
 * @returns {Set<number> | null}
 */
export function getHeldInodes(procLocksPath = "/proc/locks") {
  try {
    if (!fs.existsSync(procLocksPath)) {
      return null;
    }
    const content = fs.readFileSync(procLocksPath, "utf8");
    return parseProcLocks(content);
  } catch {
    return null;
  }
}

/**
 * Checks whether a given lock file on disk is actively held by a running process.
 *
 * @param {string} filePath - Absolute path to the lock file
 * @param {object} [options]
 * @param {Set<number> | null} [options.heldInodes] - Preloaded set of held inodes
 * @param {string} [options.procLocksPath] - Custom /proc/locks path (for testing)
 * @param {boolean} [options.fallback] - Fallback when /proc/locks is unavailable (default: true)
 * @returns {boolean}
 */
export function isLockFileHeld(filePath, options = {}) {
  try {
    if (!fs.existsSync(filePath)) {
      return false;
    }
    const stat = fs.statSync(filePath);
    const heldInodes =
      options.heldInodes !== undefined
        ? options.heldInodes
        : getHeldInodes(options.procLocksPath);

    if (heldInodes === null) {
      return options.fallback !== undefined ? Boolean(options.fallback) : true;
    }

    return heldInodes.has(stat.ino);
  } catch {
    return false;
  }
}

/**
 * Returns a Set of conversation IDs that have genuine, actively held presence locks.
 *
 * @param {string} [presenceDir=PATHS.cli.presenceDir]
 * @param {object} [options]
 * @param {boolean} [options.verifyLive=true] - If false, returns all existing .lock files
 * @param {Set<number> | null} [options.heldInodes] - Preloaded held inodes
 * @param {string} [options.procLocksPath] - Custom /proc/locks path
 * @returns {Set<string>} Set of conversation IDs
 */
export function getLivePresenceLocks(
  presenceDir = PATHS.cli.presenceDir,
  options = {},
) {
  const liveIds = new Set();
  try {
    if (!fs.existsSync(presenceDir)) {
      return liveIds;
    }
    const files = fs.readdirSync(presenceDir);
    const lockFiles = files.filter((f) => f.endsWith(".lock"));

    if (options.verifyLive === false) {
      for (const file of lockFiles) {
        liveIds.add(file.slice(0, -5));
      }
      return liveIds;
    }

    const heldInodes =
      options.heldInodes !== undefined
        ? options.heldInodes
        : getHeldInodes(options.procLocksPath);

    if (heldInodes === null) {
      // Conservative fallback: return all existing lock files
      for (const file of lockFiles) {
        liveIds.add(file.slice(0, -5));
      }
      return liveIds;
    }

    for (const file of lockFiles) {
      const filePath = path.join(presenceDir, file);
      try {
        const stat = fs.statSync(filePath);
        if (heldInodes.has(stat.ino)) {
          liveIds.add(file.slice(0, -5));
        }
      } catch {
        // Ignore files that disappeared concurrently
      }
    }
  } catch (err) {
    console.warn(
      `Failed reading presence locks at ${presenceDir}:`,
      err.message,
    );
  }
  return liveIds;
}

/**
 * Prunes presence lock files that are NOT held by any active process.
 * Never deletes an actively held lock file.
 *
 * @param {string} [presenceDir=PATHS.cli.presenceDir]
 * @param {object} [options]
 * @param {boolean} [options.dryRun=false] - If true, identifies stale locks without deleting them
 * @param {Set<number> | null} [options.heldInodes] - Preloaded held inodes
 * @param {string} [options.procLocksPath] - Custom /proc/locks path
 * @returns {{ pruned: string[], active: string[], total: number }}
 */
export function pruneStalePresenceLocks(
  presenceDir = PATHS.cli.presenceDir,
  options = {},
) {
  const pruned = [];
  const active = [];

  try {
    if (!fs.existsSync(presenceDir)) {
      return { pruned, active, total: 0 };
    }

    const heldInodes =
      options.heldInodes !== undefined
        ? options.heldInodes
        : getHeldInodes(options.procLocksPath);

    const files = fs.readdirSync(presenceDir);
    const lockFiles = files.filter((f) => f.endsWith(".lock"));

    // Failsafe: if we cannot verify held locks, abort pruning to avoid data loss
    if (heldInodes === null) {
      for (const file of lockFiles) {
        active.push(file.slice(0, -5));
      }
      return { pruned, active, total: lockFiles.length };
    }

    for (const file of lockFiles) {
      const id = file.slice(0, -5);
      const filePath = path.join(presenceDir, file);

      try {
        const stat = fs.statSync(filePath);
        if (heldInodes.has(stat.ino)) {
          active.push(id);
        } else {
          if (!options.dryRun) {
            fs.unlinkSync(filePath);
          }
          pruned.push(id);
        }
      } catch {
        // File may have been removed concurrently
      }
    }
  } catch (err) {
    console.warn(
      `Failed pruning presence locks at ${presenceDir}:`,
      err.message,
    );
  }

  return {
    pruned,
    active,
    total: pruned.length + active.length,
  };
}
