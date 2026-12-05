import { describe, it, expect, beforeEach, afterEach } from "vitest";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import request from "supertest";
import Database from "better-sqlite3";
import { createApp } from "../../src/app.js";
import { createDefaultOAuthProvider } from "../../src/utils/oauth/google.js";
import { createFakeDriveAdapter } from "../helpers/fakeDriveAdapter.js";
import { openHubDb } from "../../src/db/hubConnection.js";
import { createSecretStore } from "../../src/utils/secretStore.js";
import {
  getSummariesDb,
  closeAllConnections,
  closeSummariesConnections,
  verifySqliteIntegrity,
} from "../../src/db/connection.js";
import { clearArtifactCache } from "../../src/services/artifactService.js";
import { clearStorageCache } from "../../src/services/systemService.js";

function startMockGoogleOAuthServer() {
  const issuedCodes = new Map();
  const revokedTokens = [];

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bodyStr = Buffer.concat(chunks).toString("utf8");

    if (req.method === "POST" && url.pathname === "/token") {
      const params = new URLSearchParams(bodyStr);
      const code = params.get("code");
      const codeVerifier = params.get("code_verifier");
      const entry = issuedCodes.get(code);
      if (!entry) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: "invalid_grant",
            error_description: "Unknown auth code",
          }),
        );
        return;
      }

      if (entry.codeChallenge) {
        const computed = crypto
          .createHash("sha256")
          .update(String(codeVerifier || ""))
          .digest("base64url");
        if (computed !== entry.codeChallenge) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              error: "invalid_grant",
              error_description: "PKCE verification failed",
            }),
          );
          return;
        }
      }

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          access_token: entry.accessToken,
          refresh_token: entry.refreshToken,
          scope: entry.scope,
          token_type: "Bearer",
          expires_in: 3600,
        }),
      );
      return;
    }

    if (req.method === "GET" && url.pathname === "/userinfo") {
      const auth = req.headers.authorization || "";
      if (!auth.startsWith("Bearer ")) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "unauthorized" }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          sub: "mock-sub-12345",
          email: "e2e@example.com",
          name: "E2E User",
          picture: "https://example.com/avatar.png",
          email_verified: true,
        }),
      );
      return;
    }

    if (req.method === "POST" && url.pathname === "/revoke") {
      const params = new URLSearchParams(bodyStr);
      revokedTokens.push(params.get("token"));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    res.writeHead(404);
    res.end("Not found");
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        issuedCodes,
        revokedTokens,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

function seedE2EGeminiRoot(rootDir) {
  const cliDir = path.join(rootDir, "antigravity-cli");
  const ideDir = path.join(rootDir, "antigravity");
  fs.mkdirSync(path.join(cliDir, "conversations"), { recursive: true });
  fs.mkdirSync(
    path.join(cliDir, "brain", "chat-cli-1", ".system_generated", "logs"),
    { recursive: true },
  );
  fs.mkdirSync(path.join(cliDir, "brain", "chat-cli-1", "artifacts"), {
    recursive: true,
  });
  fs.mkdirSync(path.join(cliDir, "annotations"), { recursive: true });
  fs.mkdirSync(path.join(cliDir, "implicit"), { recursive: true });
  fs.mkdirSync(path.join(ideDir, "conversations"), { recursive: true });
  fs.mkdirSync(
    path.join(ideDir, "brain", "chat-ide-1", ".system_generated", "logs"),
    { recursive: true },
  );
  fs.mkdirSync(path.join(rootDir, "config", "skills", "e2e-skill"), {
    recursive: true,
  });

  fs.writeFileSync(
    path.join(rootDir, "projects.json"),
    JSON.stringify({
      projects: {
        "/foreign/machine/project-alpha": "project-alpha",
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
    0x0a, 0x05, 0x68, 0x65, 0x6c, 0x6c, 0x6f, 0x00, 0xff,
  ]);
  sdb
    .prepare(
      `
    INSERT INTO conversation_summaries (
      conversation_id, title, preview, step_count, last_modified_time, workspace_uris,
      status, source, project_id, agent_name, parent_conversation_id, nesting_depth,
      battle_id, winning_conversation_id, not_fully_idle, killed,
      last_user_input_time, last_user_input_step_index, app_data_dir, raw_summary, group_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
    )
    .run(
      "chat-cli-1",
      "Alpha Architecture Discussion",
      "UniqueAlphaKeyword",
      4,
      "2026-11-29T10:00:00.000Z",
      '["file:///foreign/machine/project-alpha"]',
      "idle",
      "cli",
      "project-alpha",
      "antigravity",
      "",
      0,
      "",
      "",
      0,
      0,
      "2026-11-29T09:59:00.000Z",
      1,
      "antigravity-cli",
      rawBlob,
      "",
    );

  sdb
    .prepare(
      `
    INSERT INTO conversations_fts (
      conversation_id, chunk_index, chunk_first_step, chunk_last_step,
      last_modified_time, step_count, last_step_created_at, archived,
      user_step_byte_offsets, agent_step_byte_offsets,
      title, workspace, project, user_body, agent_body
    ) VALUES (?, 0, 0, 1, ?, 4, ?, 0, ?, ?, ?, ?, ?, ?, ?)
  `,
    )
    .run(
      "chat-cli-1",
      "2026-11-29T10:00:00.000Z",
      "2026-11-29T10:00:00.000Z",
      "[[0,10]]",
      "[[11,25]]",
      "Alpha Architecture Discussion",
      "/foreign/machine/project-alpha",
      "project-alpha",
      "How does UniqueAlphaKeyword work?",
      "UniqueAlphaKeyword works cleanly.",
    );
  sdb.close();

  fs.writeFileSync(
    path.join(cliDir, "conversations", "chat-cli-1.pb"),
    Buffer.from("cli-pb-bytes"),
  );
  fs.writeFileSync(
    path.join(
      cliDir,
      "brain",
      "chat-cli-1",
      ".system_generated",
      "logs",
      "transcript.jsonl",
    ),
    `${JSON.stringify({ role: "user", content: "How does UniqueAlphaKeyword work?" })}\n${JSON.stringify({ role: "assistant", content: "UniqueAlphaKeyword works cleanly." })}\n`,
  );
  fs.writeFileSync(
    path.join(cliDir, "brain", "chat-cli-1", "artifacts", "spec.md"),
    "# Alpha Spec\nDetailed design.",
  );
  fs.writeFileSync(
    path.join(cliDir, "annotations", "chat-cli-1.pbtxt"),
    'notes: "e2e"',
  );
  fs.writeFileSync(
    path.join(cliDir, "implicit", "chat-cli-1.pb"),
    Buffer.from("implicit"),
  );

  // IDE .pb chat (not in initial FTS5)
  fs.writeFileSync(
    path.join(ideDir, "conversations", "chat-ide-1.pb"),
    Buffer.from("ide-pb-bytes"),
  );
  fs.writeFileSync(
    path.join(
      ideDir,
      "brain",
      "chat-ide-1",
      ".system_generated",
      "logs",
      "transcript.jsonl",
    ),
    `${JSON.stringify({ role: "user", content: "UniqueIdeKeyword prompt" })}\n`,
  );

  // User skill
  fs.writeFileSync(
    path.join(rootDir, "config", "skills", "e2e-skill", "SKILL.md"),
    "---\nname: e2e-skill\ndescription: E2E test skill\n---\n# E2E Skill\n",
  );
}

function readSseEvents(url, cookieHeader, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const events = [];
    const req = http.get(
      url,
      { headers: cookieHeader ? { Cookie: cookieHeader } : {} },
      (res) => {
        if (res.statusCode !== 200) {
          clearTimeout(timer);
          req.destroy();
          reject(new Error(`SSE unexpected HTTP ${res.statusCode}`));
          return;
        }
        let buffer = "";
        res.on("data", (chunk) => {
          buffer += chunk.toString("utf8");
          const parts = buffer.split("\n\n");
          buffer = parts.pop() || "";
          for (const part of parts) {
            const lines = part.split("\n");
            let eventName = "message";
            let dataStr = "";
            for (const line of lines) {
              if (line.startsWith("event:")) eventName = line.slice(6).trim();
              if (line.startsWith("data:")) dataStr += line.slice(5).trim();
            }
            if (dataStr) {
              const parsed = JSON.parse(dataStr);
              events.push({ event: eventName, data: parsed });
              if (
                eventName === "completed" ||
                eventName === "failed" ||
                eventName === "cancelled"
              ) {
                clearTimeout(timer);
                req.destroy();
                resolve(events);
              }
            }
          }
        });
        res.on("error", (err) => {
          clearTimeout(timer);
          reject(err);
        });
      },
    );
    const timer = setTimeout(() => {
      req.destroy();
      reject(
        new Error(
          `SSE timeout after ${timeoutMs}ms. Received: ${JSON.stringify(events)}`,
        ),
      );
    }, timeoutMs);
  });
}

describe("Phase 5 Real-HTTP Simulated E2E Flow", () => {
  let tmpRoot;
  let mockGoogle;
  let hubDb;
  let secretStore;
  let driveAdapter;
  let app;
  let httpServer;
  let baseUrl;
  let origEnv;

  beforeEach(async () => {
    origEnv = process.env.ANTIGRAVITY_DATA_DIR;
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-p5-e2e-"));
    process.env.ANTIGRAVITY_DATA_DIR = tmpRoot;
    seedE2EGeminiRoot(tmpRoot);

    mockGoogle = await startMockGoogleOAuthServer();
    hubDb = openHubDb({ rootDir: tmpRoot });
    secretStore = createSecretStore({
      rootDir: tmpRoot,
      env: {
        ...process.env,
        ANTIGRAVITY_MASTER_KEY_FILE: path.join(
          tmpRoot,
          "antigravity-hub",
          "master.key",
        ),
      },
    });
    driveAdapter = createFakeDriveAdapter();

    const oauthProvider = createDefaultOAuthProvider({
      tokenUrl: `${mockGoogle.baseUrl}/token`,
      userInfoUrl: `${mockGoogle.baseUrl}/userinfo`,
      revokeUrl: `${mockGoogle.baseUrl}/revoke`,
    });

    app = createApp({
      rootDir: tmpRoot,
      hubDb,
      secretStore,
      oauthProvider,
      driveAdapter,
      env: {
        ANTIGRAVITY_GOOGLE_CLIENT_ID: "mock-client-id",
        ANTIGRAVITY_GOOGLE_CLIENT_SECRET: "mock-client-secret",
      },
    });

    await new Promise((resolve) => {
      httpServer = app.listen(0, "127.0.0.1", () => {
        const { port } = httpServer.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  afterEach(async () => {
    clearArtifactCache();
    clearStorageCache(tmpRoot);
    closeSummariesConnections();
    closeAllConnections();
    if (httpServer) {
      await new Promise((r) => httpServer.close(() => r()));
    }
    if (mockGoogle) {
      await mockGoogle.close();
    }
    if (origEnv === undefined) delete process.env.ANTIGRAVITY_DATA_DIR;
    else process.env.ANTIGRAVITY_DATA_DIR = origEnv;
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it("executes full simulated Web + Electron OAuth, Drive Connect, Encrypted SSE Backup, Delete, Remapped Restore, Rollback & Disconnect", async () => {
    const agent = request.agent(baseUrl);

    // 1. Unauthenticated access rejected
    const unauthRes = await agent.get("/api/conversations");
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.body.error.code).toBe("UNAUTHENTICATED");

    // 2. Untrusted Origin mutating request blocked
    const originRes = await agent
      .post("/api/auth/signout")
      .set("Origin", "https://evil.example.com");
    expect(originRes.status).toBe(403);
    expect(originRes.body.error.code).toBe("FORBIDDEN_ORIGIN");

    // 3. Web OAuth Sign-In with PKCE S256
    const googleStart = await agent.get(
      "/api/auth/google?mode=web&redirectTo=/sync",
    );
    expect(googleStart.status).toBe(302);
    const authUrl = new URL(googleStart.headers.location);
    const state = authUrl.searchParams.get("state");
    const codeChallenge = authUrl.searchParams.get("code_challenge");
    expect(authUrl.searchParams.get("code_challenge_method")).toBe("S256");

    mockGoogle.issuedCodes.set("web-auth-code", {
      codeChallenge,
      accessToken: "web-access-token",
      refreshToken: null,
      scope: "openid email profile",
    });

    const cbRes = await agent.get(
      `/api/auth/callback/google?code=web-auth-code&state=${encodeURIComponent(state)}`,
    );
    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.location).toBe("/sync");

    const sessionRes = await agent.get("/api/auth/session");
    expect(sessionRes.status).toBe(200);
    expect(sessionRes.body.authenticated).toBe(true);
    expect(sessionRes.body.user.email).toBe("e2e@example.com");

    const csrfRes = await agent.get("/api/auth/csrf");
    expect(csrfRes.status).toBe(200);
    const csrfToken = csrfRes.body.csrfToken;
    expect(csrfToken).toBeTruthy();

    // Verify master.key 0600 permissions on POSIX filesystems
    const keyStat = fs.statSync(
      path.join(tmpRoot, "antigravity-hub", "master.key"),
    );
    if (process.platform !== "win32") {
      expect(keyStat.mode & 0o777).toBe(0o600);
    }

    // 4. Electron OAuth Sign-In transaction (tx -> callback -> poll -> claim)
    const txRes = await request(baseUrl).post("/api/auth/tx").send({});
    expect(txRes.status).toBe(201);
    const { txId, txSecret, authUrl: electronAuthUrlStr } = txRes.body;
    const electronAuthUrl = new URL(electronAuthUrlStr);
    mockGoogle.issuedCodes.set("electron-auth-code", {
      codeChallenge: electronAuthUrl.searchParams.get("code_challenge"),
      accessToken: "electron-access-token",
      refreshToken: null,
      scope: "openid email profile",
    });

    const electronCb = await request(baseUrl).get(
      `/api/auth/callback/google?code=electron-auth-code&state=${encodeURIComponent(electronAuthUrl.searchParams.get("state"))}`,
    );
    expect(electronCb.status).toBe(200);

    const pollRes = await request(baseUrl)
      .get(`/api/auth/tx/${txId}`)
      .set("X-Tx-Secret", txSecret);
    expect(pollRes.status).toBe(200);
    expect(pollRes.body.status).toBe("completed");

    const claimRes = await request(baseUrl)
      .post(`/api/auth/tx/${txId}/claim`)
      .send({ txSecret });
    expect(claimRes.status).toBe(200);
    expect(claimRes.body.sessionToken).toBeTruthy();

    // 5. Drive Connect via Web flow
    const driveStart = await agent.get(
      "/api/integrations/google-drive?mode=web&redirectTo=/sync",
    );
    expect(driveStart.status).toBe(302);
    const driveAuthUrl = new URL(driveStart.headers.location);
    mockGoogle.issuedCodes.set("drive-auth-code", {
      codeChallenge: driveAuthUrl.searchParams.get("code_challenge"),
      accessToken: "drive-access-token",
      refreshToken: "secret-drive-refresh-token",
      scope: "openid email profile https://www.googleapis.com/auth/drive.file",
    });

    const driveCb = await agent.get(
      `/api/integrations/google-drive/callback?code=drive-auth-code&state=${encodeURIComponent(driveAuthUrl.searchParams.get("state"))}`,
    );
    expect(driveCb.status).toBe(302);
    expect(driveCb.headers.location).toContain("drive_connected=1");

    const driveStatus = await agent.get(
      "/api/integrations/google-drive/status",
    );
    expect(driveStatus.status).toBe(200);
    expect(driveStatus.body.connected).toBe(true);

    // Ensure hub.db has encrypted token, never plaintext
    const hubDbBytes = fs
      .readFileSync(path.join(tmpRoot, "antigravity-hub", "hub.db"))
      .toString("utf8");
    expect(hubDbBytes).not.toContain("secret-drive-refresh-token");

    // 6. Verify inventory additive metadata
    const invRes = await agent.get("/api/sync/inventory");
    expect(invRes.status).toBe(200);
    const cliChat = invRes.body.chats.find(
      (c) => c.conversationId === "chat-cli-1",
    );
    expect(cliChat).toBeTruthy();
    expect(cliChat.estimatedBytes).toBeGreaterThan(0);
    expect(typeof cliChat.subagentCount).toBe("number");
    const specArt = invRes.body.artifacts.find((a) => a.name === "spec.md");
    expect(specArt.conversationTitle).toBe("Alpha Architecture Discussion");
    const skillItem = invRes.body.skills.find((s) => s.slug === "e2e-skill");
    expect(skillItem.fileCount).toBeGreaterThanOrEqual(1);
    expect(skillItem.size).toBeGreaterThan(0);

    // 7. Configure encryption & retention, then start encrypted backup + real SSE stream
    const cfgRes = await agent
      .patch("/api/sync/config")
      .set("X-CSRF-Token", csrfToken)
      .send({
        encryptionEnabled: true,
        passphrase: "StrongE2EPassphrase!99",
        rememberPassphrase: false,
        rollbackMaxAgeDays: 14,
        rollbackKeepLastN: 3,
      });
    expect(cfgRes.status).toBe(200);
    expect(cfgRes.body.rollbackMaxAgeDays).toBe(14);
    expect(cfgRes.body.rollbackKeepLastN).toBe(3);

    const backupStart = await agent
      .post("/api/backups")
      .set("X-CSRF-Token", csrfToken)
      .send({
        selectionMode: "all",
        includeSubagents: true,
        passphrase: "StrongE2EPassphrase!99",
      });
    expect(backupStart.status).toBe(202);
    const { jobId } = backupStart.body;

    // Extract session cookie from agent request for http.get SSE
    const cookieProbe = await agent.get("/api/auth/session");
    const cookieHeader =
      cookieProbe.req?.getHeader?.("cookie") ||
      agent.jar
        .getCookies({
          domain: "127.0.0.1",
          path: "/",
          secure: false,
          script: false,
        })
        .map((c) => `${c.name}=${c.value}`)
        .join("; ");

    const sseEvents = await readSseEvents(
      `${baseUrl}/api/sync/jobs/${jobId}/events`,
      cookieHeader,
    );
    const completedEvt = sseEvents.find((e) => e.event === "completed");
    expect(completedEvt).toBeTruthy();

    const snapsRes = await agent.get("/api/sync/snapshots");
    expect(snapsRes.status).toBe(200);
    expect(snapsRes.body.snapshots.length).toBe(1);
    const snapshot = snapsRes.body.snapshots[0];
    expect(snapshot.encrypted).toBe(true);
    expect(snapshot.machineName).toBeTruthy();

    // 8. Delete local conversations/artifacts/skills and verify missing
    fs.rmSync(
      path.join(tmpRoot, "antigravity-cli", "conversations", "chat-cli-1.pb"),
    );
    fs.rmSync(path.join(tmpRoot, "antigravity-cli", "brain", "chat-cli-1"), {
      recursive: true,
      force: true,
    });
    fs.rmSync(
      path.join(tmpRoot, "antigravity", "conversations", "chat-ide-1.pb"),
    );
    fs.rmSync(path.join(tmpRoot, "antigravity", "brain", "chat-ide-1"), {
      recursive: true,
      force: true,
    });
    fs.rmSync(path.join(tmpRoot, "config", "skills", "e2e-skill"), {
      recursive: true,
      force: true,
    });
    const sdbDel = new Database(
      path.join(tmpRoot, "antigravity-cli", "conversation_summaries.db"),
    );
    sdbDel.exec(
      "DELETE FROM conversation_summaries; DELETE FROM conversations_fts;",
    );
    sdbDel.close();
    getSummariesDb({ refresh: true, rootDir: tmpRoot });

    // 9. Dry-run preview: invalid passphrase first, then valid passphrase
    const badPreview = await agent
      .post("/api/restore/preview")
      .set("X-CSRF-Token", csrfToken)
      .send({
        snapshotId: snapshot.snapshotId,
        selectionMode: "all",
        passphrase: "wrong-password",
      });
    expect(badPreview.status).toBe(400);
    expect(badPreview.body.error.code).toBe("INVALID_PASSPHRASE");

    const previewRes = await agent
      .post("/api/restore/preview")
      .set("X-CSRF-Token", csrfToken)
      .send({
        snapshotId: snapshot.snapshotId,
        selectionMode: "all",
        passphrase: "StrongE2EPassphrase!99",
      });
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.unmappedPrefixes).toContain("/foreign/machine");

    // 10. Execute restore with pathRemaps
    const localProjectDir = path.join(tmpRoot, "local-work", "project-alpha");
    fs.mkdirSync(localProjectDir, { recursive: true });
    const execRes = await agent
      .post("/api/restore/execute")
      .set("X-CSRF-Token", csrfToken)
      .send({
        planId: previewRes.body.planId,
        conflictPolicy: "overwrite_newer",
        pathRemaps: [
          {
            fromPrefix: "/foreign/machine",
            toPrefix: path.join(tmpRoot, "local-work"),
          },
        ],
        passphrase: "StrongE2EPassphrase!99",
      });
    expect(execRes.status).toBe(202);
    const restoreSse = await readSseEvents(
      `${baseUrl}/api/sync/jobs/${execRes.body.jobId}/events`,
      cookieHeader,
    );
    expect(restoreSse.find((e) => e.event === "completed")).toBeTruthy();

    // 11. Verify post-restore parity
    const searchCli = await agent.get("/api/search?q=UniqueAlphaKeyword");
    expect(searchCli.status).toBe(200);
    expect(
      searchCli.body.data.some(
        (r) => (r.conversation_id || r.conversationId) === "chat-cli-1",
      ),
    ).toBe(true);

    const transcriptRes = await agent.get(
      "/api/conversations/chat-cli-1/transcript",
    );
    expect(transcriptRes.status).toBe(200);

    const ideTranscriptRes = await agent.get(
      "/api/conversations/chat-ide-1/transcript",
    );
    expect(ideTranscriptRes.status).toBe(200);

    const skillsRes = await agent.get("/api/skills");
    expect(skillsRes.status).toBe(200);
    const skillsList = skillsRes.body.data || skillsRes.body.skills || [];
    expect(
      skillsList.some((s) => s.slug === "e2e-skill" || s.name === "e2e-skill"),
    ).toBe(true);

    const projectsJson = JSON.parse(
      fs.readFileSync(path.join(tmpRoot, "projects.json"), "utf8"),
    );
    expect(Object.keys(projectsJson.projects)).toContain(localProjectDir);

    const integrity = verifySqliteIntegrity(
      path.join(tmpRoot, "antigravity-cli", "conversation_summaries.db"),
      { full: true },
    );
    expect(integrity.ok).toBe(true);
    expect(integrity.result).toBe("ok");

    // 12. Manual rollback + manual prune + Drive disconnect + Sign-Out
    const rbRes = await agent
      .post(`/api/restore/jobs/${execRes.body.restoreId}/rollback`)
      .set("X-CSRF-Token", csrfToken)
      .send({});
    expect(rbRes.status).toBe(200);
    expect(rbRes.body.status).toBe("rolled_back");

    const pruneRes = await agent
      .post("/api/restore/rollback-prune")
      .set("X-CSRF-Token", csrfToken)
      .send({});
    expect(pruneRes.status).toBe(200);
    expect(Array.isArray(pruneRes.body.pruned)).toBe(true);

    const discRes = await agent
      .post("/api/integrations/google-drive/disconnect")
      .set("X-CSRF-Token", csrfToken)
      .send({});
    expect(discRes.status).toBe(200);
    expect(discRes.body.connected).toBe(false);
    expect(mockGoogle.revokedTokens).toContain("secret-drive-refresh-token");

    const delCfg = await agent
      .delete("/api/auth/config")
      .set("X-CSRF-Token", csrfToken);
    expect(delCfg.status).toBe(404);

    const signOutRes = await agent
      .post("/api/auth/signout")
      .set("X-CSRF-Token", csrfToken)
      .send({});
    expect(signOutRes.status).toBe(200);
    const afterSignOut = await agent.get("/api/conversations");
    expect(afterSignOut.status).toBe(401);
  }, 30000);
});
