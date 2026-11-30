import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "./helpers/testDb.js";
import {
  resolveWorkspacePath,
  resolveProjectName,
  getProjectsList,
} from "../src/services/projectService.js";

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
