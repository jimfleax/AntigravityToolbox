import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createTestDb } from "../helpers/testDb.js";
import {
  getStorageBreakdown,
  executeStorageCleanup,
  clearStorageCache,
} from "../../src/services/systemService.js";

describe("Storage Service - getStorageBreakdown & executeStorageCleanup", () => {
  let tempDir;
  let testDb;

  beforeEach(() => {
    testDb = createTestDb();
    tempDir = path.join(
      os.tmpdir(),
      `agy-storage-test-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    );
    fs.mkdirSync(tempDir, { recursive: true });
    clearStorageCache();
  });

  afterEach(() => {
    if (testDb && testDb.close) {
      try {
        testDb.close();
      } catch {}
    }
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
    clearStorageCache();
  });

  it("handles completely empty/missing directories without throwing", async () => {
    const breakdown = await getStorageBreakdown(tempDir);
    expect(breakdown).toBeDefined();
    expect(breakdown.total_bytes).toBe(0);
    expect(breakdown.total_formatted).toBe("0 B");
    expect(breakdown.categories).toHaveLength(8);
    for (const cat of breakdown.categories) {
      expect(cat.bytes).toBe(0);
      expect(cat.file_count).toBe(0);
      expect(cat.top_items).toEqual([]);
    }
  });

  it("accurately categorizes files into the 8 buckets", async () => {
    // 1. conversations
    const convDir = path.join(tempDir, "antigravity-cli", "conversations");
    fs.mkdirSync(convDir, { recursive: true });
    fs.writeFileSync(path.join(convDir, "conv1.db"), Buffer.alloc(1000));

    // 2. transcripts_logs (.system_generated and log/)
    const brain1 = path.join(
      tempDir,
      "antigravity-cli",
      "brain",
      "c1",
      ".system_generated",
      "logs",
    );
    fs.mkdirSync(brain1, { recursive: true });
    fs.writeFileSync(path.join(brain1, "transcript.jsonl"), Buffer.alloc(2000));
    const logDir = path.join(tempDir, "antigravity-cli", "log");
    fs.mkdirSync(logDir, { recursive: true });
    fs.writeFileSync(path.join(logDir, "app.log"), Buffer.alloc(500));

    // 3. temp_cache
    const tmpDir = path.join(tempDir, "tmp");
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.writeFileSync(path.join(tmpDir, "cache.bin"), Buffer.alloc(3000));

    // 4. ide_storage
    const ideDir = path.join(tempDir, "antigravity");
    fs.mkdirSync(ideDir, { recursive: true });
    fs.writeFileSync(path.join(ideDir, "session.json"), Buffer.alloc(400));

    // 5. skills_config
    const skillsDir = path.join(tempDir, "skills");
    fs.mkdirSync(skillsDir, { recursive: true });
    fs.writeFileSync(path.join(skillsDir, "skill.md"), Buffer.alloc(600));

    // 6. artifacts
    const artifactDir = path.join(tempDir, "antigravity-cli", "brain", "c1");
    fs.writeFileSync(path.join(artifactDir, "report.md"), Buffer.alloc(700));

    // 7. scratches
    const scratchDir = path.join(
      tempDir,
      "antigravity-cli",
      "brain",
      "c1",
      "scratch",
    );
    fs.mkdirSync(scratchDir, { recursive: true });
    fs.writeFileSync(path.join(scratchDir, "test.js"), Buffer.alloc(800));

    // 8. metadata_dbs
    const metaDb = path.join(
      tempDir,
      "antigravity-cli",
      "conversation_summaries.db",
    );
    fs.writeFileSync(metaDb, Buffer.alloc(1500));

    const breakdown = await getStorageBreakdown(tempDir);
    expect(breakdown.total_bytes).toBe(
      1000 + 2000 + 500 + 3000 + 400 + 600 + 700 + 800 + 1500,
    );

    const catMap = Object.fromEntries(
      breakdown.categories.map((c) => [c.id, c]),
    );
    expect(catMap.conversations.bytes).toBe(1000);
    expect(catMap.transcripts_logs.bytes).toBe(2500);
    expect(catMap.temp_cache.bytes).toBe(3000);
    expect(catMap.ide_storage.bytes).toBe(400);
    expect(catMap.skills_config.bytes).toBe(600);
    expect(catMap.artifacts.bytes).toBe(700);
    expect(catMap.scratches.bytes).toBe(800);
    expect(catMap.metadata_dbs.bytes).toBe(1500);

    expect(catMap.conversations.top_items).toHaveLength(1);
    expect(catMap.conversations.top_items[0].name).toBe("conv1.db");
  });

  it("caches results and bypasses on refresh: true", async () => {
    const tmpDir = path.join(tempDir, "tmp");
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.writeFileSync(path.join(tmpDir, "file1.bin"), Buffer.alloc(1000));

    const first = await getStorageBreakdown(tempDir);
    expect(first.total_bytes).toBe(1000);

    // Add another file without refresh
    fs.writeFileSync(path.join(tmpDir, "file2.bin"), Buffer.alloc(2000));
    const cached = await getStorageBreakdown(tempDir);
    expect(cached.total_bytes).toBe(1000); // from cache

    // With refresh
    const refreshed = await getStorageBreakdown(tempDir, { refresh: true });
    expect(refreshed.total_bytes).toBe(3000);
  });

  it("executeStorageCleanup performs dryRun and live deletions for tmp", async () => {
    const tmpDir = path.join(tempDir, "tmp");
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.writeFileSync(path.join(tmpDir, "t1.txt"), Buffer.alloc(500));
    fs.writeFileSync(path.join(tmpDir, "t2.txt"), Buffer.alloc(500));

    // Dry Run
    const dry = await executeStorageCleanup("tmp", {
      dryRun: true,
      rootDir: tempDir,
    });
    expect(dry.success).toBe(true);
    expect(dry.dryRun).toBe(true);
    expect(dry.files_affected).toBe(2);
    expect(dry.reclaimed_bytes).toBe(1000);
    expect(fs.existsSync(path.join(tmpDir, "t1.txt"))).toBe(true);

    // Live Run
    const live = await executeStorageCleanup("tmp", {
      dryRun: false,
      rootDir: tempDir,
    });
    expect(live.success).toBe(true);
    expect(live.dryRun).toBe(false);
    expect(live.files_affected).toBe(2);
    expect(live.reclaimed_bytes).toBe(1000);
    expect(fs.existsSync(path.join(tmpDir, "t1.txt"))).toBe(false);
  });

  it("executeStorageCleanup purges scratches while preserving scratch dir", async () => {
    const scratchDir = path.join(
      tempDir,
      "antigravity-cli",
      "brain",
      "c1",
      "scratch",
    );
    fs.mkdirSync(scratchDir, { recursive: true });
    fs.writeFileSync(path.join(scratchDir, "s1.tmp"), Buffer.alloc(400));

    const live = await executeStorageCleanup("scratches", {
      dryRun: false,
      rootDir: tempDir,
    });
    expect(live.files_affected).toBe(1);
    expect(live.reclaimed_bytes).toBe(400);
    expect(fs.existsSync(scratchDir)).toBe(true);
    expect(fs.existsSync(path.join(scratchDir, "s1.tmp"))).toBe(false);
  });

  it("executeStorageCleanup rotates/truncates logs", async () => {
    const cliDir = path.join(tempDir, "antigravity-cli");
    const logDir = path.join(cliDir, "log");
    fs.mkdirSync(logDir, { recursive: true });
    fs.writeFileSync(path.join(logDir, "test.log"), Buffer.alloc(600));
    const cliLog = path.join(cliDir, "cli.log");
    fs.writeFileSync(cliLog, Buffer.alloc(400));

    const live = await executeStorageCleanup("logs", {
      dryRun: false,
      rootDir: tempDir,
    });
    expect(live.files_affected).toBe(2);
    expect(live.reclaimed_bytes).toBe(1000);
    expect(fs.existsSync(path.join(logDir, "test.log"))).toBe(false);
    expect(fs.existsSync(cliLog)).toBe(true);
    expect(fs.statSync(cliLog).size).toBe(0);
  });

  it("rejects invalid cleanup target with 400 error", async () => {
    await expect(
      executeStorageCleanup("invalid_target", { rootDir: tempDir }),
    ).rejects.toThrow(/Invalid cleanup target/);
  });

  it("accounts for hub.db, worktrees, proto summary caches, history.jsonl, and marks metadata_dbs non-cleanable", async () => {
    const cliRoot = path.join(tempDir, "antigravity-cli");
    const hubRoot = path.join(tempDir, "antigravity-hub");
    const worktreeDir = path.join(cliRoot, "worktrees", "wt-1");
    fs.mkdirSync(worktreeDir, { recursive: true });
    fs.mkdirSync(hubRoot, { recursive: true });

    fs.writeFileSync(path.join(worktreeDir, "temp.txt"), Buffer.alloc(350));
    fs.writeFileSync(
      path.join(cliRoot, "agyhub_summaries_proto.pb"),
      Buffer.alloc(250),
    );
    fs.writeFileSync(path.join(cliRoot, "history.jsonl"), Buffer.alloc(150));
    fs.writeFileSync(path.join(hubRoot, "hub.db"), Buffer.alloc(450));

    const breakdown = await getStorageBreakdown(tempDir, { refresh: true });
    const catMap = Object.fromEntries(
      breakdown.categories.map((c) => [c.id, c]),
    );

    expect(catMap.temp_cache.bytes).toBe(350);
    expect(catMap.metadata_dbs.bytes).toBe(250 + 150 + 450);
    expect(catMap.metadata_dbs.cleanable).toBe(false);
    expect(breakdown.total_bytes).toBe(350 + 250 + 150 + 450);
  });
});
