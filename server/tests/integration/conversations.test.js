import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createApp } from "../../src/app.js";
import { createTestDb } from "../helpers/testDb.js";
import {
  createTestHubDb,
  createTestSecretStore,
  createAuthenticatedSession,
  createAuthedAgent,
} from "../helpers/testAuth.js";

describe("Conversations API Integration Tests", () => {
  let app;
  let authed;
  let hubDb;
  let testDb;
  const mockPresenceLocks = new Set(["conv-root-1"]);

  beforeEach(async () => {
    testDb = createTestDb();
    hubDb = createTestHubDb();
    const secretStore = createTestSecretStore();
    const auth = await createAuthenticatedSession(hubDb, secretStore);
    app = createApp({
      db: testDb,
      presenceLocks: mockPresenceLocks,
      hubDb,
      secretStore,
    });
    authed = createAuthedAgent(app, auth);
  });

  afterEach(() => {
    hubDb?.close();
  });

  it("GET /api/conversations returns 200 with standard schema", async () => {
    const res = await authed.get("/api/conversations");
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("data");
    expect(res.body).toHaveProperty("pagination");
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.pagination.total).toBe(4);
  });

  it("GET /api/conversations?pageSize=2 respects limit", async () => {
    const res = await authed.get("/api/conversations?pageSize=2");
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBe(2);
    expect(res.body.pagination.pageSize).toBe(2);
    expect(res.body.pagination.totalPages).toBe(2);
  });

  it("GET /api/conversations?sort=step_count&order=asc orders correctly", async () => {
    const res = await authed.get(
      "/api/conversations?sort=step_count&order=asc",
    );
    expect(res.status).toBe(200);
    const steps = res.body.data.map((d) => d.step_count);
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i]).toBeGreaterThanOrEqual(steps[i - 1]);
    }
  });

  it("GET /api/conversations?source=ide filters IDE records", async () => {
    const res = await authed.get("/api/conversations?source=ide");
    expect(res.status).toBe(200);
    expect(res.body.data.every((d) => d.source === "ide")).toBe(true);
  });

  it("GET /api/conversations?nesting=root returns only depth 0", async () => {
    const res = await authed.get("/api/conversations?nesting=root");
    expect(res.status).toBe(200);
    expect(res.body.data.every((d) => d.nesting_depth === 0)).toBe(true);
  });

  it("GET /api/conversations?status=killed filters killed records", async () => {
    const res = await authed.get("/api/conversations?status=killed");
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBe(1);
    expect(res.body.data[0].killed).toBe(true);
  });

  it("GET /api/conversations?status=active filters active locked and running records", async () => {
    const res = await authed.get("/api/conversations?status=active");
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBe(2);
    expect(res.body.data.map((d) => d.conversation_id).sort()).toEqual([
      "conv-root-1",
      "conv-root-2",
    ]);
  });

  it("GET /api/conversations?locked=true filters presence locked records", async () => {
    const res = await authed.get("/api/conversations?locked=true");
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBe(1);
    expect(res.body.data[0].conversation_id).toBe("conv-root-1");
  });

  it("GET /api/conversations returns 400 for invalid page param", async () => {
    const res = await authed.get("/api/conversations?page=invalid");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_QUERY_PARAMS");
  });

  it("GET /api/conversations/stats returns aggregate metrics", async () => {
    const res = await authed.get("/api/conversations/stats");
    expect(res.status).toBe(200);
    expect(res.body.total_conversations).toBe(4);
    expect(res.body.source_distribution).toHaveProperty("cli", 3);
    expect(res.body.source_distribution).toHaveProperty("ide", 1);
  });

  it("GET /api/conversations/:id/tree returns hierarchy tree", async () => {
    const res = await authed.get("/api/conversations/conv-root-1/tree");
    expect(res.status).toBe(200);
    expect(res.body.conversation_id).toBe("conv-root-1");
    expect(res.body.children.length).toBe(1);
    expect(res.body.children[0].conversation_id).toBe("conv-child-1a");
  });

  it("GET /api/conversations/:id/tree returns 404 for unknown conversation", async () => {
    const res = await authed.get("/api/conversations/non-existent-id/tree");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("CONVERSATION_NOT_FOUND");
  });

  it("GET /api/conversations?search=query filters by title/preview", async () => {
    const res = await authed.get("/api/conversations?search=auth%20middleware");
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.data[0].title).toContain("auth middleware");

    const emptyRes = await authed.get(
      "/api/conversations?search=no-such-phrase-exists-12345",
    );
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body.data.length).toBe(0);
    expect(emptyRes.body.pagination.total).toBe(0);
  });

  it("GET /api/projects returns project list with counts", async () => {
    const res = await authed.get("/api/projects");
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("projects");
    expect(Array.isArray(res.body.projects)).toBe(true);
    expect(res.body.total).toBeGreaterThan(0);
  });

  it("GET /api/projects supports server-side pagination and search for infinite scroll", async () => {
    const page1 = await authed.get("/api/projects?page=1&pageSize=1");
    expect(page1.status).toBe(200);
    expect(page1.body.projects).toHaveLength(1);
    expect(page1.body.pagination).toMatchObject({
      page: 1,
      pageSize: 1,
    });
    expect(typeof page1.body.pagination.hasMore).toBe("boolean");

    if (page1.body.pagination.total > 1) {
      expect(page1.body.pagination.hasMore).toBe(true);
      expect(page1.body.pagination.nextPage).toBe(2);
    }

    const filtered = await authed.get(
      "/api/projects?page=1&pageSize=10&search=EmitDocs",
    );
    expect(filtered.status).toBe(200);
    expect(filtered.body.projects.some((p) => p.name === "EmitDocs")).toBe(
      true,
    );
  });
});
