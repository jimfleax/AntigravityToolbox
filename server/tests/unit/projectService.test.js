import { describe, it, expect, beforeEach, afterEach } from "vitest";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { createTestDb } from "../helpers/testDb.js";
import {
  loadProjectsMap,
  normalizeWorkspaceUri,
  parseWorkspaceUris,
  resolveProject,
  listConfiguredProjects,
  resolveWorkspacePath,
  resolveProjectName,
  getProjectsList,
} from "../../src/services/projectService.js";

describe("Project & Workspace Service (server/src/services/projectService.js)", () => {
  const tempDir = path.join(os.tmpdir(), `agy-proj-test-${Date.now()}`);
  const sampleProjectsFile = path.join(tempDir, "projects.json");

  const sampleProjects = {
    projects: {
      "/home/user/Projects/data-structures": "data-structures",
      "/home/user/Projects/metaskills": "metaskills",
      "/mnt/storage/repos/corp-app": "corp-app",
    },
  };

  beforeEach(() => {
    fs.mkdirSync(tempDir, { recursive: true });
    fs.writeFileSync(
      sampleProjectsFile,
      JSON.stringify(sampleProjects, null, 2),
    );
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("should load projects map correctly from projects.json", () => {
    const map = loadProjectsMap(sampleProjectsFile);
    expect(map["/home/user/Projects/metaskills"]).toBe("metaskills");
    expect(Object.keys(map)).toHaveLength(3);
  });

  it("should handle missing projects.json gracefully without throwing", () => {
    const map = loadProjectsMap(path.join(tempDir, "non-existent.json"));
    expect(map).toEqual({});
  });

  it("should handle malformed projects.json gracefully without throwing", () => {
    const brokenFile = path.join(tempDir, "broken.json");
    fs.writeFileSync(brokenFile, "{ not valid json");
    const map = loadProjectsMap(brokenFile);
    expect(map).toEqual({});
  });

  it("should normalize file:/// URIs into clean absolute paths", () => {
    expect(normalizeWorkspaceUri("file:///home/user/my-project")).toBe(
      "/home/user/my-project",
    );
    expect(normalizeWorkspaceUri("file:///home/user/my-project/")).toBe(
      "/home/user/my-project",
    );
    expect(normalizeWorkspaceUri("file:///home/user/my%20cool%20project")).toBe(
      "/home/user/my cool project",
    );
    expect(normalizeWorkspaceUri("file:///C:/Users/dev/my-project/")).toBe(
      "C:\\Users\\dev\\my-project",
    );
  });

  it("should parse JSON array strings and raw arrays of workspace URIs", () => {
    const jsonStr = '["file:///home/user/projA", "file:///home/user/projB/"]';
    const parsed = parseWorkspaceUris(jsonStr);
    expect(parsed).toEqual(["/home/user/projA", "/home/user/projB"]);

    const rawArray = ["file:///home/user/projA"];
    expect(parseWorkspaceUris(rawArray)).toEqual(["/home/user/projA"]);

    expect(parseWorkspaceUris(null)).toEqual([]);
    expect(parseWorkspaceUris("")).toEqual([]);
  });

  it("should resolve configured project with exact match", () => {
    const res = resolveProject('["file:///home/user/Projects/metaskills"]', {
      customProjectsMap: sampleProjects.projects,
    });

    expect(res.slug).toBe("metaskills");
    expect(res.name).toBe("metaskills");
    expect(res.primaryPath).toBe("/home/user/Projects/metaskills");
    expect(res.isConfigured).toBe(true);
  });

  it("should resolve parent configured project when workspace is a subfolder", () => {
    const res = resolveProject(
      '["file:///home/user/Projects/metaskills/backend/src"]',
      {
        customProjectsMap: sampleProjects.projects,
      },
    );

    expect(res.slug).toBe("metaskills");
    expect(res.isConfigured).toBe(true);
    expect(res.primaryPath).toBe("/home/user/Projects/metaskills/backend/src");
  });

  it("should fallback to directory basename when not in projects.json", () => {
    const res = resolveProject(
      '["file:///run/media/user/Drive/AntigravityConversations"]',
      {
        customProjectsMap: sampleProjects.projects,
      },
    );

    expect(res.slug).toBe("antigravityconversations");
    expect(res.name).toBe("AntigravityConversations");
    expect(res.isConfigured).toBe(false);
  });

  it("should fallback to projectIdFallback when workspace is empty or root", () => {
    const res = resolveProject("", {
      projectIdFallback: "my-custom-slug",
      customProjectsMap: sampleProjects.projects,
    });

    expect(res.slug).toBe("my-custom-slug");
    expect(res.isConfigured).toBe(false);
  });

  it("should list all configured projects with slug and display name", () => {
    const list = listConfiguredProjects(sampleProjectsFile);
    expect(list).toHaveLength(3);
    expect(list[0]).toHaveProperty("slug");
    expect(list[0]).toHaveProperty("path");
    expect(list[0]).toHaveProperty("name");
  });
});

describe("Project Service (Phase 2)", () => {
  let db;
  const mockProjectsJson = {
    projects: {
      "/home/user/projects/EmitDocs": "EmitDocs",
      "/home/user/projects/Nexus": "Nexus-App",
    },
  };

  beforeEach(() => {
    db = createTestDb();
  });

  it("resolveWorkspacePath extracts normalized path from file:/// URI", () => {
    const json = '["file:///home/user/projects/EmitDocs"]';
    expect(resolveWorkspacePath(json)).toBe("/home/user/projects/EmitDocs");
  });

  it("resolveProjectName matches projects.json or falls back to directory basename", () => {
    expect(
      resolveProjectName(
        "/home/user/projects/EmitDocs",
        "default",
        mockProjectsJson,
      ),
    ).toBe("EmitDocs");
    expect(
      resolveProjectName(
        "/home/user/projects/UnknownProj",
        "default",
        mockProjectsJson,
      ),
    ).toBe("UnknownProj");
  });

  it("getProjectsList aggregates conversation counts and root/subagent breakdowns", () => {
    const projects = getProjectsList(db, mockProjectsJson);
    expect(projects.length).toBeGreaterThan(0);
    const emitDocs = projects.find((p) => p.name === "EmitDocs");
    expect(emitDocs).toBeDefined();
    expect(emitDocs.conversation_count).toBe(3); // conv-root-1, conv-child-1a, conv-root-3
    expect(emitDocs.root_count).toBe(2);
    expect(emitDocs.subagent_count).toBe(1);
  });
});
