import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  parseProcLocks,
  getHeldInodes,
  isLockFileHeld,
  getLivePresenceLocks,
  pruneStalePresenceLocks,
} from "../../src/services/presenceLockService.js";
import { resolveExistingEntryInDir } from "../../src/utils/pathSecurity.js";

describe("presenceLockService (server/src/services/presenceLockService.js)", () => {
  let tempDir;
  let presenceDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-lock-test-"));
    presenceDir = path.join(tempDir, "presence");
    fs.mkdirSync(presenceDir, { recursive: true });
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe("parseProcLocks", () => {
    it("parses FLOCK ADVISORY WRITE entries and extracts inodes", () => {
      const sampleLocks = [
        "1: FLOCK  ADVISORY  WRITE 54907 00:23:4884492 0 EOF",
        "2: POSIX  ADVISORY  READ  1234 00:23:1111111 0 EOF",
        "3: FLOCK  ADVISORY  WRITE 56596 00:23:4884058 0 EOF",
      ].join("\n");

      const inodes = parseProcLocks(sampleLocks);
      expect(inodes.has(4884492)).toBe(true);
      expect(inodes.has(4884058)).toBe(true);
      expect(inodes.has(1111111)).toBe(false);
      expect(inodes.size).toBe(2);
    });

    it("extracts PID mapping along with inodes", () => {
      const sampleLocks = "1: FLOCK  ADVISORY  WRITE 54907 00:23:4884492 0 EOF";
      const inodes = parseProcLocks(sampleLocks);
      expect(inodes.pids.get(4884492)).toBe(54907);
      expect(inodes.entries).toHaveLength(1);
      expect(inodes.entries[0]).toEqual({
        pid: 54907,
        inode: 4884492,
        mode: "WRITE",
        raw: sampleLocks,
      });
    });

    it("handles empty or malformed content gracefully", () => {
      expect(parseProcLocks("").size).toBe(0);
      expect(parseProcLocks(null).size).toBe(0);
      expect(parseProcLocks(undefined).size).toBe(0);
      expect(parseProcLocks("invalid line with no structure").size).toBe(0);
    });
  });

  describe("getHeldInodes", () => {
    it("reads and parses inodes from a given file path", () => {
      const mockProcLocks = path.join(tempDir, "proc_locks_mock");
      fs.writeFileSync(
        mockProcLocks,
        "1: FLOCK  ADVISORY  WRITE 12345 00:23:999888 0 EOF\n",
      );

      const heldInodes = getHeldInodes(mockProcLocks);
      expect(heldInodes).not.toBeNull();
      expect(heldInodes.has(999888)).toBe(true);
    });

    it("returns null if file does not exist", () => {
      const nonExistent = path.join(tempDir, "non_existent_proc_locks");
      expect(getHeldInodes(nonExistent)).toBeNull();
    });
  });

  describe("isLockFileHeld", () => {
    it("returns true when file inode is in held set", () => {
      const lockPath = path.join(presenceDir, "session-1.lock");
      fs.writeFileSync(lockPath, "");
      const stat = fs.statSync(lockPath);

      const heldInodes = new Set([stat.ino]);
      expect(isLockFileHeld(lockPath, { heldInodes })).toBe(true);
    });

    it("returns false when file inode is not in held set", () => {
      const lockPath = path.join(presenceDir, "stale-session.lock");
      fs.writeFileSync(lockPath, "");

      const heldInodes = new Set([9999999]);
      expect(isLockFileHeld(lockPath, { heldInodes })).toBe(false);
    });

    it("returns false when lock file does not exist", () => {
      const lockPath = path.join(presenceDir, "does-not-exist.lock");
      expect(isLockFileHeld(lockPath, { heldInodes: new Set([1234]) })).toBe(
        false,
      );
    });

    it("falls back to true when heldInodes is null and no fallback option provided", () => {
      const lockPath = path.join(presenceDir, "session.lock");
      fs.writeFileSync(lockPath, "");

      expect(isLockFileHeld(lockPath, { heldInodes: null })).toBe(true);
    });

    it("uses explicit fallback boolean when heldInodes is null", () => {
      const lockPath = path.join(presenceDir, "session.lock");
      fs.writeFileSync(lockPath, "");

      expect(
        isLockFileHeld(lockPath, { heldInodes: null, fallback: false }),
      ).toBe(false);
      expect(
        isLockFileHeld(lockPath, { heldInodes: null, fallback: true }),
      ).toBe(true);
    });

    it("rejects traversal paths and paths outside allowedRoots", () => {
      const outsideDir = fs.mkdtempSync(
        path.join(os.tmpdir(), "agy-lock-outside-"),
      );
      try {
        const outsideLock = path.join(outsideDir, "evil.lock");
        fs.writeFileSync(outsideLock, "");

        expect(() =>
          isLockFileHeld(path.join(presenceDir, "..", "outside.lock"), {
            allowedRoots: [presenceDir],
          }),
        ).toThrow(/outside|traversal|forbidden/i);

        expect(() =>
          isLockFileHeld(outsideLock, {
            allowedRoots: [presenceDir],
          }),
        ).toThrow(/outside|forbidden/i);

        expect(() => isLockFileHeld("bad\0.lock")).toThrow();
      } finally {
        fs.rmSync(outsideDir, { recursive: true, force: true });
      }
    });

    it("rejects escaping symlink lock paths with PATH_TRAVERSAL", () => {
      const outsideDir = fs.mkdtempSync(
        path.join(os.tmpdir(), "agy-lock-sym-out-"),
      );
      try {
        const outsideTarget = path.join(outsideDir, "secret.lock");
        fs.writeFileSync(outsideTarget, "");
        const symlinkLock = path.join(presenceDir, "escape.lock");
        fs.symlinkSync(outsideTarget, symlinkLock);

        expect(() =>
          isLockFileHeld(symlinkLock, {
            allowedRoots: [presenceDir],
            heldInodes: null,
          }),
        ).toThrow();
        try {
          isLockFileHeld(symlinkLock, {
            allowedRoots: [presenceDir],
            heldInodes: null,
          });
        } catch (err) {
          expect(err.status).toBe(403);
          expect(err.code).toBe("PATH_TRAVERSAL");
        }
      } finally {
        fs.rmSync(outsideDir, { recursive: true, force: true });
      }
    });
  });

  describe("resolveExistingEntryInDir", () => {
    it("resolves existing safe entries and returns null for missing entries or dirs", () => {
      const lockPath = path.join(presenceDir, "conv-1.lock");
      fs.writeFileSync(lockPath, "");

      expect(resolveExistingEntryInDir(presenceDir, "conv-1.lock")).toBe(
        fs.realpathSync(lockPath),
      );
      expect(
        resolveExistingEntryInDir(presenceDir, "does-not-exist.lock"),
      ).toBeNull();
      expect(
        resolveExistingEntryInDir(
          path.join(tempDir, "missing-dir"),
          "conv-1.lock",
        ),
      ).toBeNull();
    });

    it("rejects traversal segments, separators, null bytes, and escaping symlinks", () => {
      const outsideDir = fs.mkdtempSync(
        path.join(os.tmpdir(), "agy-entry-out-"),
      );
      try {
        const outsideFile = path.join(outsideDir, "secret.txt");
        fs.writeFileSync(outsideFile, "secret");
        fs.symlinkSync(outsideFile, path.join(presenceDir, "evil.lock"));

        for (const badName of [
          "../evil",
          "sub/file.lock",
          "sub\\file.lock",
          "..",
          ".",
          "bad\0.lock",
        ]) {
          expect(() =>
            resolveExistingEntryInDir(presenceDir, badName),
          ).toThrow();
        }

        try {
          resolveExistingEntryInDir(presenceDir, "evil.lock");
          expect.fail("Expected PATH_TRAVERSAL for escaping symlink");
        } catch (err) {
          expect(err.status).toBe(403);
          expect(err.code).toBe("PATH_TRAVERSAL");
        }
      } finally {
        fs.rmSync(outsideDir, { recursive: true, force: true });
      }
    });
  });

  describe("getLivePresenceLocks", () => {
    it("filters out stale lock files when heldInodes is supplied", () => {
      const activeLock = path.join(presenceDir, "active-1.lock");
      const staleLock = path.join(presenceDir, "stale-1.lock");
      fs.writeFileSync(activeLock, "");
      fs.writeFileSync(staleLock, "");

      const activeStat = fs.statSync(activeLock);
      const heldInodes = new Set([activeStat.ino]);

      const live = getLivePresenceLocks(presenceDir, { heldInodes });
      expect(live.has("active-1")).toBe(true);
      expect(live.has("stale-1")).toBe(false);
      expect(live.size).toBe(1);
    });

    it("returns all locks when verifyLive is false", () => {
      const lock1 = path.join(presenceDir, "active-1.lock");
      const lock2 = path.join(presenceDir, "stale-1.lock");
      fs.writeFileSync(lock1, "");
      fs.writeFileSync(lock2, "");

      const live = getLivePresenceLocks(presenceDir, { verifyLive: false });
      expect(live.has("active-1")).toBe(true);
      expect(live.has("stale-1")).toBe(true);
      expect(live.size).toBe(2);
    });

    it("falls back to returning all existing locks when heldInodes is null", () => {
      const lock1 = path.join(presenceDir, "lock-a.lock");
      const lock2 = path.join(presenceDir, "lock-b.lock");
      fs.writeFileSync(lock1, "");
      fs.writeFileSync(lock2, "");

      const live = getLivePresenceLocks(presenceDir, { heldInodes: null });
      expect(live.size).toBe(2);
      expect(live.has("lock-a")).toBe(true);
      expect(live.has("lock-b")).toBe(true);
    });

    it("returns empty set if directory does not exist", () => {
      const nonExistentDir = path.join(tempDir, "does-not-exist");
      const live = getLivePresenceLocks(nonExistentDir);
      expect(live.size).toBe(0);
    });
  });

  describe("pruneStalePresenceLocks", () => {
    it("safely deletes unheld lock files and preserves held ones", () => {
      const activeLock = path.join(presenceDir, "active-1.lock");
      const staleLock1 = path.join(presenceDir, "stale-1.lock");
      const staleLock2 = path.join(presenceDir, "stale-2.lock");
      fs.writeFileSync(activeLock, "");
      fs.writeFileSync(staleLock1, "");
      fs.writeFileSync(staleLock2, "");

      const activeStat = fs.statSync(activeLock);
      const heldInodes = new Set([activeStat.ino]);

      const result = pruneStalePresenceLocks(presenceDir, { heldInodes });
      expect(result.pruned).toEqual(
        expect.arrayContaining(["stale-1", "stale-2"]),
      );
      expect(result.active).toEqual(["active-1"]);
      expect(result.total).toBe(3);
      expect(fs.existsSync(activeLock)).toBe(true);
      expect(fs.existsSync(staleLock1)).toBe(false);
      expect(fs.existsSync(staleLock2)).toBe(false);
    });

    it("supports dryRun mode without deleting files", () => {
      const activeLock = path.join(presenceDir, "active-1.lock");
      const staleLock = path.join(presenceDir, "stale-1.lock");
      fs.writeFileSync(activeLock, "");
      fs.writeFileSync(staleLock, "");

      const activeStat = fs.statSync(activeLock);
      const heldInodes = new Set([activeStat.ino]);

      const result = pruneStalePresenceLocks(presenceDir, {
        heldInodes,
        dryRun: true,
      });
      expect(result.pruned).toEqual(["stale-1"]);
      expect(result.active).toEqual(["active-1"]);
      expect(fs.existsSync(activeLock)).toBe(true);
      expect(fs.existsSync(staleLock)).toBe(true);
    });

    it("does not prune any files if heldInodes is null (failsafe)", () => {
      const lock1 = path.join(presenceDir, "lock-1.lock");
      const lock2 = path.join(presenceDir, "lock-2.lock");
      fs.writeFileSync(lock1, "");
      fs.writeFileSync(lock2, "");

      const result = pruneStalePresenceLocks(presenceDir, { heldInodes: null });
      expect(result.pruned).toHaveLength(0);
      expect(result.active).toEqual(
        expect.arrayContaining(["lock-1", "lock-2"]),
      );
      expect(fs.existsSync(lock1)).toBe(true);
      expect(fs.existsSync(lock2)).toBe(true);
    });
  });
});
