import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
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

describe("Phase 4 Operations API Integration Tests", () => {
  let app;
  let authed;
  let hubDb;
  let testDb;
  let tempDir;
  let mockPresenceLocks;

  beforeEach(async () => {
    testDb = createTestDb();
    hubDb = createTestHubDb();
    const secretStore = createTestSecretStore();
    const auth = await createAuthenticatedSession(hubDb, secretStore);
    mockPresenceLocks = new Set(["conv-root-1"]);
    tempDir = path.join(
      os.tmpdir(),
      `agy-phase4-test-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    );
    fs.mkdirSync(tempDir, { recursive: true });

    // Seed mock transcript for conv-root-1
    const brainDir = path.join(
      tempDir,
      "antigravity-cli",
      "brain",
      "conv-root-1",
      ".system_generated",
      "logs",
    );
    fs.mkdirSync(brainDir, { recursive: true });
    fs.writeFileSync(
      path.join(brainDir, "transcript.jsonl"),
      [
        JSON.stringify({
          type: "USER_INPUT",
          content: "<USER_REQUEST>Fix auth middleware bug</USER_REQUEST>",
          created_at: "2026-11-12T17:55:00Z",
        }),
        JSON.stringify({
          type: "PLANNER_RESPONSE",
          content: "I have examined auth middleware.",
          thinking: "Checking JWT verification logic",
          tool_calls: [
            {
              name: "run_command",
              args: { CommandLine: "npm test" },
            },
          ],
          created_at: "2026-11-12T17:56:00Z",
        }),
      ].join("\n"),
    );

    const mockSpawn = vi.fn().mockReturnValue({
      pid: 44444,
      on: vi.fn(),
      unref: vi.fn(),
    });

    app = createApp({
      db: testDb,
      presenceLocks: mockPresenceLocks,
      rootDir: tempDir,
      spawnFn: mockSpawn,
      hubDb,
      secretStore,
    });
    authed = createAuthedAgent(app, auth);
  });

  afterEach(() => {
    hubDb?.close();
    if (testDb && testDb.close) {
      try {
        testDb.close();
      } catch {}
    }
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe("GET /api/conversations/:id", () => {
    it("returns 200 with full metadata and operations links for valid ID", async () => {
      const res = await authed.get("/api/conversations/conv-root-1");
      expect(res.status).toBe(200);
      expect(res.body.conversation_id).toBe("conv-root-1");
      expect(res.body.title).toBe("Fix auth middleware bug");
      expect(res.body.has_presence_lock).toBe(true);
      expect(res.body.operations).toEqual({
        resume_command: "agy --conversation conv-root-1",
        deep_link: "conversation://conv-root-1",
        export_urls: {
          markdown: "/api/conversations/conv-root-1/export?format=markdown",
          json: "/api/conversations/conv-root-1/export?format=json",
        },
      });
    });

    it("returns 404 for unknown conversation ID", async () => {
      const res = await authed.get("/api/conversations/conv-unknown-999");
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("CONVERSATION_NOT_FOUND");
    });

    it("returns 400 for path-traversal ID format", async () => {
      const res = await authed.get("/api/conversations/..%2Fbad");
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INVALID_CONVERSATION_ID");
    });
  });

  describe("GET /api/conversations/:id/export", () => {
    it("returns 200 with markdown attachment header and markdown content", async () => {
      const res = await authed.get(
        "/api/conversations/conv-root-1/export?format=markdown",
      );
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toContain("text/markdown");
      expect(res.headers["content-disposition"]).toContain(
        'attachment; filename="conversation-conv-root-1.md"',
      );
      expect(res.text).toContain("# Fix auth middleware bug");
      expect(res.text).toContain("Fix auth middleware bug");
      expect(res.text).toContain("I have examined auth middleware");
    });

    it("returns 200 with json attachment header and valid JSON payload", async () => {
      const res = await authed.get(
        "/api/conversations/conv-root-1/export?format=json",
      );
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.headers["content-disposition"]).toContain(
        'attachment; filename="conversation-conv-root-1.json"',
      );
      expect(res.body.version).toBe("1.0");
      expect(res.body.metadata.conversation_id).toBe("conv-root-1");
      expect(res.body.turns).toHaveLength(2);
      expect(res.body.turns[0].content).toBe("Fix auth middleware bug");
    });

    it("returns 400 for invalid export format", async () => {
      const res = await authed.get(
        "/api/conversations/conv-root-1/export?format=unsupported",
      );
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INVALID_EXPORT_FORMAT");
    });

    it("returns 404 if conversation transcript does not exist", async () => {
      const res = await authed.get(
        "/api/conversations/conv-root-2/export?format=markdown",
      );
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("TRANSCRIPT_NOT_FOUND");
    });
  });

  describe("POST /api/conversations/:id/launch", () => {
    it("returns 200 with command and uri", async () => {
      const res = await authed
        .post("/api/conversations/conv-root-1/launch")
        .send({ terminalCommand: "ptyxis --" });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.conversation_id).toBe("conv-root-1");
      expect(res.body.command).toBe("agy --conversation conv-root-1");
      expect(res.body.uri).toBe("conversation://conv-root-1");
    });

    it("returns 404 for unknown conversation ID", async () => {
      const res = await authed.post("/api/conversations/conv-unknown/launch");
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("CONVERSATION_NOT_FOUND");
    });

    it("returns 400 for path-traversal ID format", async () => {
      const res = await authed.post("/api/conversations/..%2Fevil/launch");
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INVALID_CONVERSATION_ID");
    });
  });

  describe("DELETE /api/conversations/:id", () => {
    it("returns 409 Conflict when conversation is active and force is not specified", async () => {
      const res = await authed.delete("/api/conversations/conv-root-1");
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("PRESENCE_LOCKED");
    });

    it("returns 200 and cascades deletion when force=true", async () => {
      // Create sample disk artifacts
      const convDbPath = path.join(
        tempDir,
        "antigravity-cli",
        "conversations",
        "conv-root-1.db",
      );
      fs.mkdirSync(path.dirname(convDbPath), { recursive: true });
      fs.writeFileSync(convDbPath, "db data");

      const res = await authed.delete(
        "/api/conversations/conv-root-1?force=true",
      );
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.deleted.database.conversation_summaries).toBe(1);
      expect(res.body.deleted.database.conversation_parents).toBe(1);

      // Verify DB row gone
      const check = testDb
        .prepare(
          "SELECT 1 FROM conversation_summaries WHERE conversation_id = ?",
        )
        .get("conv-root-1");
      expect(check).toBeUndefined();

      // Verify file gone
      expect(fs.existsSync(convDbPath)).toBe(false);
    });

    it("returns 404 when deleting non-existent conversation", async () => {
      const res = await authed.delete("/api/conversations/conv-unknown");
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("CONVERSATION_NOT_FOUND");
    });

    it("returns 400 for path traversal ID format", async () => {
      const res = await authed.delete("/api/conversations/..%2Fbad");
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INVALID_CONVERSATION_ID");
    });
  });
});
