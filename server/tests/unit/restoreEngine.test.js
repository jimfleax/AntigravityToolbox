import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import request from "supertest";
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
import {
  closeAllConnections,
  closeSummariesConnections,
} from "../../src/db/connection.js";
import { clearArtifactCache } from "../../src/services/artifactService.js";
import { clearStorageCache } from "../../src/services/systemService.js";
import { createRestorePlanStore } from "../../src/services/restore/restorePlanStore.js";
import { downloadAndVerifyBundle } from "../../src/services/restore/restoreArchive.js";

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
  fs.mkdirSync(path.join(ideDir, "conversations"), { recursive: true });
  fs.mkdirSync(
    path.join(ideDir, "brain", "chat-ide", ".system_generated", "logs"),
    { recursive: true },
  );
  fs.mkdirSync(path.join(tmpRoot, "config", "skills", "user-skill"), {
    recursive: true,
  });

  fs.writeFileSync(
    path.join(tmpRoot, "projects.json"),
    JSON.stringify({
      projects: {
        "/foreign/work/app-a": "app-a-slug",
        "/foreign/work/app-b": "app-b-slug",
      },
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

  const rawBlob = Buffer.from([
    0x0a, 0x05, 0x68, 0x65, 0x6c, 0x6c, 0x6f, 0x00, 0xff, 0x10, 0x20,
  ]);
  const userOffsets = Buffer.from("[[0,12]]");
  const agentOffsets = Buffer.from("[[13,29]]");

  const insertSum = sdb.prepare(`
    INSERT INTO conversation_summaries (
      conversation_id, title, preview, step_count, last_modified_time, workspace_uris,
      status, source, project_id, agent_name, parent_conversation_id, nesting_depth,
      battle_id, winning_conversation_id, not_fully_idle, killed,
      last_user_input_time, last_user_input_step_index, app_data_dir, raw_summary, group_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertSum.run(
    "chat-root",
    "Root CLI Chat",
    "Hello root",
    10,
    "2026-11-29T01:00:00.000Z",
    '["file:///foreign/work/app-a"]',
    "idle",
    "cli",
    "proj-1",
    "antigravity",
    "",
    0,
    "",
    "",
    0,
    0,
    "2026-11-29T00:59:00.000Z",
    4,
    "antigravity-cli",
    rawBlob,
    "grp-1",
  );
  insertSum.run(
    "chat-child",
    "Child Subagent",
    "Child preview",
    5,
    "2026-11-29T01:01:00.000Z",
    '["file:///foreign/work/app-a"]',
    "idle",
    "cli",
    "proj-1",
    "subagent",
    "chat-root",
    1,
    "",
    "",
    0,
    0,
    "2026-11-29T01:00:00.000Z",
    2,
    "antigravity-cli",
    null,
    "",
  );
  insertSum.run(
    "chat-ide",
    "IDE Proto Chat",
    "IDE preview",
    3,
    "2026-11-29T01:03:00.000Z",
    '["file:///foreign/work/app-b"]',
    "idle",
    "ide",
    "proj-2",
    "antigravity",
    "",
    0,
    "",
    "",
    0,
    0,
    "2026-11-29T01:02:00.000Z",
    1,
    "antigravity",
    null,
    "",
  );

  sdb
    .prepare(
      "INSERT INTO conversation_parents (conversation_id, parent_id) VALUES (?, ?)",
    )
    .run("chat-child", "chat-root");
  const insertFts = sdb.prepare(`
    INSERT INTO conversations_fts (
      conversation_id, chunk_index, chunk_first_step, chunk_last_step, last_modified_time,
      step_count, last_step_created_at, archived, user_step_byte_offsets, agent_step_byte_offsets,
      title, workspace, project, user_body, agent_body
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertFts.run(
    "chat-root",
    -1,
    0,
    0,
    1795914000000000000,
    10,
    1795914000000000000,
    0,
    null,
    null,
    "Root CLI Chat",
    "/foreign/work/app-a",
    "app-a-slug",
    "",
    "",
  );
  insertFts.run(
    "chat-root",
    0,
    0,
    5,
    0,
    0,
    0,
    0,
    userOffsets,
    agentOffsets,
    "",
    "",
    "",
    "quantum user prompt",
    "quantum agent answer",
  );
  sdb.close();

  const chatDbPath = path.join(cliDir, "conversations", "chat-root.db");
  const cdb = new Database(chatDbPath);
  cdb.pragma("journal_mode = WAL");
  cdb.exec(`
    CREATE TABLE trajectory_meta (trajectory_id TEXT PRIMARY KEY, cascade_id TEXT, trajectory_type TEXT, source TEXT);
    CREATE TABLE steps (
      idx INTEGER PRIMARY KEY, step_type TEXT, status TEXT, has_subtrajectory INTEGER,
      metadata BLOB, error_details BLOB, permissions BLOB, task_details BLOB,
      render_info BLOB, step_payload BLOB, step_format TEXT
    );
    INSERT INTO trajectory_meta VALUES ('chat-root', 'cas-1', 'cli', 'local');
    INSERT INTO steps (idx, step_type, status, has_subtrajectory, step_payload, step_format)
      VALUES (0, 'CORTEX_STEP_TYPE_USER_INPUT', 'DONE', 0, X'7b2274657874223a226869227d', 'json');
    INSERT INTO steps (idx, step_type, status, has_subtrajectory, step_payload, step_format)
      VALUES (1, 'CORTEX_STEP_TYPE_PLANNER_RESPONSE', 'DONE', 0, X'7b2274657874223a226f6b227d', 'json');
  `);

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
      "transcript.jsonl",
    ),
    [
      JSON.stringify({
        idx: 0,
        type: "USER_INPUT",
        content: "quantum user prompt",
      }),
      JSON.stringify({
        idx: 1,
        type: "PLANNER_RESPONSE",
        truncated_fields: ["content"],
        content: "short",
      }),
    ].join("\n") + "\n",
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
    [
      JSON.stringify({
        idx: 0,
        type: "USER_INPUT",
        content: "quantum user prompt",
      }),
      JSON.stringify({
        idx: 1,
        type: "PLANNER_RESPONSE",
        content: "full hydrated quantum agent answer",
      }),
    ].join("\n") + "\n",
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

  // IDE chat has 0 initial FTS rows so Stage 6 must synthesize FTS5 from transcript.jsonl!
  fs.writeFileSync(
    path.join(ideDir, "conversations", "chat-ide.pb"),
    Buffer.from([9, 8, 7]),
  );
  fs.writeFileSync(
    path.join(
      ideDir,
      "brain",
      "chat-ide",
      ".system_generated",
      "logs",
      "transcript.jsonl",
    ),
    [
      JSON.stringify({
        idx: 0,
        type: "USER_INPUT",
        content: "nebula ide question",
      }),
      JSON.stringify({
        idx: 1,
        type: "PLANNER_RESPONSE",
        content: "nebula ide solution",
      }),
    ].join("\n") + "\n",
  );

  // User skill
  fs.writeFileSync(
    path.join(tmpRoot, "config", "skills", "user-skill", "SKILL.md"),
    "---\nname: user-skill\ndescription: Restorable skill\n---\nSkill body\n",
  );

  return { cdb, rawBlob, userOffsets, agentOffsets };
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

describe("Phase 4 Restoration Engine, Routes & Security Guards", () => {
  let tmpRoot;
  let hubDb;
  let secretStore;
  let fakeDrive;
  let app;
  let auth;
  let agent;

  beforeEach(async () => {
    closeAllConnections();
    clearArtifactCache();
    clearStorageCache();
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-restore-test-"));
    hubDb = createTestHubDb();
    secretStore = createTestSecretStore();
    fakeDrive = createFakeDriveAdapter();
    auth = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-restore-1",
      email: "restore@example.com",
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

  it("enforces auth, Cache-Control: no-store, validation guards, plan TTL/replay/owner isolation, and Drive connection", async () => {
    const unauth = await request(app).post("/api/restore/preview").send({});
    expect(unauth.status).toBe(401);
    expect(unauth.body.error.code).toBe("UNAUTHENTICATED");
    expect(unauth.headers["cache-control"]).toContain("no-store");

    const unauthExec = await request(app).post("/api/restore/execute").send({});
    expect(unauthExec.status).toBe(401);

    const unauthJobs = await request(app).get("/api/restore/jobs");
    expect(unauthJobs.status).toBe(401);

    const unauthRb = await request(app)
      .post("/api/restore/jobs/rest_1/rollback")
      .send({});
    expect(unauthRb.status).toBe(401);

    const badMode = await agent.post("/api/restore/preview").send({
      snapshotId: "snap_1",
      selectionMode: "invalid",
    });
    expect(badMode.status).toBe(400);
    expect(badMode.body.error.code).toBe("VALIDATION_ERROR");

    const emptySelected = await agent.post("/api/restore/preview").send({
      snapshotId: "snap_1",
      selectionMode: "selected",
      entityKeys: [],
    });
    expect(emptySelected.status).toBe(400);
    expect(emptySelected.body.error.code).toBe("VALIDATION_ERROR");

    const tooMany = await agent.post("/api/restore/preview").send({
      snapshotId: "snap_1",
      selectionMode: "selected",
      entityKeys: Array.from({ length: 10001 }, (_, i) => `k-${i}`),
    });
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.error.code).toBe("VALIDATION_ERROR");

    const badPolicy = await agent.post("/api/restore/execute").send({
      planId: "plan_1",
      conflictPolicy: "nuke",
    });
    expect(badPolicy.status).toBe(400);
    expect(badPolicy.body.error.code).toBe("VALIDATION_ERROR");

    const badRemap = await agent.post("/api/restore/execute").send({
      planId: "plan_1",
      conflictPolicy: "skip",
      pathRemaps: [{ fromPrefix: "/old", toPrefix: "relative/path/../escape" }],
    });
    expect(badRemap.status).toBe(400);
    expect(badRemap.body.error.code).toBe("VALIDATION_ERROR");

    const badOverride = await agent.post("/api/restore/execute").send({
      planId: "plan_1",
      conflictPolicy: "skip",
      itemOverrides: { "antigravity-cli:chat-1": "bogus" },
    });
    expect(badOverride.status).toBe(400);
    expect(badOverride.body.error.code).toBe("VALIDATION_ERROR");

    // Missing planId
    const missingPlan = await agent.post("/api/restore/execute").send({
      planId: "plan_does_not_exist",
      conflictPolicy: "skip",
    });
    expect(missingPlan.status).toBe(404);
    expect(missingPlan.body.error.code).toBe("PLAN_NOT_FOUND");

    // Unconnected Drive
    const disconnectedAuth = await createAuthenticatedSession(
      hubDb,
      secretStore,
      {
        ownerId: "owner-no-drive",
        email: "nodrive@example.com",
        driveRefreshTokenEnc: null,
      },
    );
    const disconnectedAgent = createAuthedAgent(app, disconnectedAuth);
    const noDrive = await disconnectedAgent.post("/api/restore/preview").send({
      snapshotId: "snap_1",
      selectionMode: "all",
    });
    expect(noDrive.status).toBe(400);
    expect(noDrive.body.error.code).toBe("INTEGRATION_NOT_CONNECTED");

    // Plan store TTL & single-use & cross-owner isolation
    let nowMs = 1000000;
    const planStore = createRestorePlanStore({
      ttlMs: 15 * 60 * 1000,
      nowFn: () => nowMs,
    });
    const appWithClock = createApp({
      hubDb,
      secretStore,
      driveAdapter: fakeDrive,
      rootDir: tmpRoot,
      restorePlanStore: planStore,
    });
    const { cdb } = createRichFixtureGeminiRoot(tmpRoot);
    try {
      const backupRes = await createAuthedAgent(appWithClock, auth)
        .post("/api/backups")
        .send({ selectionMode: "all" });
      expect(backupRes.status).toBe(202);
      const bJob = await waitForJobTerminal(
        createAuthedAgent(appWithClock, auth),
        backupRes.body.jobId,
      );
      expect(bJob.status).toBe("completed");
      const snapshotId = bJob.result.snapshotId;

      const previewRes = await createAuthedAgent(appWithClock, auth)
        .post("/api/restore/preview")
        .send({
          snapshotId,
          selectionMode: "all",
        });
      expect(previewRes.status).toBe(200);
      const { planId } = previewRes.body;

      // Cross-owner cannot use planId
      const otherAuth = await createAuthenticatedSession(hubDb, secretStore, {
        ownerId: "owner-other-2",
        email: "other@example.com",
        driveRefreshTokenEnc: encrypt(
          "other-token",
          secretStore.getMasterKey(),
        ),
      });
      const crossExec = await createAuthedAgent(appWithClock, otherAuth)
        .post("/api/restore/execute")
        .send({
          planId,
          conflictPolicy: "skip",
        });
      expect(crossExec.status).toBe(404);
      expect(crossExec.body.error.code).toBe("PLAN_NOT_FOUND");

      // Expired plan returns 410 PLAN_EXPIRED
      nowMs += 16 * 60 * 1000;
      const expiredExec = await createAuthedAgent(appWithClock, auth)
        .post("/api/restore/execute")
        .send({
          planId,
          conflictPolicy: "skip",
        });
      expect(expiredExec.status).toBe(410);
      expect(expiredExec.body.error.code).toBe("PLAN_EXPIRED");

      // Consumed plan returns 409 PLAN_ALREADY_CONSUMED
      const previewRes2 = await createAuthedAgent(appWithClock, auth)
        .post("/api/restore/preview")
        .send({
          snapshotId,
          selectionMode: "all",
        });
      expect(previewRes2.status).toBe(200);
      const planId2 = previewRes2.body.planId;
      const exec1 = await createAuthedAgent(appWithClock, auth)
        .post("/api/restore/execute")
        .send({
          planId: planId2,
          conflictPolicy: "skip",
        });
      expect(exec1.status).toBe(202);
      await waitForJobTerminal(
        createAuthedAgent(appWithClock, auth),
        exec1.body.jobId,
      );

      const exec2 = await createAuthedAgent(appWithClock, auth)
        .post("/api/restore/execute")
        .send({
          planId: planId2,
          conflictPolicy: "skip",
        });
      expect(exec2.status).toBe(409);
      expect(exec2.body.error.code).toBe("PLAN_ALREADY_CONSUMED");
    } finally {
      cdb.close();
    }
  });

  it("performs lossless clean-room roundtrip parity (BLOBs, FTS5 + synthesis, .db, .pb, subagents, skills) and refreshes APIs", async () => {
    const { cdb, rawBlob, userOffsets, agentOffsets } =
      createRichFixtureGeminiRoot(tmpRoot);
    let snapshotId;
    try {
      const bRes = await agent
        .post("/api/backups")
        .send({ selectionMode: "all" });
      expect(bRes.status).toBe(202);
      const bJob = await waitForJobTerminal(agent, bRes.body.jobId);
      expect(bJob.status).toBe("completed");
      snapshotId = bJob.result.snapshotId;
    } finally {
      cdb.close();
    }

    // Wipe tmpRoot completely to simulate a clean-room machine!
    closeSummariesConnections({ rootDir: tmpRoot });
    clearArtifactCache();
    clearStorageCache();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
    fs.mkdirSync(tmpRoot, { recursive: true });

    const localAppDir = path.join(tmpRoot, "local-projects");
    fs.mkdirSync(path.join(localAppDir, "app-a"), { recursive: true });
    fs.mkdirSync(path.join(localAppDir, "app-b"), { recursive: true });

    const previewRes = await agent.post("/api/restore/preview").send({
      snapshotId,
      selectionMode: "all",
    });
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.summary.newCount).toBeGreaterThanOrEqual(4);
    expect(previewRes.body.unmappedPrefixes).toContain("/foreign/work");

    const execRes = await agent.post("/api/restore/execute").send({
      planId: previewRes.body.planId,
      conflictPolicy: "skip",
      pathRemaps: [{ fromPrefix: "/foreign/work", toPrefix: localAppDir }],
    });
    expect(execRes.status).toBe(202);
    expect(execRes.body.restoreId).toMatch(/^rest_/);

    const job = await waitForJobTerminal(agent, execRes.body.jobId);
    expect(job.status).toBe("completed");
    expect(job.result.integrityStatus).toBe("ok");

    // Verify conversation_summaries.db parity
    const summariesPath = path.join(
      tmpRoot,
      "antigravity-cli",
      "conversation_summaries.db",
    );
    const restoredDb = new Database(summariesPath, { readonly: true });
    try {
      const row = restoredDb
        .prepare(
          "SELECT * FROM conversation_summaries WHERE conversation_id = ?",
        )
        .get("chat-root");
      expect(row).toBeDefined();
      expect(row.title).toBe("Root CLI Chat");
      expect(row.group_id).toBe("grp-1");
      expect(Buffer.compare(Buffer.from(row.raw_summary), rawBlob)).toBe(0);
      expect(JSON.parse(row.workspace_uris)).toEqual([
        pathToFileURL(path.join(localAppDir, "app-a")).href,
      ]);

      const parentRow = restoredDb
        .prepare("SELECT * FROM conversation_parents WHERE conversation_id = ?")
        .get("chat-child");
      expect(parentRow).toEqual({
        conversation_id: "chat-child",
        parent_id: "chat-root",
      });

      const ftsRows = restoredDb
        .prepare(
          "SELECT * FROM conversations_fts WHERE conversation_id = ? ORDER BY chunk_index ASC",
        )
        .all("chat-root");
      expect(ftsRows).toHaveLength(2);
      expect(ftsRows[0].chunk_index).toBe(-1);
      expect(ftsRows[0].workspace).toBe(path.join(localAppDir, "app-a"));
      expect(
        Buffer.compare(
          Buffer.from(ftsRows[1].user_step_byte_offsets),
          userOffsets,
        ),
      ).toBe(0);
      expect(
        Buffer.compare(
          Buffer.from(ftsRows[1].agent_step_byte_offsets),
          agentOffsets,
        ),
      ).toBe(0);

      // Verify IDE chat got synthesized FTS5 rows!
      const ideFts = restoredDb
        .prepare(
          "SELECT * FROM conversations_fts WHERE conversation_id = ? ORDER BY chunk_index ASC",
        )
        .all("chat-ide");
      expect(ideFts.length).toBeGreaterThanOrEqual(2);
      expect(ideFts[0].chunk_index).toBe(-1);
      expect(
        ideFts.some((r) => String(r.user_body).includes("nebula ide question")),
      ).toBe(true);
    } finally {
      restoredDb.close();
    }

    // Verify <id>.db integrity and steps
    const restoredChatDbPath = path.join(
      tmpRoot,
      "antigravity-cli",
      "conversations",
      "chat-root.db",
    );
    const chatDb = new Database(restoredChatDbPath, { readonly: true });
    try {
      expect(chatDb.pragma("integrity_check", { simple: true })).toBe("ok");
      const steps = chatDb
        .prepare("SELECT idx FROM steps ORDER BY idx ASC")
        .all();
      expect(steps.map((s) => s.idx)).toEqual([0, 1]);
    } finally {
      chatDb.close();
    }

    // Verify APIs work immediately after Stage 7 cache refresh
    const searchCli = await agent.get("/api/search?q=quantum");
    expect(searchCli.status).toBe(200);
    expect(
      searchCli.body.data.some((r) => r.conversation_id === "chat-root"),
    ).toBe(true);

    const searchIde = await agent.get("/api/search?q=nebula");
    expect(searchIde.status).toBe(200);
    expect(
      searchIde.body.data.some((r) => r.conversation_id === "chat-ide"),
    ).toBe(true);

    const transcriptRes = await agent.get(
      "/api/conversations/chat-root/transcript",
    );
    expect(transcriptRes.status).toBe(200);
    expect(
      transcriptRes.body.totalSteps || transcriptRes.body.turns?.length,
    ).toBeGreaterThanOrEqual(1);

    const artifactsRes = await agent.get("/api/artifacts");
    expect(artifactsRes.status).toBe(200);
    expect(JSON.stringify(artifactsRes.body)).toContain("chat-root");

    const skillsRes = await agent.get("/api/skills");
    expect(skillsRes.status).toBe(200);
    expect(JSON.stringify(skillsRes.body)).toContain("user-skill");

    // Re-restore with force: verify 0 duplicate FTS rows
    const previewForce = await agent.post("/api/restore/preview").send({
      snapshotId,
      selectionMode: "all",
      conflictPolicy: "force",
    });
    expect(previewForce.status).toBe(200);
    const execForce = await agent.post("/api/restore/execute").send({
      planId: previewForce.body.planId,
      conflictPolicy: "force",
      pathRemaps: [{ fromPrefix: "/foreign/work", toPrefix: localAppDir }],
    });
    expect(execForce.status).toBe(202);
    const forceJob = await waitForJobTerminal(agent, execForce.body.jobId);
    expect(forceJob.status).toBe("completed");

    const checkNoDup = new Database(summariesPath, { readonly: true });
    try {
      const ftsRows = checkNoDup
        .prepare("SELECT * FROM conversations_fts WHERE conversation_id = ?")
        .all("chat-root");
      expect(ftsRows).toHaveLength(2);
    } finally {
      checkNoDup.close();
    }
  });

  it("supports encrypted backup + fast passphrase check + end-to-end encrypted restore", async () => {
    const { cdb } = createRichFixtureGeminiRoot(tmpRoot);
    let snapshotId;
    try {
      await agent.patch("/api/sync/config").send({
        encryptionEnabled: true,
        passphrase: "correct-horse-battery",
      });
      const bRes = await agent.post("/api/backups").send({
        selectionMode: "selected",
        chatIds: ["antigravity-cli:chat-root"],
        includeSubagents: false,
        passphrase: "correct-horse-battery",
      });
      expect(bRes.status).toBe(202);
      const bJob = await waitForJobTerminal(agent, bRes.body.jobId);
      expect(bJob.status).toBe("completed");
      snapshotId = bJob.result.snapshotId;
    } finally {
      cdb.close();
    }

    // Wrong passphrase fails fast in preview
    const wrongPass = await agent.post("/api/restore/preview").send({
      snapshotId,
      selectionMode: "all",
      passphrase: "wrong-passphrase",
    });
    expect(wrongPass.status).toBe(400);
    expect(wrongPass.body.error.code).toBe("INVALID_PASSPHRASE");

    // Missing passphrase fails fast in preview
    const missingPass = await agent.post("/api/restore/preview").send({
      snapshotId,
      selectionMode: "all",
    });
    expect(missingPass.status).toBe(400);
    expect(missingPass.body.error.code).toBe("PASSPHRASE_REQUIRED");

    // Clean wipe and restore with valid passphrase
    closeSummariesConnections({ rootDir: tmpRoot });
    fs.rmSync(tmpRoot, { recursive: true, force: true });
    fs.mkdirSync(tmpRoot, { recursive: true });

    const okPreview = await agent.post("/api/restore/preview").send({
      snapshotId,
      selectionMode: "all",
      passphrase: "correct-horse-battery",
    });
    expect(okPreview.status).toBe(200);
    const okExec = await agent.post("/api/restore/execute").send({
      planId: okPreview.body.planId,
      conflictPolicy: "skip",
      passphrase: "correct-horse-battery",
    });
    expect(okExec.status).toBe(202);
    const job = await waitForJobTerminal(agent, okExec.body.jobId);
    expect(job.status).toBe("completed");
    expect(
      fs.existsSync(
        path.join(tmpRoot, "antigravity-cli", "conversations", "chat-root.db"),
      ),
    ).toBe(true);
  });

  it("enforces conflict policies, itemOverrides, orphaned subagent warning, and stale WAL/SHM cleanup", async () => {
    const { cdb } = createRichFixtureGeminiRoot(tmpRoot);
    let snapshotId;
    try {
      const bRes = await agent
        .post("/api/backups")
        .send({ selectionMode: "all" });
      const bJob = await waitForJobTerminal(agent, bRes.body.jobId);
      snapshotId = bJob.result.snapshotId;
    } finally {
      cdb.close();
    }

    // Mutate local chat-root to be NEWER than backup, and plant stale corrupted WAL/SHM
    const summariesPath = path.join(
      tmpRoot,
      "antigravity-cli",
      "conversation_summaries.db",
    );
    const localDb = new Database(summariesPath);
    localDb
      .prepare(
        "UPDATE conversation_summaries SET title = ?, last_modified_time = ? WHERE conversation_id = ?",
      )
      .run("Local Newer Title", "2026-12-31T00:00:00.000Z", "chat-root");
    localDb
      .prepare("DELETE FROM conversation_summaries WHERE conversation_id = ?")
      .run("chat-child");
    localDb.close();

    const chatDbPath = path.join(
      tmpRoot,
      "antigravity-cli",
      "conversations",
      "chat-root.db",
    );
    fs.writeFileSync(
      `${chatDbPath}-wal`,
      Buffer.from("CORRUPT_STALE_WAL_FRAMES"),
    );
    fs.writeFileSync(
      `${chatDbPath}-shm`,
      Buffer.from("CORRUPT_STALE_SHM_FRAMES"),
    );

    // Orphaned subagent warning when selecting only child without parent (and parent is not local)
    const sdbOrphan = new Database(summariesPath);
    sdbOrphan
      .prepare("DELETE FROM conversation_summaries WHERE conversation_id = ?")
      .run("chat-root");
    sdbOrphan.close();
    fs.rmSync(chatDbPath, { force: true });
    fs.rmSync(path.join(tmpRoot, "antigravity-cli", "brain", "chat-root"), {
      recursive: true,
      force: true,
    });
    const orphanPreview = await agent.post("/api/restore/preview").send({
      snapshotId,
      selectionMode: "selected",
      entityKeys: ["antigravity-cli:chat-child"],
    });
    expect(orphanPreview.status).toBe(200);
    expect(
      orphanPreview.body.warnings.some(
        (w) => w.code === "ORPHANED_SUBAGENT_PARENT",
      ),
    ).toBe(true);

    // Re-seed local chat-root for conflict policy & stale WAL/SHM tests
    const sdbRestore = new Database(summariesPath);
    sdbRestore
      .prepare(
        `
      INSERT INTO conversation_summaries (
        conversation_id, title, preview, step_count, last_modified_time, workspace_uris,
        last_user_input_time, app_data_dir
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        "chat-root",
        "Local Newer Title",
        "Hello",
        10,
        "2026-12-31T00:00:00.000Z",
        '["file:///foreign/work/app-a"]',
        "2026-12-31T00:00:00.000Z",
        "antigravity-cli",
      );
    sdbRestore.close();
    const tmpCdb = new Database(chatDbPath);
    tmpCdb.exec("CREATE TABLE t (id INTEGER PRIMARY KEY);");
    tmpCdb.close();
    fs.writeFileSync(
      `${chatDbPath}-wal`,
      Buffer.from("CORRUPT_STALE_WAL_FRAMES"),
    );
    fs.writeFileSync(
      `${chatDbPath}-shm`,
      Buffer.from("CORRUPT_STALE_SHM_FRAMES"),
    );

    // overwrite_newer skips chat-root (since local is newer), unless itemOverrides forces it
    const p1 = await agent.post("/api/restore/preview").send({
      snapshotId,
      selectionMode: "selected",
      entityKeys: ["antigravity-cli:chat-root"],
      conflictPolicy: "overwrite_newer",
    });
    expect(p1.status).toBe(200);
    const e1 = await agent.post("/api/restore/execute").send({
      planId: p1.body.planId,
      conflictPolicy: "overwrite_newer",
    });
    const j1 = await waitForJobTerminal(agent, e1.body.jobId);
    expect(j1.status).toBe("completed");
    expect(j1.result.skippedCount).toBe(1);

    // Now override chat-root to force: stale WAL/SHM must be deleted before swap!
    const p2 = await agent.post("/api/restore/preview").send({
      snapshotId,
      selectionMode: "selected",
      entityKeys: ["antigravity-cli:chat-root"],
      conflictPolicy: "skip",
    });
    const e2 = await agent.post("/api/restore/execute").send({
      planId: p2.body.planId,
      conflictPolicy: "skip",
      itemOverrides: { "antigravity-cli:chat-root": "force" },
    });
    const j2 = await waitForJobTerminal(agent, e2.body.jobId);
    expect(j2.status).toBe("completed");
    expect(j2.result.updatedCount).toBe(1);
    expect(fs.existsSync(`${chatDbPath}-wal`)).toBe(false);
    expect(fs.existsSync(`${chatDbPath}-shm`)).toBe(false);

    const verifyChatDb = new Database(chatDbPath, { readonly: true });
    try {
      expect(verifyChatDb.pragma("integrity_check", { simple: true })).toBe(
        "ok",
      );
    } finally {
      verifyChatDb.close();
    }
  });

  it("blocks active /proc/locks in preview and performs TOCTOU re-check before swap", async () => {
    const { cdb } = createRichFixtureGeminiRoot(tmpRoot);
    let snapshotId;
    try {
      const bRes = await agent.post("/api/backups").send({
        selectionMode: "selected",
        chatIds: ["antigravity-cli:chat-root"],
        includeSubagents: false,
      });
      const bJob = await waitForJobTerminal(agent, bRes.body.jobId);
      snapshotId = bJob.result.snapshotId;
    } finally {
      cdb.close();
    }

    const lockPath = path.join(
      tmpRoot,
      "antigravity-cli",
      "presence",
      "chat-root.lock",
    );
    fs.mkdirSync(path.dirname(lockPath), { recursive: true });
    fs.writeFileSync(lockPath, "98765");
    const lockInode = fs.statSync(lockPath).ino;
    const fakeProcLocks = path.join(tmpRoot, "fake_proc_locks");
    fs.writeFileSync(
      fakeProcLocks,
      `1: FLOCK  ADVISORY  WRITE 98765 00:23:${lockInode} 0 EOF\n`,
    );

    const lockedApp = createApp({
      hubDb,
      secretStore,
      driveAdapter: fakeDrive,
      rootDir: tmpRoot,
      procLocksPath: fakeProcLocks,
    });
    const lockedAgent = createAuthedAgent(lockedApp, auth);

    const pLocked = await lockedAgent.post("/api/restore/preview").send({
      snapshotId,
      selectionMode: "selected",
      entityKeys: ["antigravity-cli:chat-root"],
      conflictPolicy: "force",
    });
    expect(pLocked.status).toBe(200);
    expect(pLocked.body.summary.blockedCount).toBe(1);
    expect(pLocked.body.items.blocked[0].code).toBe("BLOCKED_ACTIVE_LOCK");
    expect(pLocked.body.items.blocked[0].pid).toBe(98765);

    // Unlock during preview, then re-lock before execute (TOCTOU)
    fs.writeFileSync(fakeProcLocks, "");
    const pUnlocked = await lockedAgent.post("/api/restore/preview").send({
      snapshotId,
      selectionMode: "selected",
      entityKeys: ["antigravity-cli:chat-root"],
      conflictPolicy: "force",
    });
    expect(pUnlocked.status).toBe(200);
    expect(pUnlocked.body.summary.blockedCount).toBe(0);

    // Lock acquired between preview and Stage 5 swap!
    fs.writeFileSync(
      fakeProcLocks,
      `1: FLOCK  ADVISORY  WRITE 98765 00:23:${lockInode} 0 EOF\n`,
    );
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
      .run("Keep Untouched", "chat-root");
    sdb.close();

    const eToctou = await lockedAgent.post("/api/restore/execute").send({
      planId: pUnlocked.body.planId,
      conflictPolicy: "force",
    });
    const jToctou = await waitForJobTerminal(lockedAgent, eToctou.body.jobId);
    expect(jToctou.status).toBe("completed");
    expect(jToctou.result.blockedCount).toBe(1);

    const checkDb = new Database(summariesPath, { readonly: true });
    try {
      const row = checkDb
        .prepare(
          "SELECT title FROM conversation_summaries WHERE conversation_id = ?",
        )
        .get("chat-root");
      expect(row.title).toBe("Keep Untouched");
    } finally {
      checkDb.close();
    }
  });

  it("merges projects.json additively without overwriting existing keys or unrelated projects", async () => {
    const { cdb } = createRichFixtureGeminiRoot(tmpRoot);
    let snapshotId;
    try {
      const bRes = await agent
        .post("/api/backups")
        .send({ selectionMode: "all" });
      const bJob = await waitForJobTerminal(agent, bRes.body.jobId);
      snapshotId = bJob.result.snapshotId;
    } finally {
      cdb.close();
    }

    const localWorkDir = path.join(tmpRoot, "local-work");
    fs.mkdirSync(path.join(localWorkDir, "app-a"), { recursive: true });
    fs.mkdirSync(path.join(localWorkDir, "app-b"), { recursive: true });

    // Local projects.json already has a custom slug for app-a and an unrelated project
    fs.writeFileSync(
      path.join(tmpRoot, "projects.json"),
      JSON.stringify({
        projects: {
          [path.join(localWorkDir, "app-a")]: "existing-local-slug",
          "/local/unrelated": "unrelated-slug",
        },
      }),
    );

    const p = await agent
      .post("/api/restore/preview")
      .send({ snapshotId, selectionMode: "all", conflictPolicy: "force" });
    const e = await agent.post("/api/restore/execute").send({
      planId: p.body.planId,
      conflictPolicy: "force",
      pathRemaps: [{ fromPrefix: "/foreign/work", toPrefix: localWorkDir }],
    });
    const j = await waitForJobTerminal(agent, e.body.jobId);
    expect(j.status).toBe("completed");

    const merged = JSON.parse(
      fs.readFileSync(path.join(tmpRoot, "projects.json"), "utf8"),
    );
    expect(merged.projects[path.join(localWorkDir, "app-a")]).toBe(
      "existing-local-slug",
    );
    expect(merged.projects[path.join(localWorkDir, "app-b")]).toBe(
      "app-b-slug",
    );
    expect(merged.projects["/local/unrelated"]).toBe("unrelated-slug");
  });

  it("rejects Zip-Slip traversal, absolute paths, escaping symlinks, FIFO/hardlink entries, and zip bombs", async () => {
    const malDir = path.join(tmpRoot, "malicious");
    fs.mkdirSync(malDir, { recursive: true });

    async function makeFakeTarArchive(entries) {
      // Craft a raw tar buffer with arbitrary entry names/types, gzipped
      const zlib = await import("node:zlib");
      const blocks = [];
      for (const entry of entries) {
        const header = Buffer.alloc(512, 0);
        const nameBuf = Buffer.from(entry.name, "utf8");
        nameBuf.copy(header, 0, 0, Math.min(nameBuf.length, 100));
        Buffer.from("0000644\0").copy(header, 100);
        Buffer.from("0000000\0").copy(header, 108);
        Buffer.from("0000000\0").copy(header, 116);
        const content = entry.content
          ? Buffer.from(entry.content)
          : Buffer.alloc(0);
        const sizeOctal = content.length.toString(8).padStart(11, "0") + "\0";
        Buffer.from(sizeOctal).copy(header, 124);
        Buffer.from("00000000000\0").copy(header, 136);
        header[156] = (entry.typeFlag || "0").charCodeAt(0);
        if (entry.linkname) {
          Buffer.from(entry.linkname, "utf8").copy(header, 157, 0, 100);
        }
        Buffer.from("ustar\0").copy(header, 257);
        Buffer.from("00").copy(header, 263);
        // Checksum
        Buffer.from("        ").copy(header, 148);
        let sum = 0;
        for (let i = 0; i < 512; i++) sum += header[i];
        const chk = sum.toString(8).padStart(6, "0") + "\0 ";
        Buffer.from(chk).copy(header, 148);
        blocks.push(header);
        if (content.length > 0) {
          const pad = (512 - (content.length % 512)) % 512;
          blocks.push(content);
          if (pad > 0) blocks.push(Buffer.alloc(pad, 0));
        }
      }
      blocks.push(Buffer.alloc(1024, 0));
      return zlib.gzipSync(Buffer.concat(blocks));
    }

    const testCases = [
      {
        name: "traversal",
        entries: [{ name: "../outside.txt", content: "pwn" }],
        expectedCode: "ZIP_SLIP_REJECTED",
      },
      {
        name: "absolute",
        entries: [{ name: "/etc/passwd", content: "pwn" }],
        expectedCode: "ZIP_SLIP_REJECTED",
      },
      {
        name: "symlink",
        entries: [{ name: "link", typeFlag: "2", linkname: "/etc/passwd" }],
        expectedCode: "ZIP_SLIP_REJECTED",
      },
      {
        name: "backslash-symlink-escape",
        entries: [
          { name: "A\\B/", typeFlag: "5" },
          { name: "escape", typeFlag: "2", linkname: "A\\B/../../SENTINEL.txt" },
        ],
        expectedCode: "ZIP_SLIP_REJECTED",
      },
      {
        name: "hardlink",
        entries: [{ name: "hlink", typeFlag: "1", linkname: "/etc/passwd" }],
        expectedCode: "ZIP_SLIP_REJECTED",
      },
      {
        name: "zipbomb",
        entries: [{ name: "huge.bin", content: Buffer.alloc(1024 * 64, 65) }],
        expectedCode: "ZIP_BOMB_REJECTED",
        maxUncompressedBytes: 1024,
      },
    ];

    const rootFolderId = await fakeDrive.ensureRootFolder(auth.ownerId);
    for (const tc of testCases) {
      const gzBuf = await makeFakeTarArchive(tc.entries);
      const gzPath = path.join(malDir, `${tc.name}.tar.gz`);
      fs.writeFileSync(gzPath, gzBuf);
      const up = await fakeDrive.uploadBundle(auth.ownerId, {
        filePath: gzPath,
        fileName: `${tc.name}.tar.gz`,
        mimeType: "application/gzip",
        parentFolderId: rootFolderId,
        appProperties: { hubManaged: "true", kind: "bundle" },
      });

      const workDir = path.join(malDir, `work-${tc.name}`);
      await expect(
        downloadAndVerifyBundle({
          ownerId: auth.ownerId,
          item: {
            entityType: "chat",
            entityKey: `antigravity-cli:mal-${tc.name}`,
            driveFileId: up.driveFileId,
            archiveBytes: up.size,
            uncompressedBytes: 100,
            contentSha256: crypto
              .createHash("sha256")
              .update("unused")
              .digest("hex"),
            encrypted: false,
          },
          driveAdapter: fakeDrive,
          workDir,
          maxUncompressedBytes: tc.maxUncompressedBytes || 10 * 1024 * 1024,
        }),
      ).rejects.toMatchObject({ code: tc.expectedCode });
    }
  });

  it("propagates TokenRevokedError by clearing Drive credentials and surfacing 401 INTEGRATION_ERROR", async () => {
    fakeDrive.simulateRevoked(auth.ownerId, true);
    const res = await agent.post("/api/restore/preview").send({
      snapshotId: "snap_any",
      selectionMode: "all",
    });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INTEGRATION_ERROR");
    const user = hubDb.get(
      "SELECT drive_refresh_token_enc FROM users WHERE owner_id = ?",
      auth.ownerId,
    );
    expect(user.drive_refresh_token_enc).toBeNull();
  });

  it("fails closed on missing contentSha256 and rejects traversal artifact conversationId or invalid skill slug", async () => {
    const { cdb } = createRichFixtureGeminiRoot(tmpRoot);
    let snapshotId;
    try {
      const bRes = await agent
        .post("/api/backups")
        .send({ selectionMode: "all" });
      const bJob = await waitForJobTerminal(agent, bRes.body.jobId);
      snapshotId = bJob.result.snapshotId;
    } finally {
      cdb.close();
    }

    const manifestRes = await agent.get(`/api/sync/snapshots/${snapshotId}`);
    const manifest = manifestRes.body.manifest;
    const chatItem = manifest.items.find((i) => i.entityType === "chat");

    // Missing contentSha256 must fail closed with CHECKSUM_MISMATCH
    await expect(
      downloadAndVerifyBundle({
        ownerId: auth.ownerId,
        item: { ...chatItem, contentSha256: undefined },
        driveAdapter: fakeDrive,
        workDir: path.join(tmpRoot, "work-missing-sha"),
      }),
    ).rejects.toMatchObject({ code: "CHECKSUM_MISMATCH" });

    // Crafted manifest with traversal artifact conversationId & '.' skill slug must be rejected before touching disk
    const evilDirName = `evil-target-${Date.now()}`;
    const evilOutsidePath = path.join(os.tmpdir(), evilDirName);
    fs.rmSync(evilOutsidePath, { recursive: true, force: true });

    const { resolveSafeArtifactTarget, resolveSafeSkillDir } =
      await import("../../src/services/restore/restoreFsUtils.js");
    const { getAntigravityPaths, resolveBrainDirPath } =
      await import("../../src/config/paths.js");
    const paths = getAntigravityPaths(tmpRoot);

    expect(() =>
      resolveSafeArtifactTarget({
        conversationId: `../../../../tmp/${evilDirName}`,
        appDataDir: "antigravity-cli",
        relativePath: "artifacts/pwn.md",
        paths,
        resolveBrainDirPathFn: resolveBrainDirPath,
        rootDir: tmpRoot,
      }),
    ).toThrow();
    expect(fs.existsSync(evilOutsidePath)).toBe(false);

    for (const badSlug of ["", ".", "..", "a/b", "a\\b"]) {
      expect(() =>
        resolveSafeSkillDir(badSlug, {
          sourceRoot: "config-skills",
          dir: path.join(tmpRoot, "config", "skills"),
        }),
      ).toThrow();
    }
    expect(
      fs.existsSync(
        path.join(tmpRoot, "config", "skills", "user-skill", "SKILL.md"),
      ),
    ).toBe(true);
  });

  it("rejects crafted snapshot manifest or rollback manifest with traversal conversationId or escaping symlink lock", async () => {
    const { previewRestore, executeRestore } = await import(
      "../../src/services/restoreEngine.js"
    );
    const { replayRollbackSnapshot } = await import(
      "../../src/services/restore/restoreRollback.js"
    );
    const { getAntigravityPaths } = await import("../../src/config/paths.js");

    const outsideDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "agy-restore-sec-out-"),
    );
    try {
      const outsideLock = path.join(outsideDir, "secret.lock");
      fs.writeFileSync(outsideLock, "");

      const rootFolderId = await fakeDrive.ensureRootFolder(auth.ownerId);
      const malManifest = {
        manifestVersion: 1,
        snapshotId: "snap-malicious-cid",
        schemaCompatibility: { searchSchemaVersion: 3 },
        encryption: { enabled: false },
        projects: {},
        items: [
          {
            entityType: "chat",
            entityKey: "antigravity-cli:../../outside",
            conversationId: "../../outside",
            appDataDir: "antigravity-cli",
          },
        ],
      };
      const manifestTmp = path.join(tmpRoot, "mal-manifest.json");
      fs.writeFileSync(manifestTmp, JSON.stringify(malManifest));
      await fakeDrive.uploadBundle(auth.ownerId, {
        filePath: manifestTmp,
        fileName: "manifest.json",
        mimeType: "application/json",
        parentFolderId: rootFolderId,
        appProperties: {
          hubManaged: "true",
          kind: "manifest",
          snapshotId: "snap-malicious-cid",
        },
      });

      const restorePlanStore = createRestorePlanStore();
      await expect(
        previewRestore({
          ownerId: auth.ownerId,
          snapshotId: "snap-malicious-cid",
          selectionMode: "all",
          conflictPolicy: "skip",
          hubDb,
          driveAdapter: fakeDrive,
          rootDir: tmpRoot,
          restorePlanStore,
        }),
      ).rejects.toMatchObject({ code: "INVALID_CONVERSATION_ID" });

      // executeRestore rejects escaping symlink lock in presenceDir
      const paths = getAntigravityPaths(tmpRoot);
      fs.mkdirSync(paths.cli.presenceDir, { recursive: true });
      fs.symlinkSync(
        outsideLock,
        path.join(paths.cli.presenceDir, "chat-symlink-lock.lock"),
      );
      const fakePlan = {
        planId: "plan-mal-lock",
        snapshotId: "snap-mal-lock",
        manifest: { projects: {} },
        selectedItems: [
          {
            entityType: "chat",
            entityKey: "antigravity-cli:chat-symlink-lock",
            conversationId: "chat-symlink-lock",
            appDataDir: "antigravity-cli",
            driveFileId: "nonexistent",
            contentSha256: "0".repeat(64),
          },
        ],
        classification: { new: [], conflicts: [], blocked: [] },
      };
      // Use a valid drive bundle for chat-symlink-lock so executeRestore reaches Stage 5 lock check
      const bundleTmp = path.join(tmpRoot, "empty-bundle.tar.gz");
      const { createDeterministicTarGz, computeDeterministicContentSha256 } =
        await import("../../src/services/drive/bundlePackager.js");
      const stageDir = path.join(tmpRoot, "stage-src");
      fs.mkdirSync(stageDir, { recursive: true });
      const metaObj = { conversationId: "chat-symlink-lock" };
      fs.writeFileSync(
        path.join(stageDir, "meta.json"),
        JSON.stringify(metaObj),
      );
      await createDeterministicTarGz(stageDir, bundleTmp);
      const bundleSha = computeDeterministicContentSha256(stageDir, metaObj);
      const upBundle = await fakeDrive.uploadBundle(auth.ownerId, {
        filePath: bundleTmp,
        fileName: "chat-symlink-lock.tar.gz",
        mimeType: "application/gzip",
        parentFolderId: rootFolderId,
        appProperties: { hubManaged: "true", kind: "bundle" },
      });
      fakePlan.selectedItems[0].driveFileId = upBundle.driveFileId;
      fakePlan.selectedItems[0].contentSha256 = bundleSha;
      fakePlan.selectedItems[0].archiveBytes = upBundle.size;
      fakePlan.selectedItems[0].uncompressedBytes = 1024;

      await expect(
        executeRestore({
          ownerId: auth.ownerId,
          plan: fakePlan,
          conflictPolicy: "force",
          hubDb,
          driveAdapter: fakeDrive,
          rootDir: tmpRoot,
        }),
      ).rejects.toMatchObject({ code: "PATH_TRAVERSAL" });

      // replayRollbackSnapshot rejects traversal conversationId in rollback-manifest.json
      const rbDir = path.join(tmpRoot, "antigravity-hub", "rollback", "rb-mal");
      fs.mkdirSync(rbDir, { recursive: true });
      fs.writeFileSync(
        path.join(rbDir, "rollback-manifest.json"),
        JSON.stringify({
          version: 1,
          conversations: [{ conversationId: "../../outside" }],
          files: [],
        }),
      );
      await expect(
        replayRollbackSnapshot({
          rollbackDir: rbDir,
          paths,
          rootDir: tmpRoot,
          forceBypassLocks: false,
        }),
      ).rejects.toMatchObject({ code: "INVALID_CONVERSATION_ID" });
    } finally {
      fs.rmSync(outsideDir, { recursive: true, force: true });
    }
  });
});
