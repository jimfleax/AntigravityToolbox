import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import Database from "better-sqlite3";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { closeHubConnections } from "../../src/db/hubConnection.js";
import { closeAllConnections } from "../../src/db/connection.js";

function createValidSummariesDbFile(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  try {
    db.exec(`
      CREATE TABLE conversation_summaries (
        conversation_id TEXT PRIMARY KEY,
        title TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE conversation_parents (
        conversation_id TEXT PRIMARY KEY,
        parent_id TEXT NOT NULL
      ) WITHOUT ROWID;
      CREATE VIRTUAL TABLE conversations_fts USING fts5(title);
    `);
  } finally {
    db.close();
  }
}

describe("Boot Preflight API (GET /api/system/preflight)", () => {
  let tempDir;

  beforeEach(() => {
    tempDir = path.join(
      os.tmpdir(),
      `agy-preflight-test-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    );
  });

  afterEach(() => {
    closeAllConnections();
    closeHubConnections();
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("is publicly accessible without auth and reports DATA_DIR_MISSING without creating the missing root", async () => {
    const missingRoot = path.join(tempDir, "nonexistent-gemini-root");
    const app = createApp({ rootDir: missingRoot });

    const res = await request(app).get("/api/system/preflight");

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.ready).toBe(false);
    expect(res.body.status).toBe("unready");
    expect(res.body.reason).toBe("DATA_DIR_MISSING");
    expect(res.body.severity).toBe("warning");
    expect(res.body.title).toBeTruthy();
    expect(res.body.message).toBeTruthy();
    expect(res.body.tip).toBeTruthy();
    expect(res.body.missingLabels).toContain("Antigravity data folder");

    // Must not pollute disk by creating ~/.gemini/antigravity-hub before Antigravity exists
    expect(fs.existsSync(missingRoot)).toBe(false);
    // Must not leak raw filesystem paths on an unauthenticated endpoint
    expect(JSON.stringify(res.body)).not.toContain(tempDir);
  });

  it("reports DATA_DIR_MISSING when root folder exists but has no Antigravity surfaces", async () => {
    fs.mkdirSync(tempDir, { recursive: true });
    const app = createApp({ rootDir: tempDir });

    const res = await request(app).get("/api/system/preflight");

    expect(res.status).toBe(200);
    expect(res.body.ready).toBe(false);
    expect(res.body.reason).toBe("DATA_DIR_MISSING");
  });

  it("reports INDEX_MISSING when CLI surface exists without conversation_summaries.db", async () => {
    fs.mkdirSync(path.join(tempDir, "antigravity-cli", "conversations"), {
      recursive: true,
    });
    fs.mkdirSync(path.join(tempDir, "antigravity-cli", "brain"), {
      recursive: true,
    });
    const app = createApp({ rootDir: tempDir });

    const res = await request(app).get("/api/system/preflight");

    expect(res.status).toBe(200);
    expect(res.body.ready).toBe(false);
    expect(res.body.reason).toBe("INDEX_MISSING");
    expect(res.body.missingLabels).toContain("Session history index");
  });

  it("reports INDEX_UNREADABLE when conversation_summaries.db is corrupt or invalid", async () => {
    const cliDir = path.join(tempDir, "antigravity-cli");
    fs.mkdirSync(path.join(cliDir, "conversations"), { recursive: true });
    fs.mkdirSync(path.join(cliDir, "brain"), { recursive: true });
    fs.writeFileSync(
      path.join(cliDir, "conversation_summaries.db"),
      "not a valid sqlite database",
    );
    const app = createApp({ rootDir: tempDir });

    const res = await request(app).get("/api/system/preflight");

    expect(res.status).toBe(200);
    expect(res.body.ready).toBe(false);
    expect(res.body.reason).toBe("INDEX_UNREADABLE");
    expect(res.body.severity).toBe("error");
    expect(res.body.missingLabels).toContain("Readable session index");
  });

  it("reports WORKSPACE_DIRS_MISSING when summaries DB is valid but conversations/brain folders are absent", async () => {
    const cliDir = path.join(tempDir, "antigravity-cli");
    createValidSummariesDbFile(path.join(cliDir, "conversation_summaries.db"));
    const app = createApp({ rootDir: tempDir });

    const res = await request(app).get("/api/system/preflight");

    expect(res.status).toBe(200);
    expect(res.body.ready).toBe(false);
    expect(res.body.reason).toBe("WORKSPACE_DIRS_MISSING");
    expect(res.body.missingLabels).toContain("Conversation records folder");
    expect(res.body.missingLabels).toContain("Workspace artifacts folder");
  });

  it("reports ready=true once crucial paths exist and promotes deferred hub.db", async () => {
    const missingRoot = path.join(tempDir, "late-init-root");
    const app = createApp({ rootDir: missingRoot });

    const initialRes = await request(app).get("/api/system/preflight");
    expect(initialRes.body.ready).toBe(false);
    expect(app.locals._hubDbDeferred).toBe(true);

    // Simulate user initializing Antigravity while app is open
    const cliDir = path.join(missingRoot, "antigravity-cli");
    createValidSummariesDbFile(path.join(cliDir, "conversation_summaries.db"));
    fs.mkdirSync(path.join(cliDir, "conversations"), { recursive: true });
    fs.mkdirSync(path.join(cliDir, "brain"), { recursive: true });

    const retryRes = await request(app).get("/api/system/preflight");
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.ready).toBe(true);
    expect(retryRes.body.status).toBe("ready");
    expect(retryRes.body.reason).toBe("READY");
    expect(app.locals._hubDbDeferred).toBe(false);
    expect(
      fs.existsSync(path.join(missingRoot, "antigravity-hub", "hub.db")),
    ).toBe(true);
  });
});
