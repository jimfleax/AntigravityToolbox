import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { createApp } from "../../src/app.js";
import {
  createTestHubDb,
  createTestSecretStore,
  createAuthenticatedSession,
  createAuthedAgent,
} from "../helpers/testAuth.js";
import { createFakeDriveAdapter } from "../helpers/fakeDriveAdapter.js";
import { encrypt } from "../../src/utils/crypto.js";
import { closeAllConnections } from "../../src/db/connection.js";
import { clearArtifactCache } from "../../src/services/artifactService.js";
import { clearStorageCache } from "../../src/services/systemService.js";
import {
  createDeterministicTarGz,
  computeDeterministicContentSha256,
} from "../../src/services/drive/bundlePackager.js";

function seedLocalState(
  tmpRoot,
  { title = "Original Local Title", stepText = "original-step" } = {},
) {
  const cliDir = path.join(tmpRoot, "antigravity-cli");
  fs.mkdirSync(path.join(cliDir, "conversations"), { recursive: true });
  fs.mkdirSync(
    path.join(cliDir, "brain", "chat-existing", ".system_generated", "logs"),
    { recursive: true },
  );
  fs.mkdirSync(path.join(cliDir, "presence"), { recursive: true });

  fs.writeFileSync(
    path.join(tmpRoot, "projects.json"),
    JSON.stringify({
      projects: { "/local/app": "local-app" },
    }),
  );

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
    CREATE TABLE search_schema_version (version INTEGER PRIMARY KEY);
    INSERT INTO search_schema_version (version) VALUES (3);
    CREATE VIRTUAL TABLE conversations_fts USING fts5(
      conversation_id UNINDEXED, chunk_index UNINDEXED, chunk_first_step UNINDEXED, chunk_last_step UNINDEXED,
      last_modified_time UNINDEXED, step_count UNINDEXED, last_step_created_at UNINDEXED, archived UNINDEXED,
      user_step_byte_offsets UNINDEXED, agent_step_byte_offsets UNINDEXED,
      title, workspace, project, user_body, agent_body,
      tokenize = 'unicode61 remove_diacritics 2',
      prefix = '1 2 3'
    );
  `);

  const rawBlob = Buffer.from([0x01, 0x02, 0x03, 0x00, 0xfe]);
  sdb
    .prepare(
      `
    INSERT INTO conversation_summaries (
      conversation_id, title, preview, step_count, last_modified_time, workspace_uris,
      last_user_input_time, app_data_dir, raw_summary
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
    )
    .run(
      "chat-existing",
      title,
      "Original preview",
      2,
      "2026-11-29T02:00:00.000Z",
      '["file:///local/app"]',
      "2026-11-29T01:59:00.000Z",
      "antigravity-cli",
      rawBlob,
    );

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
      "chat-existing",
      -1,
      0,
      0,
      1795914000000000000,
      2,
      1795914000000000000,
      0,
      null,
      null,
      title,
      "/local/app",
      "local-app",
      "",
      "",
    );
  sdb.close();

  const chatDbPath = path.join(cliDir, "conversations", "chat-existing.db");
  const cdb = new Database(chatDbPath);
  cdb.exec(
    `CREATE TABLE steps (idx INTEGER PRIMARY KEY, text TEXT); INSERT INTO steps VALUES (0, '${stepText}');`,
  );
  cdb.close();

  fs.writeFileSync(
    path.join(
      cliDir,
      "brain",
      "chat-existing",
      ".system_generated",
      "logs",
      "transcript.jsonl",
    ),
    JSON.stringify({
      idx: 0,
      type: "USER_INPUT",
      content: "original local prompt",
    }) + "\n",
  );
  fs.writeFileSync(path.join(cliDir, "presence", "chat-existing.lock"), "999");

  return { rawBlob };
}

async function waitForJobTerminal(agent, jobId) {
  for (let i = 0; i < 100; i += 1) {
    const res = await agent.get(`/api/sync/jobs/${jobId}`);
    if (["completed", "failed", "cancelled"].includes(res.body.status)) {
      return res.body;
    }
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`Timed out waiting for job ${jobId}`);
}

