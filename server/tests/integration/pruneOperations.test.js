import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createApp } from "../../src/app.js";
import { createTestDb } from "../helpers/testDb.js";
import {
  createTestHubDb,
  createTestSecretStore,
  createAuthenticatedSession,
  createAuthedAgent,
} from "../helpers/testAuth.js";

describe("POST /api/presence/prune (server/tests/pruneOperations.test.js)", () => {
  let testDb;
  let hubDb;
  let secretStore;
  let auth;
  let tempDir;
  let presenceDir;

  beforeEach(async () => {
    testDb = createTestDb();
    hubDb = createTestHubDb();
    secretStore = createTestSecretStore();
    auth = await createAuthenticatedSession(hubDb, secretStore);
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-prune-api-test-"));
    presenceDir = path.join(tempDir, "antigravity-cli", "presence");
    fs.mkdirSync(presenceDir, { recursive: true });
  });

  afterEach(() => {
    hubDb?.close();
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("prunes stale lock files and preserves held ones", async () => {
    const activeLock = path.join(presenceDir, "live-session.lock");
    const staleLock = path.join(presenceDir, "stale-session.lock");
    fs.writeFileSync(activeLock, "");
    fs.writeFileSync(staleLock, "");

    const activeStat = fs.statSync(activeLock);
    const heldInodes = new Set([activeStat.ino]);

    const app = createApp({
      db: testDb,
      rootDir: tempDir,
      heldInodes,
      hubDb,
      secretStore,
    });

    const res = await createAuthedAgent(app, auth)
      .post("/api/presence/prune")
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.prunedCount).toBe(1);
    expect(res.body.prunedLocks).toEqual(["stale-session"]);
    expect(res.body.activeCount).toBe(1);
    expect(res.body.activeLocks).toEqual(["live-session"]);

    expect(fs.existsSync(activeLock)).toBe(true);
    expect(fs.existsSync(staleLock)).toBe(false);
  });

  it("supports dryRun option without deleting files", async () => {
    const staleLock = path.join(presenceDir, "stale-session.lock");
    fs.writeFileSync(staleLock, "");

    const app = createApp({
      db: testDb,
      rootDir: tempDir,
      heldInodes: new Set(),
      hubDb,
      secretStore,
    });

    const res = await createAuthedAgent(app, auth)
      .post("/api/presence/prune")
      .send({ dryRun: true });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.dryRun).toBe(true);
    expect(res.body.prunedCount).toBe(1);
    expect(res.body.prunedLocks).toEqual(["stale-session"]);
    expect(fs.existsSync(staleLock)).toBe(true);
  });
});
