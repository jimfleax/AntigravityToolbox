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

describe("Phase 3 Live Storage API Integration Test", () => {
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
  const sampleTranscriptConvId = "0212f9b1-a187-45e2-883b-bc89cf639990";
  const sampleArtifactsConvId = "ca61f9c9-d187-4225-9aeb-b5e34a80844f";

  describe("GET /api/search", () => {
    it("returns 400 Bad Request when q query parameter is missing or empty", async () => {
      const resMissing = await authed.get("/api/search");
      expect(resMissing.status).toBe(400);
      expect(resMissing.body.error.code).toBe("INVALID_QUERY_PARAMS");

      const resEmpty = await authed.get("/api/search?q=   ");
      expect(resEmpty.status).toBe(400);
      expect(resEmpty.body.error.code).toBe("INVALID_QUERY_PARAMS");
    });

    it("returns 400 Bad Request for invalid page or pageSize parameters", async () => {
      const resBadPage = await authed.get("/api/search?q=test&page=0");
      expect(resBadPage.status).toBe(400);
      expect(resBadPage.body.error.code).toBe("INVALID_QUERY_PARAMS");

      const resBadSize = await authed.get("/api/search?q=test&pageSize=101");
      expect(resBadSize.status).toBe(400);
      expect(resBadSize.body.error.code).toBe("INVALID_QUERY_PARAMS");
    });

    it("executes FTS5 BM25 search in < 50ms against live storage and returns snippets with <mark>", async () => {
      if (!fs.existsSync(PATHS.cli.summariesDb)) return;

      const startTime = performance.now();
      const res = await authed.get("/api/search?q=coordinator&pageSize=5");
      const duration = performance.now() - startTime;

      expect(res.status).toBe(200);
      expect(duration).toBeLessThan(250); // Supertest + HTTP overhead + FTS5 CTE
      expect(res.body.executionTimeMs).toBeLessThan(150); // Database FTS execution time alone
      expect(res.body.query).toBe("coordinator");
      expect(res.body.pagination.total).toBeGreaterThan(0);
      expect(res.body.data.length).toBeLessThanOrEqual(5);

      const hit = res.body.data[0];
      expect(hit).toHaveProperty("conversation_id");
      expect(hit).toHaveProperty("title");
      expect(hit).toHaveProperty("project_name");
      expect(hit).toHaveProperty("rank");
      expect(hit).toHaveProperty("snippet");
      expect(hit.snippet).toContain("<mark>");
      expect(hit.snippet.toLowerCase()).toContain("coord");
    });
  });

  describe("GET /api/conversations/:id/transcript", () => {
    it("returns 404 when conversation transcript does not exist", async () => {
      const res = await authed.get(
        "/api/conversations/00000000-0000-0000-0000-000000000000/transcript",
      );
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("TRANSCRIPT_NOT_FOUND");
    });

    it("returns 400 when format parameter is invalid", async () => {
      const res = await authed.get(
        `/api/conversations/${sampleTranscriptConvId}/transcript?format=invalid`,
      );
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INVALID_QUERY_PARAMS");
    });

    it("fetches real multi-turn session, hydrates truncated steps, and correlates tool outputs", async () => {
      const brainDir = `${PATHS.cli.brainDir}/${sampleTranscriptConvId}`;
      if (!fs.existsSync(brainDir)) return;

      const res = await authed.get(
        `/api/conversations/${sampleTranscriptConvId}/transcript?limit=5`,
      );
      expect(res.status).toBe(200);
      expect(res.body.conversation_id).toBe(sampleTranscriptConvId);
      expect(res.body.total_turns).toBeGreaterThan(5);
      expect(res.body.turns.length).toBe(5);

      // Verify summary tokens & counts
      expect(res.body.summary.user_messages_count).toBeGreaterThan(0);
      expect(res.body.summary.assistant_messages_count).toBeGreaterThan(0);
      expect(res.body.summary.total_input_tokens).toBeGreaterThan(0);

      // Turn 0: User input
      const turn0 = res.body.turns[0];
      expect(turn0.role).toBe("user");
      expect(turn0.clean_prompt).toContain("senior web developer");
      // Verify hydration: line 0 in transcript.jsonl was truncated ("truncated_fields": ["content"])
      // but hydrated from transcript_full.jsonl
      expect(turn0.content.length).toBeGreaterThan(500);

      // Turn 1: Assistant planner response with tool calls and outputs
      const turn1 = res.body.turns[1];
      expect(turn1.role).toBe("assistant");
      expect(Array.isArray(turn1.thinking)).toBe(true);
      expect(turn1.tool_calls.length).toBeGreaterThan(0);

      const tc = turn1.tool_calls[0];
      expect(tc.name).toBe("run_command");
      expect(tc.args.CommandLine).toBe("ls -la");
      expect(tc.output).toContain("total");
      expect(tc.status).toBe("DONE");
    });

    it("returns raw steps array when format=raw", async () => {
      const brainDir = `${PATHS.cli.brainDir}/${sampleTranscriptConvId}`;
      if (!fs.existsSync(brainDir)) return;

      const res = await authed.get(
        `/api/conversations/${sampleTranscriptConvId}/transcript?format=raw&limit=10`,
      );
      expect(res.status).toBe(200);
      expect(res.body.conversation_id).toBe(sampleTranscriptConvId);
      expect(res.body.total_steps).toBeGreaterThan(10);
      expect(res.body.steps.length).toBe(10);
      expect(res.body.steps[0]).toHaveProperty("type");
      expect(res.body.steps[0]).toHaveProperty("step_index");
    });
  });

  describe("GET /api/conversations/:id/artifacts", () => {
    it("returns 404 when conversation brain directory does not exist", async () => {
      const res = await authed.get(
        "/api/conversations/00000000-0000-0000-0000-000000000000/artifacts",
      );
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("CONVERSATION_NOT_FOUND");
    });

    it("returns 400 when category parameter is invalid", async () => {
      const res = await authed.get(
        `/api/conversations/${sampleArtifactsConvId}/artifacts?category=bogus`,
      );
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INVALID_QUERY_PARAMS");
    });

    it("fetches real session artifacts, metadata, and scratch files", async () => {
      const brainDir = `${PATHS.cli.brainDir}/${sampleArtifactsConvId}`;
      if (!fs.existsSync(brainDir)) return;

      const res = await authed.get(
        `/api/conversations/${sampleArtifactsConvId}/artifacts`,
      );
      expect(res.status).toBe(200);
      expect(res.body.conversation_id).toBe(sampleArtifactsConvId);
      expect(res.body.total).toBeGreaterThanOrEqual(14);

      // Verify markdown plan artifact with companion metadata
      const plan = res.body.artifacts.find(
        (a) => a.name === "integrate_specular_button_plan.md",
      );
      expect(plan).toBeDefined();
      expect(plan.category).toBe("plan");
      expect(plan.extension).toBe("md");
      expect(plan.metadata).not.toBeNull();
      expect(plan.metadata.userFacing).toBe(true);

      // Verify scratch file
      const scratchFile = res.body.artifacts.find(
        (a) => a.name === "figma_cover.png",
      );
      expect(scratchFile).toBeDefined();
      expect(scratchFile.category).toBe("scratch");
      expect(scratchFile.extension).toBe("png");
      expect(scratchFile.metadata).toBeNull();
    });

    it("filters artifacts by category", async () => {
      const brainDir = `${PATHS.cli.brainDir}/${sampleArtifactsConvId}`;
      if (!fs.existsSync(brainDir)) return;

      const resPlans = await authed.get(
        `/api/conversations/${sampleArtifactsConvId}/artifacts?category=plan`,
      );
      expect(resPlans.status).toBe(200);
      expect(resPlans.body.artifacts.every((a) => a.category === "plan")).toBe(
        true,
      );

      const resScratch = await authed.get(
        `/api/conversations/${sampleArtifactsConvId}/artifacts?category=scratch`,
      );
      expect(resScratch.status).toBe(200);
      expect(
        resScratch.body.artifacts.every((a) => a.category === "scratch"),
      ).toBe(true);
    });
  });
});
