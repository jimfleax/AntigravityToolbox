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
import { clearArtifactCache } from "../../src/services/artifactService.js";

describe("Artifacts API Endpoints (/api/artifacts, /api/artifacts/content, /api/artifacts/raw)", () => {
  let app;
  let authed;
  let hubDb;
  let testDb;
  let tempDir;
  let cliBrainDir;

  beforeEach(async () => {
    testDb = createTestDb();
    hubDb = createTestHubDb();
    const secretStore = createTestSecretStore();
    const auth = await createAuthenticatedSession(hubDb, secretStore);
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-artifacts-api-test-"));
    cliBrainDir = path.join(tempDir, "antigravity-cli", "brain");
    fs.mkdirSync(cliBrainDir, { recursive: true });

    if (clearArtifactCache) {
      clearArtifactCache();
    }

    // Seed test artifacts for conv-root-1
    const conv1Dir = path.join(cliBrainDir, "conv-root-1");
    const scratchDir = path.join(conv1Dir, "scratch");
    fs.mkdirSync(scratchDir, { recursive: true });

    fs.writeFileSync(
      path.join(conv1Dir, "api_migration_plan.md"),
      "# API Migration Plan\nSteps to migrate endpoints.",
    );
    fs.writeFileSync(
      path.join(conv1Dir, "api_migration_plan.md.metadata.json"),
      JSON.stringify({
        summary: "Migration guide for v2 endpoints",
        userFacing: true,
      }),
    );
    fs.writeFileSync(
      path.join(scratchDir, "schema.json"),
      JSON.stringify({
        type: "object",
        properties: { id: { type: "string" } },
      }),
    );

    app = createApp({
      db: testDb,
      rootDir: tempDir,
      hubDb,
      secretStore,
    });
    authed = createAuthedAgent(app, auth);
  });

  afterEach(() => {
    hubDb?.close();
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {}
    if (clearArtifactCache) {
      clearArtifactCache();
    }
  });

  describe("GET /api/artifacts", () => {
    it("returns catalog of artifacts matching contract", async () => {
      const res = await authed.get("/api/artifacts");
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("data");
      expect(res.body).toHaveProperty("pagination");
      expect(res.body).toHaveProperty("stats");
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.pagination.total).toBe(2);
      expect(res.body.stats.total).toBe(2);

      const plan = res.body.data.find(
        (a) => a.name === "api_migration_plan.md",
      );
      expect(plan).toBeDefined();
      expect(plan.category).toBe("plan");
      expect(plan.project_name).toBe("EmitDocs");
      expect(plan.conversation_title).toBe("Fix auth middleware bug");
    });

    it("filters artifacts by category", async () => {
      const res = await authed.get("/api/artifacts?category=plan");
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].name).toBe("api_migration_plan.md");
    });

    it("filters artifacts by search query", async () => {
      const res = await authed.get("/api/artifacts?search=migration");
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].name).toBe("api_migration_plan.md");
    });

    it("filters artifacts by project", async () => {
      const res = await authed.get("/api/artifacts?project=EmitDocs");
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(2);

      const nonExistent = await authed.get(
        "/api/artifacts?project=NoSuchProject",
      );
      expect(nonExistent.status).toBe(200);
      expect(nonExistent.body.data.length).toBe(0);
    });

    it("includes hasMore and nextPage for infinite scroll pagination", async () => {
      const page1 = await authed.get("/api/artifacts?page=1&pageSize=1");
      expect(page1.status).toBe(200);
      expect(page1.body.data).toHaveLength(1);
      expect(page1.body.pagination).toMatchObject({
        page: 1,
        pageSize: 1,
        total: 2,
        totalPages: 2,
        hasMore: true,
        nextPage: 2,
      });

      const page2 = await authed.get("/api/artifacts?page=2&pageSize=1");
      expect(page2.status).toBe(200);
      expect(page2.body.data).toHaveLength(1);
      expect(page2.body.pagination).toMatchObject({
        page: 2,
        pageSize: 1,
        total: 2,
        totalPages: 2,
        hasMore: false,
        nextPage: null,
      });
    });
  });

  describe("GET /api/artifacts/content", () => {
    it("returns 400 when missing conversationId or path query params", async () => {
      const res1 = await authed.get("/api/artifacts/content");
      expect(res1.status).toBe(400);

      const res2 = await authed.get(
        "/api/artifacts/content?conversationId=conv-root-1",
      );
      expect(res2.status).toBe(400);
    });

    it("returns file content and metadata for valid artifact", async () => {
      const res = await authed.get(
        "/api/artifacts/content?conversationId=conv-root-1&path=api_migration_plan.md",
      );
      expect(res.status).toBe(200);
      expect(res.body.conversation_id).toBe("conv-root-1");
      expect(res.body.name).toBe("api_migration_plan.md");
      expect(res.body.content).toContain("# API Migration Plan");
      expect(res.body.metadata.summary).toBe(
        "Migration guide for v2 endpoints",
      );
    });

    it("returns 404 for missing artifact", async () => {
      const res = await authed.get(
        "/api/artifacts/content?conversationId=conv-root-1&path=nonexistent.md",
      );
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("ARTIFACT_NOT_FOUND");
    });

    it("returns 403 for path traversal attempt", async () => {
      const res = await authed.get(
        "/api/artifacts/content?conversationId=conv-root-1&path=../../etc/passwd",
      );
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN_PATH");
    });

    it("returns nested scratch artifact content and rejects null-byte paths with 400", async () => {
      const okRes = await authed.get(
        "/api/artifacts/content?conversationId=conv-root-1&path=scratch/schema.json",
      );
      expect(okRes.status).toBe(200);
      expect(okRes.body.relative_path).toBe("scratch/schema.json");
      expect(okRes.body.category).toBe("scratch");
      expect(JSON.parse(okRes.body.content)).toEqual({
        type: "object",
        properties: { id: { type: "string" } },
      });

      const badRes = await authed.get(
        "/api/artifacts/content?conversationId=conv-root-1&path=scratch%2Fschema.json%00.txt",
      );
      expect(badRes.status).toBe(400);
      expect(badRes.body.error.code).toBe("INVALID_PATH");
    });
  });

  describe("GET /api/artifacts/raw", () => {
    it("streams raw file content with correct Content-Type", async () => {
      const res = await authed.get(
        "/api/artifacts/raw?conversationId=conv-root-1&path=api_migration_plan.md",
      );
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toContain("text/markdown");
      expect(res.text).toContain("# API Migration Plan");
    });

    it("streams nested scratch file and returns 404 for missing raw artifact", async () => {
      const okRes = await authed.get(
        "/api/artifacts/raw?conversationId=conv-root-1&path=scratch/schema.json",
      );
      expect(okRes.status).toBe(200);
      expect(okRes.headers["content-type"]).toContain("application/json");
      expect(okRes.text).toContain('"properties"');

      const missingRes = await authed.get(
        "/api/artifacts/raw?conversationId=conv-root-1&path=scratch/missing.json",
      );
      expect(missingRes.status).toBe(404);
      expect(missingRes.body.error.code).toBe("ARTIFACT_NOT_FOUND");
    });

    it("returns 403 for path traversal in raw endpoint", async () => {
      const res = await authed.get(
        "/api/artifacts/raw?conversationId=conv-root-1&path=../../package.json",
      );
      expect(res.status).toBe(403);
    });
  });
});
