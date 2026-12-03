import { describe, it, expect, beforeEach, afterEach } from "vitest";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import {
  scanDiskConversations,
  auditConversations,
  getActiveLocks,
  getOrphanedConversations,
} from "../../src/services/discoveryService.js";
import { createConnection } from "../../src/db/connection.js";
import { getAntigravityPaths } from "../../src/config/paths.js";

describe("Discovery & Storage Reconciliation Service (server/src/services/discoveryService.js)", () => {
  const tempRoot = path.join(os.tmpdir(), `agy-discovery-test-${Date.now()}`);
  const paths = getAntigravityPaths(tempRoot);
  let testDb;

  beforeEach(() => {
    // Scaffold test mock directories
    fs.mkdirSync(paths.cli.conversationsDir, { recursive: true });
    fs.mkdirSync(paths.cli.brainDir, { recursive: true });
    fs.mkdirSync(paths.cli.presenceDir, { recursive: true });
    fs.mkdirSync(paths.ide.conversationsDir, { recursive: true });
    fs.mkdirSync(paths.ide.brainDir, { recursive: true });

    // Seed test SQLite database
    testDb = createConnection({
      path: paths.cli.summariesDb,
      readonly: false,
      driver: "node:sqlite",
    });
    testDb.exec(`
      CREATE TABLE conversation_summaries (
        conversation_id TEXT PRIMARY KEY,
        title TEXT,
        step_count INTEGER,
        last_modified_time TEXT,
        workspace_uris TEXT,
        app_data_dir TEXT
      );
      INSERT INTO conversation_summaries VALUES 
        ('conv-synced-1', 'Synced Conversation', 10, '2026-11-13T00:00:00Z', '[]', 'antigravity-cli'),
        ('conv-missing-disk', 'Missing on Disk', 5, '2026-11-13T00:00:00Z', '[]', 'antigravity-cli');
    `);

    // Scaffold physical files on disk
    // 1. Synced session
    fs.writeFileSync(
      path.join(paths.cli.conversationsDir, "conv-synced-1.db"),
      "",
    );
    fs.mkdirSync(path.join(paths.cli.brainDir, "conv-synced-1"), {
      recursive: true,
    });

    // 2. Orphaned session on disk (NOT in SQLite)
    fs.writeFileSync(
      path.join(paths.cli.conversationsDir, "conv-orphan-cli.db"),
      "",
    );
    fs.mkdirSync(path.join(paths.ide.brainDir, "conv-orphan-ide"), {
      recursive: true,
    });

    // 3. Active presence lock
    fs.writeFileSync(
      path.join(paths.cli.presenceDir, "conv-synced-1.lock"),
      "",
    );
  });

  afterEach(() => {
    if (testDb) testDb.close();
    if (fs.existsSync(tempRoot)) {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it("should scan physical disk directories and catalog all sessions", async () => {
    const diskMap = await scanDiskConversations({
      rootDir: tempRoot,
      verifyLive: false,
    });

    expect(diskMap.has("conv-synced-1")).toBe(true);
    expect(diskMap.get("conv-synced-1").hasDbFile).toBe(true);
    expect(diskMap.get("conv-synced-1").hasBrainDir).toBe(true);
    expect(diskMap.get("conv-synced-1").hasPresenceLock).toBe(true);

    expect(diskMap.has("conv-orphan-cli")).toBe(true);
    expect(diskMap.has("conv-orphan-ide")).toBe(true);
    expect(diskMap.get("conv-orphan-ide").source).toBe("antigravity");
  });

  it("should list active presence locks correctly", async () => {
    const locks = await getActiveLocks({
      rootDir: tempRoot,
      verifyLive: false,
    });
    expect(locks).toEqual(["conv-synced-1"]);
  });

  it("should perform complete audit reconciling SQLite against disk", async () => {
    const audit = await auditConversations({
      rootDir: tempRoot,
      dbInstance: testDb,
      verifyLive: false,
    });

    expect(audit.summary.totalIndexedInDb).toBe(2);
    expect(audit.summary.totalUniqueOnDisk).toBe(3);
    expect(audit.summary.syncedCount).toBe(1);
    expect(audit.summary.orphanedCount).toBe(2);
    expect(audit.summary.missingCount).toBe(1);
    expect(audit.summary.activeLocksCount).toBe(1);

    // Verify orphaned detection
    const orphanIds = audit.orphanedOnDisk.map((o) => o.conversationId);
    expect(orphanIds).toContain("conv-orphan-cli");
    expect(orphanIds).toContain("conv-orphan-ide");

    // Verify missing on disk detection
    expect(audit.missingOnDisk[0].conversationId).toBe("conv-missing-disk");
  });

  it("should return orphaned conversations via helper", async () => {
    const orphans = await getOrphanedConversations({
      rootDir: tempRoot,
      dbInstance: testDb,
    });
    expect(orphans).toHaveLength(2);
  });

  it("should audit and distinguish active vs stale presence locks", async () => {
    const staleLock = path.join(paths.cli.presenceDir, "conv-stale-1.lock");
    fs.writeFileSync(staleLock, "");

    const syncedLockStat = fs.statSync(
      path.join(paths.cli.presenceDir, "conv-synced-1.lock"),
    );
    const heldInodes = new Set([syncedLockStat.ino]);

    const audit = await auditConversations({
      rootDir: tempRoot,
      dbInstance: testDb,
      verifyLive: true,
      heldInodes,
    });

    expect(audit.summary.activeLocksCount).toBe(1);
    expect(audit.summary.staleLocksCount).toBe(1);
    expect(audit.activeLocks).toEqual(["conv-synced-1"]);
    expect(audit.staleLocks).toEqual(["conv-stale-1"]);
  });

  it("scans both .db and .pb trajectory files plus annotations and implicit buffers across CLI and IDE", async () => {
    fs.writeFileSync(
      path.join(paths.ide.conversationsDir, "conv-ide-pb-only.pb"),
      "pb-bytes",
    );
    fs.mkdirSync(paths.ide.annotationsDir, { recursive: true });
    fs.writeFileSync(
      path.join(paths.ide.annotationsDir, "conv-ide-pb-only.pbtxt"),
      'title: "IDE PB Chat"',
    );
    fs.mkdirSync(paths.cli.implicitDir, { recursive: true });
    fs.writeFileSync(
      path.join(paths.cli.implicitDir, "conv-synced-1.pb"),
      "implicit-bytes",
    );

    const diskMap = await scanDiskConversations({
      rootDir: tempRoot,
      verifyLive: false,
    });

    const idePb = diskMap.get("conv-ide-pb-only");
    expect(idePb).toBeDefined();
    expect(idePb.source).toBe("antigravity");
    expect(idePb.hasPbFile).toBe(true);
    expect(idePb.hasDbFile).toBe(false);
    expect(idePb.hasAnnotations).toBe(true);

    expect(diskMap.get("conv-synced-1").hasImplicit).toBe(true);

    const audit = await auditConversations({
      rootDir: tempRoot,
      dbInstance: testDb,
      verifyLive: false,
    });
    const orphanIds = audit.orphanedOnDisk.map((o) => o.conversationId);
    expect(orphanIds).toContain("conv-ide-pb-only");
  });
});
