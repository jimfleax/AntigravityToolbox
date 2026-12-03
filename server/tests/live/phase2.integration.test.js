import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import { createApp } from "../../src/app.js";
import { PATHS } from "../../src/config/paths.js";
import {
  createTestHubDb,
  createTestSecretStore,
  createAuthenticatedSession,
  createAuthedAgent,
} from "../helpers/testAuth.js";

describe("Phase 2 Live Storage API Integration Test", () => {
  let app;
  let authed;
  let hubDb;

  beforeAll(async () => {
    hubDb = createTestHubDb();
    const secretStore = createTestSecretStore();
    const auth = await createAuthenticatedSession(hubDb, secretStore);
    app = createApp({ hubDb, secretStore });
    authed = createAuthedAgent(app, auth);
  });

  afterAll(() => {
    hubDb?.close();
  });

  it("GET /api/conversations against real storage returns live 1,462+ conversations", async () => {
    if (!fs.existsSync(PATHS.cli.summariesDb)) return;

    const res = await authed.get("/api/conversations?pageSize=5");
    expect(res.status).toBe(200);
    expect(res.body.pagination.total).toBeGreaterThanOrEqual(1400);
    expect(res.body.data.length).toBe(5);

    const first = res.body.data[0];
    expect(first).toHaveProperty("conversation_id");
    expect(first).toHaveProperty("project_name");
    expect(first).toHaveProperty("step_count");
    expect(first).toHaveProperty("source");
  });

  it("GET /api/conversations/stats against real storage aggregates metrics", async () => {
    if (!fs.existsSync(PATHS.cli.summariesDb)) return;

    const res = await authed.get("/api/conversations/stats");
    expect(res.status).toBe(200);
    expect(res.body.total_conversations).toBeGreaterThanOrEqual(1400);
    expect(res.body.source_distribution.cli).toBeGreaterThan(1000);
    expect(res.body.source_distribution.ide).toBeGreaterThan(100);
    expect(Array.isArray(res.body.top_projects)).toBe(true);
  });

  it("GET /api/projects against real storage discovers projects", async () => {
    if (!fs.existsSync(PATHS.cli.summariesDb)) return;

    const res = await authed.get("/api/projects");
    expect(res.status).toBe(200);
    expect(res.body.projects.length).toBeGreaterThan(0);
    expect(res.body.total).toBeGreaterThan(0);
  });
});