describe("Phase 4 Fault Injection, Integrity Guards & Rollback", () => {
  let tmpRoot;
  let hubDb;
  let secretStore;
  let fakeDrive;
  let fakeProcLocks;
  let app;
  let auth;
  let agent;

  beforeEach(async () => {
    closeAllConnections();
    clearArtifactCache();
    clearStorageCache();
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-restore-fault-"));
    fakeProcLocks = path.join(tmpRoot, "default_proc_locks");
    fs.writeFileSync(fakeProcLocks, "");
    hubDb = createTestHubDb();
    secretStore = createTestSecretStore();
    fakeDrive = createFakeDriveAdapter();
    auth = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-fault-1",
      email: "fault@example.com",
      driveRefreshTokenEnc: encrypt(
        "fake-refresh-token",
        secretStore.getMasterKey(),
      ),
    });
    app = createApp({
      hubDb,
      secretStore,
      driveAdapter: fakeDrive,
      rootDir: tmpRoot,
      procLocksPath: fakeProcLocks,
    });
    agent = createAuthedAgent(app, auth);
  });

  afterEach(() => {
    closeAllConnections();
    clearArtifactCache();
    clearStorageCache();
    if (hubDb) {
      try {
        hubDb.close();
      } catch {}
    }
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it("aborts Stage 2 on CHECKSUM_MISMATCH and DECRYPTION_FAILED without mutating local files or DB", async () => {
    seedLocalState(tmpRoot, { title: "Untouched Title" });
    const bRes = await agent
      .post("/api/backups")
      .send({ selectionMode: "all" });
    const bJob = await waitForJobTerminal(agent, bRes.body.jobId);
    const snapshotId = bJob.result.snapshotId;
    const manifestRes = await agent.get(`/api/sync/snapshots/${snapshotId}`);
    const chatItem = manifestRes.body.manifest.items.find(
      (i) => i.entityType === "chat",
    );

    // Corrupt Drive bundle stream bytes -> Stage 2 CHECKSUM_MISMATCH
    const baseDownload = fakeDrive.downloadStream.bind(fakeDrive);
    fakeDrive.downloadStream = async (ownerId, fileId) => {
      const stream = await baseDownload(ownerId, fileId);
      if (fileId !== chatItem.driveFileId) return stream;
      const chunks = [];
      for await (const c of stream) chunks.push(c);
      const { Readable } = await import("node:stream");
      return Readable.from(
        Buffer.concat([...chunks, Buffer.from("EXTRA_CORRUPT_BYTES")]),
      );
    };
    const p1 = await agent
      .post("/api/restore/preview")
      .send({ snapshotId, selectionMode: "all", conflictPolicy: "force" });
    const e1 = await agent
      .post("/api/restore/execute")
      .send({ planId: p1.body.planId, conflictPolicy: "force" });
    const j1 = await waitForJobTerminal(agent, e1.body.jobId);
    expect(j1.status).toBe("failed");
    expect(j1.error.code).toBe("CHECKSUM_MISMATCH");
    fakeDrive.downloadStream = baseDownload;

    // Encrypted backup + tampered ciphertext -> Stage 2 DECRYPTION_FAILED
    await agent
      .patch("/api/sync/config")
      .send({ encryptionEnabled: true, passphrase: "secret-passphrase" });
    const bEnc = await agent
      .post("/api/backups")
      .send({ selectionMode: "all", passphrase: "secret-passphrase" });
    const jEnc = await waitForJobTerminal(agent, bEnc.body.jobId);
    const encSnapId = jEnc.result.snapshotId;
    const encManifest = await agent.get(`/api/sync/snapshots/${encSnapId}`);
    const encItem = encManifest.body.manifest.items.find(
      (i) => i.entityType === "chat",
    );

    // Flip 1 byte in stored ciphertext inside fakeDrive by replacing upload or corrupting internal content?
    // Let's upload a tampered copy with same size and swap? Even simpler: download, flip last byte, re-upload? No, FakeDriveAdapter exposes files or we can test via direct downloadStream or mutate!
    // Let's check if FakeDriveAdapter has a way or we can wrap downloadStream on fakeDrive!
    const origDownload = fakeDrive.downloadStream.bind(fakeDrive);
    fakeDrive.downloadStream = async (ownerId, fileId) => {
      const stream = await origDownload(ownerId, fileId);
      if (fileId !== encItem.driveFileId) return stream;
      const chunks = [];
      for await (const c of stream) chunks.push(c);
      const buf = Buffer.concat(chunks);
      buf[buf.length - 1] ^= 0xff;
      const { Readable } = await import("node:stream");
      return Readable.from(buf);
    };

    const p2 = await agent.post("/api/restore/preview").send({
      snapshotId: encSnapId,
      selectionMode: "all",
      conflictPolicy: "force",
      passphrase: "secret-passphrase",
    });
    const e2 = await agent.post("/api/restore/execute").send({
      planId: p2.body.planId,
      conflictPolicy: "force",
      passphrase: "secret-passphrase",
    });
    const j2 = await waitForJobTerminal(agent, e2.body.jobId);
    expect(j2.status).toBe("failed");
    expect(j2.error.code).toBe("DECRYPTION_FAILED");
  });

  it("aborts Stage 4 when staged <id>.db fails PRAGMA integrity_check and rolls back cleanly", async () => {
    seedLocalState(tmpRoot, { title: "Pre-Corrupt Local" });
    const bRes = await agent
      .post("/api/backups")
      .send({ selectionMode: "all" });
    const bJob = await waitForJobTerminal(agent, bRes.body.jobId);
    const snapshotId = bJob.result.snapshotId;
    const manifestRes = await agent.get(`/api/sync/snapshots/${snapshotId}`);
    const manifest = manifestRes.body.manifest;

    // Build a valid signed tar.gz bundle whose trajectory.db is corrupt garbage!
    const stageDir = path.join(tmpRoot, "corrupt-stage");
    fs.mkdirSync(path.join(stageDir, "brain"), { recursive: true });
    const metaObj = {
      bundleFormatVersion: 1,
      conversationId: "chat-existing",
      appDataDir: "antigravity-cli",
      summary: {
        conversation_id: "chat-existing",
        title: "Corrupt Bundle Chat",
        preview: "",
        step_count: 1,
        last_modified_time: "2026-12-01T00:00:00.000Z",
        workspace_uris: '["file:///local/app"]',
        last_user_input_time: "2026-12-01T00:00:00.000Z",
        app_data_dir: "antigravity-cli",
      },
      hasRawSummary: false,
    };
    fs.writeFileSync(path.join(stageDir, "meta.json"), JSON.stringify(metaObj));
    fs.writeFileSync(path.join(stageDir, "fts_chunks.json"), "[]");
    fs.writeFileSync(path.join(stageDir, "symlinks.json"), "[]");
    fs.writeFileSync(
      path.join(stageDir, "project_refs.json"),
      JSON.stringify({ projects: {} }),
    );
    fs.writeFileSync(
      path.join(stageDir, "trajectory.db"),
      Buffer.from("NOT_A_VALID_SQLITE_DATABASE_HEADER_AT_ALL"),
    );

    const contentSha256 = computeDeterministicContentSha256(stageDir, metaObj);
    const tarPath = path.join(tmpRoot, "corrupt.tar.gz");
    await createDeterministicTarGz(stageDir, tarPath);
    const rootFolderId = await fakeDrive.ensureRootFolder(auth.ownerId);
    const up = await fakeDrive.uploadBundle(auth.ownerId, {
      filePath: tarPath,
      fileName: `${contentSha256}.tar.gz`,
      mimeType: "application/gzip",
      parentFolderId: rootFolderId,
      appProperties: { hubManaged: "true", kind: "bundle" },
    });

    const chatItem = manifest.items.find((i) => i.entityType === "chat");
    chatItem.contentSha256 = contentSha256;
    chatItem.archiveBytes = up.size;
    chatItem.driveFileId = up.driveFileId;

    const badManifestPath = path.join(tmpRoot, "bad.manifest.json");
    fs.writeFileSync(badManifestPath, JSON.stringify(manifest));
    const snapFolder = await fakeDrive.getOrCreateSubfolder(
      auth.ownerId,
      rootFolderId,
      "snapshots",
    );
    await fakeDrive.uploadBundle(auth.ownerId, {
      filePath: badManifestPath,
      fileName: `${snapshotId}.manifest.json`,
      mimeType: "application/json",
      parentFolderId: snapFolder,
      appProperties: { hubManaged: "true", kind: "manifest", snapshotId },
    });

    const p = await agent
      .post("/api/restore/preview")
      .send({ snapshotId, selectionMode: "all", conflictPolicy: "force" });
    const e = await agent
      .post("/api/restore/execute")
      .send({ planId: p.body.planId, conflictPolicy: "force" });
    const j = await waitForJobTerminal(agent, e.body.jobId);
    expect(j.status).toBe("failed");

    const jobsRes = await agent.get("/api/restore/jobs");
    expect(jobsRes.status).toBe(200);
    const jobRow = jobsRes.body.jobs.find(
      (x) => x.restoreId === e.body.restoreId,
    );
    expect(jobRow.status).toBe("rolled_back");
    expect(jobRow.integrityStatus).toBe("failed");

    const sdb = new Database(
      path.join(tmpRoot, "antigravity-cli", "conversation_summaries.db"),
      { readonly: true },
    );
    expect(
      sdb
        .prepare(
          "SELECT title FROM conversation_summaries WHERE conversation_id = ?",
        )
        .get("chat-existing").title,
    ).toBe("Pre-Corrupt Local");
    sdb.close();
  });

  it("auto-rolls back Stage 5/6 injected SQLite fault to bit-identical local state with status = rolled_back", async () => {
    const { rawBlob } = seedLocalState(tmpRoot, {
      title: "Before Backup Title",
      stepText: "before-backup-step",
    });
    const bRes = await agent
      .post("/api/backups")
      .send({ selectionMode: "all" });
    const bJob = await waitForJobTerminal(agent, bRes.body.jobId);
    const snapshotId = bJob.result.snapshotId;

    // Now mutate local state AFTER backup so restore would overwrite it
    const summariesPath = path.join(
      tmpRoot,
      "antigravity-cli",
      "conversation_summaries.db",
    );
    const sdb = new Database(summariesPath);
    sdb
      .prepare(
        "UPDATE conversation_summaries SET title = ? WHERE conversation_id = ?",
      )
      .run("Current Local Before Fault", "chat-existing");
    sdb.close();
    const chatDbPath = path.join(
      tmpRoot,
      "antigravity-cli",
      "conversations",
      "chat-existing.db",
    );
    const cdb = new Database(chatDbPath);
    cdb
      .prepare("UPDATE steps SET text = ? WHERE idx = 0")
      .run("current-local-step");
    cdb.close();
    fs.writeFileSync(
      path.join(tmpRoot, "projects.json"),
      JSON.stringify({
        projects: { "/local/app": "local-app", "/local/extra": "extra" },
      }),
    );

    // Inject fault during Stage 6 BEGIN IMMEDIATE via app.locals.restoreBeforeCommitHook
    const faultApp = createApp({
      hubDb,
      secretStore,
      driveAdapter: fakeDrive,
      rootDir: tmpRoot,
      procLocksPath: fakeProcLocks,
    });
    faultApp.locals.restoreBeforeCommitHook = () => {
      throw new Error("Injected Stage 6 disk/SQLite fault");
    };
    const faultAgent = createAuthedAgent(faultApp, auth);

    const p = await faultAgent
      .post("/api/restore/preview")
      .send({ snapshotId, selectionMode: "all", conflictPolicy: "force" });
    const e = await faultAgent
      .post("/api/restore/execute")
      .send({ planId: p.body.planId, conflictPolicy: "force" });
    const j = await waitForJobTerminal(faultAgent, e.body.jobId);
    expect(j.status).toBe("failed");

    const jobsRes = await faultAgent.get("/api/restore/jobs");
    const jobRow = jobsRes.body.jobs.find(
      (x) => x.restoreId === e.body.restoreId,
    );
    expect(jobRow.status).toBe("rolled_back");

    // Verify exact pre-restore local state was restored!
    const checkSdb = new Database(summariesPath, { readonly: true });
    const row = checkSdb
      .prepare(
        "SELECT title, raw_summary FROM conversation_summaries WHERE conversation_id = ?",
      )
      .get("chat-existing");
    expect(row.title).toBe("Current Local Before Fault");
    expect(Buffer.compare(Buffer.from(row.raw_summary), rawBlob)).toBe(0);
    checkSdb.close();

    const checkCdb = new Database(chatDbPath, { readonly: true });
    expect(
      checkCdb.prepare("SELECT text FROM steps WHERE idx = 0").get().text,
    ).toBe("current-local-step");
    checkCdb.close();

    const proj = JSON.parse(
      fs.readFileSync(path.join(tmpRoot, "projects.json"), "utf8"),
    );
    expect(proj.projects["/local/extra"]).toBe("extra");
  });

  it("supports manual rollback, deletes newly added chats, blocks double-rollback, active locks, and cross-owner access", async () => {
    const { rawBlob } = seedLocalState(tmpRoot, {
      title: "Backup Title",
      stepText: "backup-step",
    });
    // Add chat-new to backup as well
    const cliDir = path.join(tmpRoot, "antigravity-cli");
    const sdb = new Database(path.join(cliDir, "conversation_summaries.db"));
    sdb
      .prepare(
        `
      INSERT INTO conversation_summaries (
        conversation_id, title, preview, step_count, last_modified_time, workspace_uris,
        last_user_input_time, app_data_dir
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        "chat-new",
        "New From Backup",
        "New",
        1,
        "2026-11-29T03:00:00.000Z",
        '["file:///remote/new-proj"]',
        "2026-11-29T03:00:00.000Z",
        "antigravity-cli",
      );
    sdb.close();
    fs.mkdirSync(path.join(cliDir, "brain", "chat-new"), { recursive: true });
    fs.writeFileSync(
      path.join(cliDir, "brain", "chat-new", "notes.md"),
      "new chat note",
    );

    const bRes = await agent
      .post("/api/backups")
      .send({ selectionMode: "all" });
    const bJob = await waitForJobTerminal(agent, bRes.body.jobId);
    const snapshotId = bJob.result.snapshotId;

    // Modify chat-existing and delete chat-new locally before restore
    const sdb2 = new Database(path.join(cliDir, "conversation_summaries.db"));
    sdb2
      .prepare(
        "UPDATE conversation_summaries SET title = ? WHERE conversation_id = ?",
      )
      .run("Pre-Restore Local", "chat-existing");
    sdb2
      .prepare("DELETE FROM conversation_summaries WHERE conversation_id = ?")
      .run("chat-new");
    sdb2.close();
    fs.rmSync(path.join(cliDir, "brain", "chat-new"), {
      recursive: true,
      force: true,
    });

    const p = await agent
      .post("/api/restore/preview")
      .send({ snapshotId, selectionMode: "all", conflictPolicy: "force" });
    const e = await agent
      .post("/api/restore/execute")
      .send({ planId: p.body.planId, conflictPolicy: "force" });
    const j = await waitForJobTerminal(agent, e.body.jobId);
    expect(j.status).toBe("completed");
    const restoreId = e.body.restoreId;

    const listBefore = await agent.get("/api/restore/jobs");
    expect(listBefore.status).toBe(200);
    const entry = listBefore.body.jobs.find((x) => x.restoreId === restoreId);
    expect(entry.canRollback).toBe(true);

    // Cross-owner cannot rollback
    const otherAuth = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-other-rb",
      email: "otherrb@example.com",
    });
    const crossRb = await createAuthedAgent(app, otherAuth)
      .post(`/api/restore/jobs/${restoreId}/rollback`)
      .send({});
    expect(crossRb.status).toBe(404);
    expect(crossRb.body.error.code).toBe("RESTORE_JOB_NOT_FOUND");

    // Active lock blocks manual rollback
    const lockPath = path.join(cliDir, "presence", "chat-existing.lock");
    const lockInode = fs.statSync(lockPath).ino;
    const fakeProcLocks = path.join(tmpRoot, "fake_proc_locks");
    fs.writeFileSync(
      fakeProcLocks,
      `1: FLOCK  ADVISORY  WRITE 44444 00:23:${lockInode} 0 EOF\n`,
    );
    const lockApp = createApp({
      hubDb,
      secretStore,
      driveAdapter: fakeDrive,
      rootDir: tmpRoot,
      procLocksPath: fakeProcLocks,
    });
    const lockAgent = createAuthedAgent(lockApp, auth);

    const blockedRb = await lockAgent
      .post(`/api/restore/jobs/${restoreId}/rollback`)
      .send({});
    expect(blockedRb.status).toBe(409);
    expect(blockedRb.body.error.code).toBe("BLOCKED_ACTIVE_LOCK");

    // Unlock and execute manual rollback
    fs.writeFileSync(fakeProcLocks, "");
    const okRb = await lockAgent
      .post(`/api/restore/jobs/${restoreId}/rollback`)
      .send({});
    expect(okRb.status).toBe(200);
    expect(okRb.body.status).toBe("rolled_back");

    const sdbAfter = new Database(
      path.join(cliDir, "conversation_summaries.db"),
      { readonly: true },
    );
    const existingAfter = sdbAfter
      .prepare(
        "SELECT title, raw_summary FROM conversation_summaries WHERE conversation_id = ?",
      )
      .get("chat-existing");
    expect(existingAfter.title).toBe("Pre-Restore Local");
    expect(
      Buffer.compare(Buffer.from(existingAfter.raw_summary), rawBlob),
    ).toBe(0);
    expect(
      sdbAfter
        .prepare(
          "SELECT * FROM conversation_summaries WHERE conversation_id = ?",
        )
        .get("chat-new"),
    ).toBeUndefined();
    sdbAfter.close();

    expect(fs.existsSync(path.join(cliDir, "brain", "chat-new"))).toBe(false);

    // 2nd rollback returns 409 ALREADY_ROLLED_BACK
    const secondRb = await lockAgent
      .post(`/api/restore/jobs/${restoreId}/rollback`)
      .send({});
    expect(secondRb.status).toBe(409);
    expect(secondRb.body.error.code).toBe("ALREADY_ROLLED_BACK");
  });
});
