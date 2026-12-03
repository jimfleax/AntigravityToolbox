import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import * as tar from "tar";
import { createApp } from "../../src/app.js";
import {
  createTestHubDb,
  createTestSecretStore,
  createAuthenticatedSession,
  createAuthedAgent,
} from "../helpers/testAuth.js";
import { createFakeDriveAdapter } from "../helpers/fakeDriveAdapter.js";
import { encrypt, decryptFileAes256Gcm } from "../../src/utils/crypto.js";
import { computeDeterministicContentSha256 } from "../../src/services/drive/bundlePackager.js";
import {
  isBackupScheduleDue,
  runScheduledBackupsOnce,
} from "../../src/services/drive/backupScheduler.js";
import { verifySnapshot } from "../../src/services/drive/backupEngine.js";

function createRichFixtureGeminiRoot(tmpRoot) {
  const cliDir = path.join(tmpRoot, "antigravity-cli");
  const ideDir = path.join(tmpRoot, "antigravity");
  fs.mkdirSync(path.join(cliDir, "conversations"), { recursive: true });
  fs.mkdirSync(
    path.join(cliDir, "brain", "chat-root", ".system_generated", "logs"),
    { recursive: true },
  );
  fs.mkdirSync(path.join(cliDir, "brain", "chat-root", "artifacts"), {
    recursive: true,
  });
  fs.mkdirSync(path.join(cliDir, "brain", "chat-root", "scratch"), {
    recursive: true,
  });
  fs.mkdirSync(path.join(cliDir, "annotations"), { recursive: true });
  fs.mkdirSync(path.join(cliDir, "implicit"), { recursive: true });
  fs.mkdirSync(path.join(cliDir, "presence"), { recursive: true });
  fs.mkdirSync(path.join(cliDir, "builtin", "skills", "internal-skill"), {
    recursive: true,
  });
  fs.mkdirSync(path.join(ideDir, "conversations"), { recursive: true });
  fs.mkdirSync(path.join(ideDir, "brain", "chat-ide"), { recursive: true });
  fs.mkdirSync(path.join(tmpRoot, "config", "skills", "user-skill"), {
    recursive: true,
  });

  // projects.json
  fs.writeFileSync(
    path.join(tmpRoot, "projects.json"),
    JSON.stringify({
      projects: {
        "/abs/proj-alpha": "proj-alpha",
        "/abs/proj-unused": "proj-unused",
      },
    }),
  );

  // Summaries DB
  const summariesPath = path.join(cliDir, "conversation_summaries.db");
  const sdb = new Database(summariesPath);
  sdb.exec(`
    CREATE TABLE conversation_summaries (
      conversation_id text PRIMARY KEY, title text NOT NULL DEFAULT "", preview text NOT NULL DEFAULT "",
      step_count integer NOT NULL DEFAULT 0, last_modified_time datetime NOT NULL, workspace_uris text NOT NULL,
      status text NOT NULL DEFAULT "", source text NOT NULL DEFAULT "", project_id text NOT NULL DEFAULT "",
      agent_name text NOT NULL DEFAULT "", parent_conversation_id text NOT NULL DEFAULT "",
      nesting_depth integer NOT NULL DEFAULT 0, battle_id text NOT NULL DEFAULT "",
      winning_conversation_id text NOT NULL DEFAULT "", not_fully_idle numeric NOT NULL DEFAULT false,
      killed numeric NOT NULL DEFAULT false, last_user_input_time datetime NOT NULL,
      last_user_input_step_index integer NOT NULL DEFAULT -1, app_data_dir text NOT NULL DEFAULT "",
      raw_summary BLOB, group_id TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE conversation_parents (conversation_id TEXT PRIMARY KEY, parent_id TEXT NOT NULL) WITHOUT ROWID;
    CREATE VIRTUAL TABLE conversations_fts USING fts5(
      conversation_id UNINDEXED, chunk_index UNINDEXED, chunk_first_step UNINDEXED, chunk_last_step UNINDEXED,
      last_modified_time UNINDEXED, step_count UNINDEXED, last_step_created_at UNINDEXED, archived UNINDEXED,
      user_step_byte_offsets UNINDEXED, agent_step_byte_offsets UNINDEXED,
      title, workspace, project, user_body, agent_body
    );
  `);

  const rawBlob = Buffer.from([
    0x0a, 0x05, 0x68, 0x65, 0x6c, 0x6c, 0x6f, 0x00, 0xff,
  ]);
  const insertSum = sdb.prepare(`
    INSERT INTO conversation_summaries (
      conversation_id, title, preview, step_count, last_modified_time, workspace_uris,
      parent_conversation_id, nesting_depth, last_user_input_time, app_data_dir, raw_summary
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertSum.run(
    "chat-root",
    "Root Chat",
    "Hello",
    10,
    "2026-11-29T01:00:00.000Z",
    '["file:///abs/proj-alpha"]',
    "",
    0,
    "2026-11-29T00:59:00.000Z",
    "antigravity-cli",
    rawBlob,
  );
  insertSum.run(
    "chat-child",
    "Child Subagent",
    "Child",
    5,
    "2026-11-29T01:01:00.000Z",
    '["file:///abs/proj-alpha"]',
    "chat-root",
    1,
    "2026-11-29T01:00:00.000Z",
    "antigravity-cli",
    null,
  );
  insertSum.run(
    "chat-grandchild",
    "Grandchild Subagent",
    "Grand",
    2,
    "2026-11-29T01:02:00.000Z",
    '["file:///abs/proj-alpha"]',
    "chat-child",
    2,
    "2026-11-29T01:01:00.000Z",
    "antigravity-cli",
    null,
  );
  insertSum.run(
    "chat-ide",
    "IDE Chat",
    "IDE",
    3,
    "2026-11-29T01:03:00.000Z",
    '["file:///abs/proj-alpha"]',
    "",
    0,
    "2026-11-29T01:02:00.000Z",
    "antigravity",
    null,
  );

  // Cycle A <-> B
  insertSum.run(
    "chat-cycle-a",
    "Cycle A",
    "A",
    1,
    "2026-11-29T01:04:00.000Z",
    "[]",
    "chat-cycle-b",
    1,
    "2026-11-29T01:04:00.000Z",
    "antigravity-cli",
    null,
  );
  insertSum.run(
    "chat-cycle-b",
    "Cycle B",
    "B",
    1,
    "2026-11-29T01:04:00.000Z",
    "[]",
    "chat-cycle-a",
    1,
    "2026-11-29T01:04:00.000Z",
    "antigravity-cli",
    null,
  );

  sdb
    .prepare(
      "INSERT INTO conversation_parents (conversation_id, parent_id) VALUES (?, ?)",
    )
    .run("chat-child", "chat-root");
  sdb
    .prepare(
      `
    INSERT INTO conversations_fts (
      conversation_id, chunk_index, chunk_first_step, chunk_last_step, last_modified_time,
      step_count, last_step_created_at, archived, user_step_byte_offsets, agent_step_byte_offsets,
      title, workspace, project, user_body, agent_body
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
    )
    .run(
      "chat-root",
      0,
      0,
      5,
      "2026-11-29T01:00:00.000Z",
      10,
      "2026-11-29T01:00:00.000Z",
      0,
      Buffer.from([1, 2, 3]),
      Buffer.from([4, 5]),
      "Root Chat",
      "/abs/proj-alpha",
      "proj-alpha",
      "hi",
      "hello",
    );
  sdb.close();

  // CLI <id>.db with uncheckpointed WAL row!
  const chatDbPath = path.join(cliDir, "conversations", "chat-root.db");
  const cdb = new Database(chatDbPath);
  cdb.pragma("journal_mode = WAL");
  cdb.exec(
    "CREATE TABLE steps (id INTEGER PRIMARY KEY, text TEXT); INSERT INTO steps (text) VALUES ('initial-step');",
  );
  // Open a second handle or insert without checkpointing so WAL has uncheckpointed data
  cdb.exec("INSERT INTO steps (text) VALUES ('uncheckpointed-wal-step');");

  // Also create raw .db-wal / .db-shm / presence lock files that MUST be excluded
  fs.writeFileSync(path.join(cliDir, "presence", "chat-root.lock"), "12345");

  // Sibling files for chat-root
  fs.writeFileSync(
    path.join(cliDir, "annotations", "chat-root.pbtxt"),
    'annotation: "note"',
  );
  fs.writeFileSync(
    path.join(cliDir, "implicit", "chat-root.pb"),
    Buffer.from([1, 2, 3, 4]),
  );
  fs.writeFileSync(
    path.join(
      cliDir,
      "brain",
      "chat-root",
      ".system_generated",
      "logs",
      "transcript_full.jsonl",
    ),
    '{"type":"USER_INPUT"}\n',
  );
  fs.writeFileSync(
    path.join(cliDir, "brain", "chat-root", "artifacts", "plan.md"),
    "# Plan\nDetails",
  );
  fs.writeFileSync(
    path.join(
      cliDir,
      "brain",
      "chat-root",
      "artifacts",
      "plan.md.metadata.json",
    ),
    JSON.stringify({ title: "Plan" }),
  );
  fs.writeFileSync(
    path.join(cliDir, "brain", "chat-root", "scratch", "note.txt"),
    "scratch",
  );

  // IDE .pb
  fs.writeFileSync(
    path.join(ideDir, "conversations", "chat-ide.pb"),
    Buffer.from([9, 8, 7]),
  );

  // Skills (user skill + builtin skill + escaping symlink)
  const secretOutside = path.join(tmpRoot, "outside-secret.txt");
  fs.writeFileSync(secretOutside, "TOP_SECRET_DO_NOT_BUNDLE");
  fs.writeFileSync(
    path.join(cliDir, "builtin", "skills", "internal-skill", "SKILL.md"),
    "---\nname: internal-skill\n---\n",
  );
  fs.writeFileSync(
    path.join(tmpRoot, "config", "skills", "user-skill", "SKILL.md"),
    "---\nname: user-skill\ndescription: My user skill\n---\nBody",
  );
  fs.symlinkSync(
    secretOutside,
    path.join(tmpRoot, "config", "skills", "user-skill", "escape-link.txt"),
  );
  fs.symlinkSync(
    secretOutside,
    path.join(cliDir, "brain", "chat-root", "scratch", "escape-brain-link.txt"),
  );

  return {
    cdb, // keep open so WAL stays uncheckpointed during backup!
    rawBlob,
    secretOutside,
  };
}

async function waitForJobTerminal(agent, jobId) {
  for (let i = 0; i < 60; i += 1) {
    const res = await agent.get(`/api/sync/jobs/${jobId}`);
    if (["completed", "failed", "cancelled"].includes(res.body.status)) {
      return res.body;
    }
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`Timed out waiting for job ${jobId}`);
}

describe("Phase 3 Backup Engine, Packager, Sync Routes & Scheduler", () => {
  let tmpRoot;
  let extractRoot;
  let hubDb;
  let secretStore;
  let fakeDrive;
  let app;
  let fixture;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-backup-root-"));
    extractRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-backup-extract-"));
    fixture = createRichFixtureGeminiRoot(tmpRoot);
    hubDb = createTestHubDb();
    secretStore = createTestSecretStore();
    fakeDrive = createFakeDriveAdapter();
    app = createApp({
      rootDir: tmpRoot,
      hubDb,
      secretStore,
      driveAdapter: fakeDrive,
    });
  });

  afterEach(() => {
    try {
      fixture.cdb.close();
    } catch {}
    try {
      hubDb.close();
    } catch {}
    fs.rmSync(tmpRoot, { recursive: true, force: true });
    fs.rmSync(extractRoot, { recursive: true, force: true });
  });

  it("captures lossless chat bundle (WAL SQLite, BLOB, FTS5, IDE .pb, brain/, exclusions, symlinks) & respects subagent closure + cycle guard", async () => {
    const auth = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-backup-1",
      driveRefreshTokenEnc: encrypt("rt-backup", secretStore.getMasterKey()),
    });
    const agent = createAuthedAgent(app, auth);

    // 1. Inventory excludes builtin/skills/
    const inv = await agent.get("/api/sync/inventory");
    expect(inv.status).toBe(200);
    expect(inv.body.skills.map((s) => s.slug)).toEqual(["user-skill"]);
    expect(inv.body.chats.length).toBeGreaterThanOrEqual(4);
    expect(inv.body.artifacts.length).toBeGreaterThanOrEqual(1);

    // 2. Selected backup with includeSubagents: true on chat-root -> captures chat-root, chat-child, chat-grandchild
    const startRes = await agent.post("/api/backups").send({
      selectionMode: "selected",
      chatIds: ["chat-root"],
      includeSubagents: true,
    });
    expect(startRes.status).toBe(202);
    expect(startRes.body.jobId).toBeTruthy();

    const job = await waitForJobTerminal(agent, startRes.body.jobId);
    expect(job.status).toBe("completed");
    expect(
      job.result.manifest.items
        .filter((i) => i.entityType === "chat")
        .map((i) => i.conversationId)
        .sort(),
    ).toEqual(["chat-child", "chat-grandchild", "chat-root"]);

    // Extract chat-root bundle and verify lossless contents + exclusions
    const rootItem = job.result.manifest.items.find(
      (i) => i.conversationId === "chat-root",
    );
    const tgzPath = path.join(extractRoot, "chat-root.tar.gz");
    const stream = await fakeDrive.downloadStream(
      auth.ownerId,
      rootItem.driveFileId,
    );
    await new Promise((resolve, reject) => {
      const ws = fs.createWriteStream(tgzPath);
      stream.pipe(ws);
      ws.on("finish", resolve);
      ws.on("error", reject);
    });

    const chatOut = path.join(extractRoot, "chat-root-extracted");
    fs.mkdirSync(chatOut, { recursive: true });
    await tar.extract({ file: tgzPath, cwd: chatOut });

    // Verify uncheckpointed WAL row is present in trajectory.db!
    const restoredChatDb = new Database(path.join(chatOut, "trajectory.db"), {
      readonly: true,
    });
    const rows = restoredChatDb
      .prepare("SELECT text FROM steps ORDER BY id")
      .all();
    restoredChatDb.close();
    expect(rows.map((r) => r.text)).toEqual([
      "initial-step",
      "uncheckpointed-wal-step",
    ]);

    // Verify raw_summary.bin exact BLOB
    expect(fs.readFileSync(path.join(chatOut, "raw_summary.bin"))).toEqual(
      fixture.rawBlob,
    );

    // Verify FTS chunks base64 offsets
    const ftsChunks = JSON.parse(
      fs.readFileSync(path.join(chatOut, "fts_chunks.json"), "utf8"),
    );
    expect(ftsChunks).toHaveLength(1);
    expect(Buffer.from(ftsChunks[0].user_step_byte_offsets, "base64")).toEqual(
      Buffer.from([1, 2, 3]),
    );

    // Verify annotations, implicit, project_refs subset, symlinks.json, and NO escaping secret
    expect(
      fs.readFileSync(path.join(chatOut, "annotations.pbtxt"), "utf8"),
    ).toContain("note");
    expect(fs.existsSync(path.join(chatOut, "implicit.pb"))).toBe(true);
    const projRefs = JSON.parse(
      fs.readFileSync(path.join(chatOut, "project_refs.json"), "utf8"),
    );
    expect(Object.keys(projRefs.projects)).toEqual(["/abs/proj-alpha"]);

    const symlinks = JSON.parse(
      fs.readFileSync(path.join(chatOut, "symlinks.json"), "utf8"),
    );
    expect(
      symlinks.some(
        (s) =>
          s.relativePath.includes("escape-brain-link.txt") &&
          s.isInsideRoot === false,
      ),
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(chatOut, "brain", "scratch", "escape-brain-link.txt"),
      ),
    ).toBe(false);
    expect(fs.existsSync(path.join(chatOut, "chat-root.lock"))).toBe(false);

    // 3. Cycle A <-> B terminates cleanly
    const cycleRes = await agent.post("/api/backups").send({
      selectionMode: "selected",
      chatIds: ["chat-cycle-a"],
      includeSubagents: true,
    });
    expect(cycleRes.status).toBe(202);
    const cycleJob = await waitForJobTerminal(agent, cycleRes.body.jobId);
    expect(cycleJob.status).toBe("completed");
    expect(
      cycleJob.result.manifest.items.map((i) => i.conversationId).sort(),
    ).toEqual(["chat-cycle-a", "chat-cycle-b"]);

    // 4. includeSubagents: false excludes child
    const noSubRes = await agent.post("/api/backups").send({
      selectionMode: "selected",
      chatIds: ["chat-root"],
      includeSubagents: false,
    });
    const noSubJob = await waitForJobTerminal(agent, noSubRes.body.jobId);
    expect(noSubJob.result.manifest.items.map((i) => i.conversationId)).toEqual(
      ["chat-root"],
    );
  });

  it("produces deterministic contentSha256 across mtime changes, deduplicates 2nd backup, and invalidates trashed remote cache", async () => {
    const skillDir = path.join(tmpRoot, "config", "skills", "user-skill");
    const h1 = computeDeterministicContentSha256(skillDir, {
      slug: "user-skill",
    });
    const future = new Date(Date.now() + 60_000);
    fs.utimesSync(path.join(skillDir, "SKILL.md"), future, future);
    const h2 = computeDeterministicContentSha256(skillDir, {
      slug: "user-skill",
    });
    expect(h1).toBe(h2);

    const auth = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-dedup-1",
      driveRefreshTokenEnc: encrypt("rt-dedup", secretStore.getMasterKey()),
    });
    const agent = createAuthedAgent(app, auth);

    const b1 = await agent.post("/api/backups").send({
      selectionMode: "selected",
      skillKeys: ["config-skills:user-skill"],
    });
    const j1 = await waitForJobTerminal(agent, b1.body.jobId);
    expect(j1.status).toBe("completed");
    expect(j1.result.manifest.totals.uploadedBundles).toBe(1);
    expect(j1.result.manifest.totals.reusedBundles).toBe(0);

    // 2nd identical backup reuses 100%
    const b2 = await agent.post("/api/backups").send({
      selectionMode: "selected",
      skillKeys: ["config-skills:user-skill"],
    });
    const j2 = await waitForJobTerminal(agent, b2.body.jobId);
    expect(j2.status).toBe("completed");
    expect(j2.result.manifest.totals.uploadedBundles).toBe(0);
    expect(j2.result.manifest.totals.reusedBundles).toBe(1);

    // Trash remote bundle -> 3rd backup invalidates cache and re-uploads
    const driveFileId = j2.result.manifest.items[0].driveFileId;
    fakeDrive.trashFile(driveFileId);

    const b3 = await agent.post("/api/backups").send({
      selectionMode: "selected",
      skillKeys: ["config-skills:user-skill"],
    });
    const j3 = await waitForJobTerminal(agent, b3.body.jobId);
    expect(j3.status).toBe("completed");
    expect(j3.result.manifest.totals.uploadedBundles).toBe(1);
    expect(j3.result.manifest.totals.reusedBundles).toBe(0);
    expect(j3.result.manifest.items[0].driveFileId).not.toBe(driveFileId);
  });

  it("encrypts bundles with AES-256-GCM canary, rejects wrong passphrase, detects tamper, and invalidates cache on passphrase rotation", async () => {
    const auth = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-enc-1",
      driveRefreshTokenEnc: encrypt("rt-enc", secretStore.getMasterKey()),
    });
    const agent = createAuthedAgent(app, auth);

    const cfgPatch = await agent.patch("/api/sync/config").send({
      encryptionEnabled: true,
      passphrase: "correct-horse-battery-staple",
      rememberPassphrase: true,
    });
    expect(cfgPatch.status).toBe(200);
    expect(cfgPatch.body.encryptionEnabled).toBe(true);
    expect(cfgPatch.body.hasEncryptionCanary).toBe(true);
    expect(cfgPatch.body.hasRememberedPassphrase).toBe(true);
    expect(cfgPatch.body.encryption_key_check).toBeUndefined();
    expect(cfgPatch.body.remember_passphrase_enc).toBeUndefined();

    // Wrong passphrase fails fast with 400 INVALID_PASSPHRASE
    const badStart = await agent.post("/api/backups").send({
      selectionMode: "selected",
      skillKeys: ["config-skills:user-skill"],
      passphrase: "wrong-passphrase",
    });
    expect(badStart.status).toBe(400);
    expect(badStart.body.error.code).toBe("INVALID_PASSPHRASE");

    // Correct passphrase succeeds and writes .tar.gz.enc
    const goodStart = await agent.post("/api/backups").send({
      selectionMode: "selected",
      skillKeys: ["config-skills:user-skill"],
      passphrase: "correct-horse-battery-staple",
    });
    expect(goodStart.status).toBe(202);
    const goodJob = await waitForJobTerminal(agent, goodStart.body.jobId);
    expect(goodJob.status).toBe("completed");
    expect(goodJob.result.manifest.encryption.enabled).toBe(true);
    expect(goodJob.result.manifest.encryption.canary).toBeTruthy();

    const encDriveId = goodJob.result.manifest.items[0].driveFileId;
    const encPath = path.join(extractRoot, "bundle.tar.gz.enc");
    const decPath = path.join(extractRoot, "bundle.tar.gz");
    const dl = await fakeDrive.downloadStream(auth.ownerId, encDriveId);
    await new Promise((resolve, reject) => {
      const ws = fs.createWriteStream(encPath);
      dl.pipe(ws);
      ws.on("finish", resolve);
      ws.on("error", reject);
    });

    await decryptFileAes256Gcm(
      encPath,
      decPath,
      "correct-horse-battery-staple",
    );
    expect(fs.statSync(decPath).size).toBeGreaterThan(0);

    // Tamper 1 byte -> decryptFileAes256Gcm must fail
    const buf = fs.readFileSync(encPath);
    buf[buf.length - 1] ^= 0xff;
    const tamperedPath = path.join(extractRoot, "tampered.enc");
    fs.writeFileSync(tamperedPath, buf);
    await expect(
      decryptFileAes256Gcm(
        tamperedPath,
        path.join(extractRoot, "tampered.tar.gz"),
        "correct-horse-battery-staple",
      ),
    ).rejects.toThrow();

    // Passphrase rotation invalidates encrypted cache
    await agent.patch("/api/sync/config").send({
      encryptionEnabled: true,
      passphrase: "new-rotated-passphrase",
    });
    const cacheCount = hubDb.get(
      "SELECT COUNT(*) AS cnt FROM backup_bundle_cache WHERE owner_id = ? AND encrypted = 1",
      auth.ownerId,
    );
    expect(cacheCount.cnt).toBe(0);
  });

  it("ref-counts shared bundles on DELETE /api/sync/snapshots/:snapshotId and verifies snapshot integrity", async () => {
    const auth = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-gc-1",
      driveRefreshTokenEnc: encrypt("rt-gc", secretStore.getMasterKey()),
    });
    const agent = createAuthedAgent(app, auth);

    // Snapshot 1: chat-ide + user-skill
    const s1Res = await agent.post("/api/backups").send({
      selectionMode: "selected",
      chatIds: ["chat-ide"],
      skillKeys: ["config-skills:user-skill"],
    });
    const s1Job = await waitForJobTerminal(agent, s1Res.body.jobId);
    const snap1Id = s1Job.result.snapshotId;

    // Snapshot 2: only user-skill (shares user-skill bundle with Snapshot 1!)
    const s2Res = await agent.post("/api/backups").send({
      selectionMode: "selected",
      skillKeys: ["config-skills:user-skill"],
    });
    const s2Job = await waitForJobTerminal(agent, s2Res.body.jobId);
    const snap2Id = s2Job.result.snapshotId;

    const sharedSkillFileId = s1Job.result.manifest.items.find(
      (i) => i.entityType === "skill",
    ).driveFileId;
    const uniqueChatFileId = s1Job.result.manifest.items.find(
      (i) => i.entityType === "chat",
    ).driveFileId;

    // Verify Snapshot 1
    const v1 = await agent
      .post(`/api/sync/snapshots/${snap1Id}/verify`)
      .send({});
    expect(v1.status).toBe(200);
    expect(v1.body.verified).toBe(true);

    // Delete Snapshot 1 -> uniqueChatFileId deleted, sharedSkillFileId preserved!
    const del1 = await agent.delete(`/api/sync/snapshots/${snap1Id}`);
    expect(del1.status).toBe(200);
    expect(del1.body.deletedBundleCount).toBe(1);
    expect(del1.body.preservedSharedBundleCount).toBe(1);
    expect(
      await fakeDrive.verifyFileExists(auth.ownerId, uniqueChatFileId),
    ).toBe(false);
    expect(
      await fakeDrive.verifyFileExists(auth.ownerId, sharedSkillFileId),
    ).toBe(true);

    // Verify Snapshot 2 still intact, then corrupt size and re-verify
    const v2 = await agent
      .post(`/api/sync/snapshots/${snap2Id}/verify`)
      .send({});
    expect(v2.body.verified).toBe(true);
    fakeDrive.corruptFile(sharedSkillFileId, 999999);
    const v2Corrupt = await agent
      .post(`/api/sync/snapshots/${snap2Id}/verify`)
      .send({});
    expect(v2Corrupt.body.verified).toBe(false);
    expect(v2Corrupt.body.mismatched).toHaveLength(1);
  });

  it("validates payloads, streams SSE progress, supports cancel without uploading manifest, and runs backupScheduler when due", async () => {
    const auth = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-api-1",
      driveRefreshTokenEnc: encrypt("rt-api", secretStore.getMasterKey()),
    });
    const agent = createAuthedAgent(app, auth);

    // Validation errors
    const badMode = await agent
      .post("/api/backups")
      .send({ selectionMode: "invalid" });
    expect(badMode.status).toBe(400);
    expect(badMode.body.error.code).toBe("VALIDATION_ERROR");

    const hugeArr = Array.from({ length: 10001 }, (_, i) => `id-${i}`);
    const tooMany = await agent
      .post("/api/backups")
      .send({ selectionMode: "selected", chatIds: hugeArr });
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.error.code).toBe("VALIDATION_ERROR");

    // Cancel flow: pause/slow fakeDrive slightly or cancel immediately
    fakeDrive.setUploadDelayMs(40);
    const startCancel = await agent.post("/api/backups").send({
      selectionMode: "all",
      includeSubagents: true,
    });
    expect(startCancel.status).toBe(202);
    const cancelRes = await agent
      .post(`/api/sync/jobs/${startCancel.body.jobId}/cancel`)
      .send({});
    expect(cancelRes.status).toBe(200);
    const cancelledJob = await waitForJobTerminal(
      agent,
      startCancel.body.jobId,
    );
    expect(cancelledJob.status).toBe("cancelled");
    expect(await fakeDrive.listManifests(auth.ownerId)).toHaveLength(0);
    fakeDrive.setUploadDelayMs(0);

    // SSE stream check
    const sseStart = await agent.post("/api/backups").send({
      selectionMode: "selected",
      skillKeys: ["config-skills:user-skill"],
    });
    const sseRes = await agent.get(
      `/api/sync/jobs/${sseStart.body.jobId}/events`,
    );
    expect(sseRes.status).toBe(200);
    expect(sseRes.headers["content-type"]).toContain("text/event-stream");
    expect(sseRes.text).toContain("event: completed");

    // Scheduler due check
    expect(
      isBackupScheduleDue({
        schedule_mode: "daily",
        last_auto_backup_at: null,
      }),
    ).toBe(true);
    expect(
      isBackupScheduleDue({
        schedule_mode: "daily",
        last_auto_backup_at: new Date().toISOString(),
      }),
    ).toBe(false);

    hubDb.run(
      `INSERT INTO sync_configs (owner_id, schedule_mode, include_subagents, encryption_enabled, last_auto_backup_at, updated_at)
       VALUES (?, 'daily', 1, 0, NULL, ?)`,
      auth.ownerId,
      new Date().toISOString(),
    );
    const schedResults = await runScheduledBackupsOnce({
      hubDb,
      secretStore,
      driveAdapter: fakeDrive,
      rootDir: tmpRoot,
    });
    expect(
      schedResults.some(
        (r) => r.ownerId === auth.ownerId && r.status === "completed",
      ),
    ).toBe(true);
  });

  it("rejects escaping skill/SKILL.md symlinks, reads uncheckpointed WAL rows in conversation_summaries.db, resolves projects.json slugs, and backs up entityKey subagent closure & artifacts + GET sync endpoints", async () => {
    const auth = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-hardening-1",
      driveRefreshTokenEnc: encrypt("rt-hard", secretStore.getMasterKey()),
    });
    const agent = createAuthedAgent(app, auth);

    // 1. Escaping symlink skill directory & escaping SKILL.md symlink
    const outsideDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "agy-outside-skill-"),
    );
    try {
      fs.writeFileSync(path.join(outsideDir, "secret.txt"), "TOP_SECRET");
      fs.writeFileSync(
        path.join(outsideDir, "SKILL.md"),
        "---\nname: Leaked Skill\ndescription: Leaked\n---\n",
      );
      fs.symlinkSync(
        outsideDir,
        path.join(tmpRoot, "config", "skills", "escaping-skill"),
      );

      // Also create a valid skill whose SKILL.md is an escaping symlink
      const validWithBadMd = path.join(
        tmpRoot,
        "config",
        "skills",
        "bad-md-skill",
      );
      fs.mkdirSync(validWithBadMd, { recursive: true });
      fs.writeFileSync(
        path.join(validWithBadMd, "index.js"),
        "export default 1;",
      );
      fs.symlinkSync(
        path.join(outsideDir, "SKILL.md"),
        path.join(validWithBadMd, "SKILL.md"),
      );

      // 2. Uncheckpointed WAL row in conversation_summaries.db with workspace starting with 'subagent-'
      const summariesPath = path.join(
        tmpRoot,
        "antigravity-cli",
        "conversation_summaries.db",
      );
      const liveWriter = new Database(summariesPath);
      liveWriter.pragma("journal_mode = WAL");
      liveWriter.pragma("wal_autocheckpoint = 0");
      const wsDir = "/tmp/subagent-ws-test";
      fs.writeFileSync(
        path.join(tmpRoot, "projects.json"),
        JSON.stringify({
          projects: {
            [wsDir]: "custom-subagent-slug",
            "/abs/proj-alpha": "proj-alpha",
          },
        }),
      );
      liveWriter
        .prepare(
          `
        INSERT INTO conversation_summaries (
          conversation_id, app_data_dir, title, parent_conversation_id, nesting_depth, step_count, last_modified_time, last_user_input_time, workspace_uris
        ) VALUES (?, 'antigravity-cli', 'WAL Summary Chat', '', 0, 2, ?, ?, ?)
      `,
        )
        .run(
          "chat-wal-summary",
          new Date().toISOString(),
          new Date().toISOString(),
          JSON.stringify([wsDir]),
        );

      const invRes = await agent.get(
        "/api/sync/inventory?project=custom-subagent-slug",
      );
      expect(invRes.status).toBe(200);
      expect(
        invRes.body.chats.some((c) => c.conversationId === "chat-wal-summary"),
      ).toBe(true);
      expect(invRes.body.skills.some((s) => s.slug === "escaping-skill")).toBe(
        false,
      );
      const badMdSkill = invRes.body.skills.find(
        (s) => s.slug === "bad-md-skill",
      );
      expect(badMdSkill).toBeTruthy();
      expect(badMdSkill.name).toBe("bad-md-skill");
      expect(badMdSkill.description).toBe("");

      const summaryRes = await agent.get("/api/sync/inventory?summaryOnly=1");
      expect(summaryRes.status).toBe(200);
      expect(summaryRes.body.chats).toEqual([]);
      expect(summaryRes.body.artifacts).toEqual([]);
      expect(summaryRes.body.skills).toEqual([]);
      expect(summaryRes.body.summary.chats).toBeGreaterThan(0);
      expect(summaryRes.body.summary.estimatedTotalBytes).toBeGreaterThan(0);

      // 3. entityKey selection with includeSubagents: true + artifactIds + GET /api/sync/config & snapshots
      const artifactItem = invRes.body.artifacts.find(
        (a) =>
          a.conversationId === "chat-root" &&
          a.relativePath === "artifacts/plan.md",
      );
      expect(artifactItem).toBeTruthy();
      expect(artifactItem.projectName).toBe("proj-alpha");

      const selRes = await agent.post("/api/backups").send({
        selectionMode: "selected",
        chatIds: ["antigravity-cli:chat-root"],
        artifactIds: [artifactItem.entityKey],
        includeSubagents: true,
      });
      expect(selRes.status).toBe(202);
      const selJob = await waitForJobTerminal(agent, selRes.body.jobId);
      expect(selJob.status).toBe("completed");

      const backedUpChatIds = selJob.result.manifest.items
        .filter((i) => i.entityType === "chat")
        .map((i) => i.conversationId);
      expect(backedUpChatIds).toContain("chat-root");
      expect(backedUpChatIds).toContain("chat-child");
      expect(backedUpChatIds).toContain("chat-grandchild");

      const backedUpArtifact = selJob.result.manifest.items.find(
        (i) => i.entityType === "artifact",
      );
      expect(backedUpArtifact).toBeTruthy();
      expect(backedUpArtifact.entityKey).toBe(artifactItem.entityKey);

      const artStageDir = path.join(extractRoot, "art-extract");
      fs.mkdirSync(artStageDir, { recursive: true });
      const artTar = path.join(extractRoot, "art.tar.gz");
      const artDl = await fakeDrive.downloadStream(
        auth.ownerId,
        backedUpArtifact.driveFileId,
      );
      await new Promise((resolve, reject) => {
        const ws = fs.createWriteStream(artTar);
        artDl.pipe(ws);
        ws.on("finish", resolve);
        ws.on("error", reject);
      });
      await tar.extract({ file: artTar, cwd: artStageDir });
      expect(fs.existsSync(path.join(artStageDir, "artifact_meta.json"))).toBe(
        true,
      );
      expect(
        fs.existsSync(path.join(artStageDir, "files", "artifacts", "plan.md")),
      ).toBe(true);
      expect(
        fs.existsSync(
          path.join(artStageDir, "files", "artifacts", "plan.md.metadata.json"),
        ),
      ).toBe(true);

      // GET /api/sync/config, GET /api/sync/snapshots, GET /api/sync/snapshots/:snapshotId
      const cfgGet = await agent.get("/api/sync/config");
      expect(cfgGet.status).toBe(200);
      expect(cfgGet.body.scheduleMode).toBe("off");

      const snapsGet = await agent.get("/api/sync/snapshots");
      expect(snapsGet.status).toBe(200);
      expect(
        snapsGet.body.snapshots.some(
          (s) => s.snapshotId === selJob.result.snapshotId,
        ),
      ).toBe(true);

      const snapDetail = await agent.get(
        `/api/sync/snapshots/${selJob.result.snapshotId}`,
      );
      expect(snapDetail.status).toBe(200);
      expect(snapDetail.body.manifest.snapshotId).toBe(
        selJob.result.snapshotId,
      );

      liveWriter.close();
    } finally {
      fs.rmSync(outsideDir, { recursive: true, force: true });
    }
  });

  it("rejects non-string/empty passphrase fallback in POST /api/backups and supports on_launch scheduleMode", async () => {
    const auth = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-pass-val-1",
      driveRefreshTokenEnc: encrypt("rt-pv", secretStore.getMasterKey()),
    });
    const agent = createAuthedAgent(app, auth);

    const patchRes = await agent.patch("/api/sync/config").send({
      scheduleMode: "on_launch",
      encryptionEnabled: true,
      passphrase: "remembered-secret-pass",
      rememberPassphrase: true,
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.scheduleMode).toBe("on_launch");

    const badNumPass = await agent.post("/api/backups").send({
      selectionMode: "selected",
      skillKeys: ["config-skills:user-skill"],
      passphrase: 12345,
    });
    expect(badNumPass.status).toBe(400);
    expect(badNumPass.body.error.code).toBe("VALIDATION_ERROR");

    const emptyPass = await agent.post("/api/backups").send({
      selectionMode: "selected",
      skillKeys: ["config-skills:user-skill"],
      passphrase: "",
    });
    expect(emptyPass.status).toBe(400);
    expect(emptyPass.body.error.code).toBe("VALIDATION_ERROR");

    expect(
      isBackupScheduleDue({ schedule_mode: "on_launch" }, Date.now(), {
        isLaunch: false,
      }),
    ).toBe(false);
    expect(
      isBackupScheduleDue({ schedule_mode: "on_launch" }, Date.now(), {
        isLaunch: true,
      }),
    ).toBe(true);
  });

  it("verifySnapshot batches >10 files via listManagedFiles and falls back to getFileMetadata only for unreturned IDs", async () => {
    const items = Array.from({ length: 15 }, (_, idx) => ({
      entityKey: `chat-${idx}`,
      driveFileId: `file-${idx}`,
      archiveBytes: 100 + idx,
    }));
    const manifestJson = JSON.stringify({ snapshotId: "snap-batch", items });

    let listManagedCalls = 0;
    const getMetaCalls = [];
    const mockDrive = {
      async listManifests() {
        return [
          { id: "manifest-1", appProperties: { snapshotId: "snap-batch" } },
        ];
      },
      async downloadStream() {
        const { Readable } = await import("node:stream");
        return Readable.from([manifestJson]);
      },
      async listManagedFiles() {
        listManagedCalls += 1;
        // Return 13 valid files, 1 size-mismatched (file-13), and omit file-14 (simulating deleted/trashed)
        return items.slice(0, 14).map((item, idx) => ({
          id: item.driveFileId,
          size: idx === 13 ? "999" : String(item.archiveBytes),
          trashed: false,
        }));
      },
      async getFileMetadata(_ownerId, fileId) {
        getMetaCalls.push(fileId);
        return null;
      },
    };

    const res = await verifySnapshot({
      driveAdapter: mockDrive,
      ownerId: "owner-batch",
      snapshotId: "snap-batch",
    });

    expect(listManagedCalls).toBe(1);
    expect(getMetaCalls).toEqual(["file-14"]);
    expect(res).toEqual({
      snapshotId: "snap-batch",
      verified: false,
      totalItems: 15,
      checkedFiles: 15,
      validFiles: 13,
      missing: [{ driveFileId: "file-14", entityKey: "chat-14" }],
      mismatched: [
        {
          driveFileId: "file-13",
          entityKey: "chat-13",
          expectedBytes: 113,
          actualBytes: 999,
        },
      ],
    });
  });
});
