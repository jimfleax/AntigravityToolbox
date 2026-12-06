import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createApp } from "../../src/app.js";
import {
  createTestHubDb,
  createTestSecretStore,
  createAuthenticatedSession,
  createAuthedAgent,
} from "../helpers/testAuth.js";

describe("Skills REST Endpoints (/api/skills)", () => {
  let tempDir;
  let userConfigSkillsDir;
  let builtinSkillsDir;
  let app;
  let authed;
  let hubDb;
  let mockSpawn;

  beforeEach(async () => {
    hubDb = createTestHubDb();
    const secretStore = createTestSecretStore();
    const auth = await createAuthenticatedSession(hubDb, secretStore);
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-skills-ep-test-"));
    userConfigSkillsDir = path.join(tempDir, "config", "skills");
    builtinSkillsDir = path.join(
      tempDir,
      "antigravity-cli",
      "builtin",
      "skills",
    );

    fs.mkdirSync(userConfigSkillsDir, { recursive: true });
    fs.mkdirSync(builtinSkillsDir, { recursive: true });

    // Seed User skill
    const userSkillDir = path.join(userConfigSkillsDir, "react-expert");
    fs.mkdirSync(userSkillDir, { recursive: true });
    fs.writeFileSync(
      path.join(userSkillDir, "SKILL.md"),
      `---
name: react-expert
description: Modern React 19 architecture and hooks
---
# React Best Practices`,
    );

    // Seed Builtin skill
    const builtinSkillDir = path.join(builtinSkillsDir, "docker-tools");
    fs.mkdirSync(builtinSkillDir, { recursive: true });
    fs.writeFileSync(
      path.join(builtinSkillDir, "SKILL.md"),
      `---
name: docker-tools
description: Containerization and Docker Compose setup
---
# Docker Helper`,
    );

    mockSpawn = vi.fn().mockReturnValue({
      pid: 99991,
      on: vi.fn(),
      unref: vi.fn(),
    });

    app = createApp({
      rootDir: tempDir,
      spawnFn: mockSpawn,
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
  });

  describe("GET /api/skills", () => {
    it("returns 200 with list of skills, pagination, and stats", async () => {
      const res = await authed.get("/api/skills");
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("data");
      expect(res.body).toHaveProperty("pagination");
      expect(res.body).toHaveProperty("stats");

      expect(res.body.pagination.total).toBe(2);
      expect(res.body.stats.total).toBe(2);
      expect(res.body.stats.userCount).toBe(1);
      expect(res.body.stats.builtinCount).toBe(1);

      const reactSkill = res.body.data.find((s) => s.name === "react-expert");
      expect(reactSkill).toBeDefined();
      expect(reactSkill.source).toBe("user");
      expect(reactSkill.description).toBe(
        "Modern React 19 architecture and hooks",
      );
    });

    it("filters by source=user and source=builtin", async () => {
      const userRes = await authed.get("/api/skills?source=user");
      expect(userRes.status).toBe(200);
      expect(userRes.body.pagination.total).toBe(1);
      expect(userRes.body.data[0].name).toBe("react-expert");

      const builtinRes = await authed.get("/api/skills?source=builtin");
      expect(builtinRes.status).toBe(200);
      expect(builtinRes.body.pagination.total).toBe(1);
      expect(builtinRes.body.data[0].name).toBe("docker-tools");
    });

    it("filters by search term", async () => {
      const res = await authed.get("/api/skills?search=docker");
      expect(res.status).toBe(200);
      expect(res.body.pagination.total).toBe(1);
      expect(res.body.data[0].name).toBe("docker-tools");
    });

    it("sorts by name desc", async () => {
      const res = await authed.get("/api/skills?sort=name&order=desc");
      expect(res.status).toBe(200);
      expect(res.body.data[0].name).toBe("react-expert");
      expect(res.body.data[1].name).toBe("docker-tools");
    });

    it("includes hasMore and nextPage for infinite scroll pagination", async () => {
      const page1 = await authed.get("/api/skills?page=1&pageSize=1");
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

      const page2 = await authed.get("/api/skills?page=2&pageSize=1");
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

    it("validates invalid page and pageSize parameters with 400", async () => {
      const res1 = await authed.get("/api/skills?page=0");
      expect(res1.status).toBe(400);
      expect(res1.body.error.code).toBe("INVALID_QUERY_PARAMS");

      const res2 = await authed.get("/api/skills?pageSize=101");
      expect(res2.status).toBe(400);
      expect(res2.body.error.code).toBe("INVALID_QUERY_PARAMS");
    });
  });

  describe("GET /api/skills/content", () => {
    it("returns 200 with skill content and parsed frontmatter", async () => {
      const skillFile = path.join(
        userConfigSkillsDir,
        "react-expert",
        "SKILL.md",
      );
      const res = await authed.get(
        `/api/skills/content?path=${encodeURIComponent(skillFile)}`,
      );

      expect(res.status).toBe(200);
      expect(res.body.name).toBe("react-expert");
      expect(res.body.description).toBe(
        "Modern React 19 architecture and hooks",
      );
      expect(res.body.source).toBe("user");
      expect(res.body.content).toContain("# React Best Practices");
      expect(res.body.size).toBeGreaterThan(0);
      expect(res.body.modified_at).toBeDefined();
    });

    it("returns 400 when path query parameter is missing", async () => {
      const res = await authed.get("/api/skills/content");
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INVALID_QUERY_PARAMS");
    });

    it("returns 403 FORBIDDEN_PATH on directory traversal attack", async () => {
      const res = await authed.get(
        "/api/skills/content?path=../../../../etc/passwd",
      );
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN_PATH");
    });

    it("returns 200 with skill content when given a skill directory path", async () => {
      const skillDir = path.join(userConfigSkillsDir, "react-expert");
      const res = await authed.get(
        `/api/skills/content?path=${encodeURIComponent(skillDir)}`,
      );

      expect(res.status).toBe(200);
      expect(res.body.name).toBe("react-expert");
      expect(res.body.content).toContain("# React Best Practices");
    });

    it("returns 404 SKILL_NOT_FOUND when skill directory has no SKILL.md", async () => {
      const emptyDir = path.join(userConfigSkillsDir, "empty-skill");
      fs.mkdirSync(emptyDir, { recursive: true });
      const res = await authed.get(
        `/api/skills/content?path=${encodeURIComponent(emptyDir)}`,
      );
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("SKILL_NOT_FOUND");
    });

    it("returns 404 SKILL_NOT_FOUND when file does not exist", async () => {
      const nonExistent = path.join(
        userConfigSkillsDir,
        "ghost-skill",
        "SKILL.md",
      );
      const res = await authed.get(
        `/api/skills/content?path=${encodeURIComponent(nonExistent)}`,
      );
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("SKILL_NOT_FOUND");
    });
  });

  describe("POST /api/skills/reveal", () => {
    it("returns 200 and spawns file manager for valid skill file and directory", async () => {
      const skillDir = path.join(userConfigSkillsDir, "react-expert");
      const skillFile = path.join(skillDir, "SKILL.md");

      const fileRes = await authed
        .post("/api/skills/reveal")
        .send({ path: skillFile });
      expect(fileRes.status).toBe(200);
      expect(fileRes.body.success).toBe(true);
      expect(fileRes.body.path).toBe(fs.realpathSync(skillDir));
      expect(mockSpawn).toHaveBeenCalledWith(
        expect.any(String),
        [fs.realpathSync(skillDir)],
        expect.any(Object),
      );

      mockSpawn.mockClear();
      const dirRes = await authed
        .post("/api/skills/reveal")
        .send({ path: skillDir });
      expect(dirRes.status).toBe(200);
      expect(dirRes.body.success).toBe(true);
      expect(dirRes.body.path).toBe(fs.realpathSync(skillDir));
      expect(mockSpawn).toHaveBeenCalledTimes(1);
    });

    it("returns 400 INVALID_BODY when path is missing or empty", async () => {
      const res = await authed.post("/api/skills/reveal").send({ path: "  " });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INVALID_BODY");
    });

    it("returns 403 FORBIDDEN_PATH on directory traversal attack", async () => {
      const res = await authed
        .post("/api/skills/reveal")
        .send({ path: "../../../../etc/passwd" });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN_PATH");
      expect(mockSpawn).not.toHaveBeenCalled();
    });

    it("returns 404 SKILL_NOT_FOUND when path does not exist", async () => {
      const nonExistent = path.join(
        userConfigSkillsDir,
        "ghost-skill",
        "SKILL.md",
      );
      const res = await authed
        .post("/api/skills/reveal")
        .send({ path: nonExistent });
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("SKILL_NOT_FOUND");
      expect(mockSpawn).not.toHaveBeenCalled();
    });
  });
});
