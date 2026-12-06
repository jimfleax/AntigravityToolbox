import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  listAllArtifacts,
  listAllArtifactsAsync,
  getArtifactContent,
  getArtifactRawPath,
  getConversationArtifacts,
  findBrainDir,
  resolveSafeArtifactPath,
  clearArtifactCache,
} from "../../src/services/artifactService.js";
import { assertCanonicalContainment } from "../../src/utils/pathSecurity.js";
import { createTestDb } from "../helpers/testDb.js";

describe("Artifact Service - Global Catalog & Content Reader", () => {
  let tempDir;
  let cliBrainDir;
  let ideBrainDir;
  let testDb;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-artifact-svc-test-"));
    cliBrainDir = path.join(tempDir, "antigravity-cli", "brain");
    ideBrainDir = path.join(tempDir, "antigravity", "brain");
    fs.mkdirSync(cliBrainDir, { recursive: true });
    fs.mkdirSync(ideBrainDir, { recursive: true });

    testDb = createTestDb();
    if (clearArtifactCache) {
      clearArtifactCache();
    }

    // Seed artifacts for conv-root-1 (EmitDocs, cli)
    const conv1Dir = path.join(cliBrainDir, "conv-root-1");
    const conv1Scratch = path.join(conv1Dir, "scratch");
    fs.mkdirSync(conv1Scratch, { recursive: true });
    fs.writeFileSync(
      path.join(conv1Dir, "auth_refactor_plan.md"),
      "# Auth Refactor Plan\nDetails on auth middleware refactoring.",
    );
    fs.writeFileSync(
      path.join(conv1Dir, "auth_refactor_plan.md.metadata.json"),
      JSON.stringify({
        summary: "Step by step plan to refactor authentication middleware",
        userFacing: true,
        requestFeedback: true,
      }),
    );
    fs.writeFileSync(
      path.join(conv1Dir, "walkthrough.md"),
      "# Walkthrough\nAuth bug has been verified.",
    );
    fs.writeFileSync(
      path.join(conv1Scratch, "test-token.js"),
      'console.log("jwt verification");',
    );
    fs.writeFileSync(path.join(conv1Scratch, "flowchart.png"), "fake-png-data");

    // Seed artifacts for conv-root-2 (Nexus, ide)
    const conv2Dir = path.join(ideBrainDir, "conv-root-2");
    fs.mkdirSync(conv2Dir, { recursive: true });
    fs.writeFileSync(
      path.join(conv2Dir, "landing_page_design.md"),
      "# Landing Page Design\nDesign specs for Nexus landing page.",
    );
    fs.writeFileSync(
      path.join(conv2Dir, "landing_page_design.md.metadata.json"),
      JSON.stringify({
        summary: "Color palettes and layout for Nexus",
        userFacing: true,
      }),
    );
    fs.writeFileSync(
      path.join(conv2Dir, "app_styles.css"),
      ":root { --nexus-blue: #0070f3; }",
    );
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {}
    if (clearArtifactCache) {
      clearArtifactCache();
    }
  });

  describe("listAllArtifacts", () => {
    it("aggregates artifacts from all brain directories and enriches with conversation/project metadata", () => {
      const result = listAllArtifacts(testDb, { rootDir: tempDir });
      expect(result).toHaveProperty("data");
      expect(result).toHaveProperty("pagination");
      expect(result).toHaveProperty("stats");

      // 4 files in conv-root-1 + 2 files in conv-root-2 = 6 total artifacts
      expect(result.pagination.total).toBe(6);
      expect(result.stats.total).toBe(6);

      const planArtifact = result.data.find(
        (a) => a.name === "auth_refactor_plan.md",
      );
      expect(planArtifact).toBeDefined();
      expect(planArtifact.conversation_id).toBe("conv-root-1");
      expect(planArtifact.conversation_title).toBe("Fix auth middleware bug");
      expect(planArtifact.project_name).toBe("EmitDocs");
      expect(planArtifact.category).toBe("plan");
      expect(planArtifact.metadata).toBeDefined();
      expect(planArtifact.metadata.summary).toBe(
        "Step by step plan to refactor authentication middleware",
      );
    });

    it("filters artifacts by project name", () => {
      const nexusResult = listAllArtifacts(testDb, {
        project: "Nexus",
        rootDir: tempDir,
      });
      expect(nexusResult.pagination.total).toBe(2);
      expect(nexusResult.data.every((a) => a.project_name === "Nexus")).toBe(
        true,
      );

      const emitDocsResult = listAllArtifacts(testDb, {
        project: "EmitDocs",
        rootDir: tempDir,
      });
      expect(emitDocsResult.pagination.total).toBe(4);
      expect(
        emitDocsResult.data.every((a) => a.project_name === "EmitDocs"),
      ).toBe(true);
    });

    it("filters artifacts by conversationId", () => {
      const result = listAllArtifacts(testDb, {
        conversationId: "conv-root-2",
        rootDir: tempDir,
      });
      expect(result.pagination.total).toBe(2);
      expect(
        result.data.every((a) => a.conversation_id === "conv-root-2"),
      ).toBe(true);
    });

    it("filters artifacts by category", () => {
      const plans = listAllArtifacts(testDb, {
        category: "plan",
        rootDir: tempDir,
      });
      // auth_refactor_plan.md and walkthrough.md
      expect(plans.pagination.total).toBe(2);
      expect(plans.data.every((a) => a.category === "plan")).toBe(true);

      const scratches = listAllArtifacts(testDb, {
        category: "scratch",
        rootDir: tempDir,
      });
      expect(scratches.pagination.total).toBe(2);
      expect(scratches.data.every((a) => a.category === "scratch")).toBe(true);

      const codeArtifacts = listAllArtifacts(testDb, {
        category: "code",
        rootDir: tempDir,
      });
      expect(codeArtifacts.pagination.total).toBe(1); // app_styles.css
      expect(codeArtifacts.data[0].name).toBe("app_styles.css");
    });

    it("filters artifacts by search text (filename, metadata summary, or conversation title)", () => {
      // By filename
      const searchFile = listAllArtifacts(testDb, {
        search: "refactor",
        rootDir: tempDir,
      });
      expect(searchFile.pagination.total).toBe(1);
      expect(searchFile.data[0].name).toBe("auth_refactor_plan.md");

      // By metadata summary
      const searchSummary = listAllArtifacts(testDb, {
        search: "color palettes",
        rootDir: tempDir,
      });
      expect(searchSummary.pagination.total).toBe(1);
      expect(searchSummary.data[0].name).toBe("landing_page_design.md");

      // By conversation title
      const searchTitle = listAllArtifacts(testDb, {
        search: "landing page",
        rootDir: tempDir,
      });
      expect(searchTitle.pagination.total).toBe(2);
    });

    it("supports sorting by name, size, and modified_at in asc and desc", () => {
      const sortedNameAsc = listAllArtifacts(testDb, {
        sort: "name",
        order: "asc",
        rootDir: tempDir,
      });
      const names = sortedNameAsc.data.map((a) => a.name);
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));

      const sortedNameDesc = listAllArtifacts(testDb, {
        sort: "name",
        order: "desc",
        rootDir: tempDir,
      });
      expect(sortedNameDesc.data.map((a) => a.name)).toEqual(
        [...names].reverse(),
      );
    });

    it("supports pagination with page and pageSize", () => {
      const page1 = listAllArtifacts(testDb, {
        page: 1,
        pageSize: 3,
        rootDir: tempDir,
      });
      expect(page1.data.length).toBe(3);
      expect(page1.pagination.page).toBe(1);
      expect(page1.pagination.pageSize).toBe(3);
      expect(page1.pagination.totalPages).toBe(2);

      const page2 = listAllArtifacts(testDb, {
        page: 2,
        pageSize: 3,
        rootDir: tempDir,
      });
      expect(page2.data.length).toBe(3);
      expect(page2.pagination.page).toBe(2);
      expect(page2.data[0].name).not.toBe(page1.data[0].name);
    });

    it("computes category stats breakdown", () => {
      const result = listAllArtifacts(testDb, { rootDir: tempDir });
      expect(result.stats).toBeDefined();
      expect(result.stats.categories).toBeDefined();
      expect(result.stats.categories.plan).toBe(2);
      expect(result.stats.categories.scratch).toBe(2);
      expect(result.stats.categories.code).toBe(1);
      expect(result.stats.categories.document).toBe(1);
      expect(result.stats.total).toBe(6);
    });
  });

  describe("getArtifactContent", () => {
    it("returns artifact text content, relative path, and metadata", () => {
      const result = getArtifactContent(
        "conv-root-1",
        "auth_refactor_plan.md",
        { rootDir: tempDir },
      );
      expect(result.conversation_id).toBe("conv-root-1");
      expect(result.name).toBe("auth_refactor_plan.md");
      expect(result.relative_path).toBe("auth_refactor_plan.md");
      expect(result.content).toContain("# Auth Refactor Plan");
      expect(result.category).toBe("plan");
      expect(result.metadata.summary).toBe(
        "Step by step plan to refactor authentication middleware",
      );
    });

    it("reads nested files such as scratch files", () => {
      const result = getArtifactContent(
        "conv-root-1",
        "scratch/test-token.js",
        { rootDir: tempDir },
      );
      expect(result.name).toBe("test-token.js");
      expect(result.relative_path).toBe("scratch/test-token.js");
      expect(result.content).toContain("jwt verification");
      expect(result.category).toBe("scratch");
    });

    it("throws 404 CONVERSATION_NOT_FOUND when conversation brain dir does not exist", () => {
      expect(() => {
        getArtifactContent("non-existent-conv", "plan.md", {
          rootDir: tempDir,
        });
      }).toThrow(
        "Brain directory not found for conversation non-existent-conv",
      );
    });

    it("throws 404 ARTIFACT_NOT_FOUND when file does not exist", () => {
      expect(() => {
        getArtifactContent("conv-root-1", "missing-file.md", {
          rootDir: tempDir,
        });
      }).toThrow("Artifact file not found: missing-file.md");
    });

    it("throws 403 FORBIDDEN_PATH when path traversal attempt escapes brain directory", () => {
      expect(() => {
        getArtifactContent("conv-root-1", "../../../etc/passwd", {
          rootDir: tempDir,
        });
      }).toThrow("Access denied: target path escapes brain directory");
    });
  });

  describe("resolveSafeArtifactPath", () => {
    it("resolves nested artifact path and normalizes relative segments", () => {
      const resolved = resolveSafeArtifactPath(
        "conv-root-1",
        "scratch/./test-token.js",
        tempDir,
      );
      expect(resolved.brainDir).toBe(
        fs.realpathSync(path.join(cliBrainDir, "conv-root-1")),
      );
      expect(resolved.targetPath).toBe(
        fs.realpathSync(
          path.join(cliBrainDir, "conv-root-1", "scratch", "test-token.js"),
        ),
      );
      expect(resolved.relativePath).toBe("scratch/test-token.js");
    });

    it("resolves valid internal symlink contained inside brain directory", () => {
      const conv1Dir = path.join(cliBrainDir, "conv-root-1");
      fs.symlinkSync(
        path.join(conv1Dir, "scratch", "test-token.js"),
        path.join(conv1Dir, "internal-alias.js"),
      );

      const resolved = resolveSafeArtifactPath(
        "conv-root-1",
        "internal-alias.js",
        tempDir,
      );
      expect(resolved.targetPath).toBe(
        fs.realpathSync(path.join(conv1Dir, "scratch", "test-token.js")),
      );
      expect(resolved.relativePath).toBe("scratch/test-token.js");
    });

    it("throws 404 ARTIFACT_NOT_FOUND when target is a directory", () => {
      for (const dirRel of ["scratch", "."]) {
        try {
          resolveSafeArtifactPath("conv-root-1", dirRel, tempDir);
          expect.fail(`Expected ARTIFACT_NOT_FOUND for ${dirRel}`);
        } catch (err) {
          expect(err.status).toBe(404);
          expect(err.code).toBe("ARTIFACT_NOT_FOUND");
        }
      }
    });

    it("throws 400 INVALID_PATH when relativePath contains a null byte", () => {
      try {
        resolveSafeArtifactPath(
          "conv-root-1",
          "auth_refactor_plan.md\0.txt",
          tempDir,
        );
        expect.fail("Expected INVALID_PATH");
      } catch (err) {
        expect(err.status).toBe(400);
        expect(err.code).toBe("INVALID_PATH");
      }
    });
  });

  describe("getArtifactRawPath", () => {
    it("returns resolved absolute path and mime type for safe files", () => {
      const res = getArtifactRawPath("conv-root-1", "scratch/flowchart.png", {
        rootDir: tempDir,
      });
      expect(res.targetPath).toBe(
        fs.realpathSync(
          path.join(cliBrainDir, "conv-root-1", "scratch", "flowchart.png"),
        ),
      );
      expect(res.mimeType).toBe("image/png");
    });

    it("throws 404 ARTIFACT_NOT_FOUND for missing or directory raw path", () => {
      for (const badRel of ["missing.png", "scratch"]) {
        try {
          getArtifactRawPath("conv-root-1", badRel, { rootDir: tempDir });
          expect.fail(`Expected ARTIFACT_NOT_FOUND for ${badRel}`);
        } catch (err) {
          expect(err.status).toBe(404);
          expect(err.code).toBe("ARTIFACT_NOT_FOUND");
        }
      }
    });

    it("throws 403 FORBIDDEN_PATH for path traversal in raw path", () => {
      expect(() => {
        getArtifactRawPath("conv-root-1", "../../some-secret.txt", {
          rootDir: tempDir,
        });
      }).toThrow("Access denied: target path escapes brain directory");
    });
  });

  describe("findBrainDir & symlink/lexical containment hardening", () => {
    it("blocks symlinked brain/<conversationId> pointing outside brainDir before metadata leak", () => {
      const outsideDir = fs.mkdtempSync(
        path.join(os.tmpdir(), "agy-art-outside-"),
      );
      try {
        fs.writeFileSync(path.join(outsideDir, "secret.md"), "TOP_SECRET");
        fs.symlinkSync(outsideDir, path.join(cliBrainDir, "conv-evil-link"), "dir");

        try {
          findBrainDir("conv-evil-link", tempDir);
          expect.fail("Expected PATH_TRAVERSAL");
        } catch (err) {
          expect(err.status).toBe(403);
          expect(err.code).toBe("PATH_TRAVERSAL");
        }

        try {
          resolveSafeArtifactPath("conv-evil-link", "secret.md", tempDir);
          expect.fail("Expected PATH_TRAVERSAL");
        } catch (err) {
          expect(err.status).toBe(403);
          expect(err.code).toBe("PATH_TRAVERSAL");
        }
      } finally {
        fs.rmSync(outsideDir, { recursive: true, force: true });
      }
    });

    it("blocks escaping scratch symlink inside brainDir in getConversationArtifacts", () => {
      const outsideDir = fs.mkdtempSync(
        path.join(os.tmpdir(), "agy-art-scratch-out-"),
      );
      try {
        fs.writeFileSync(path.join(outsideDir, "leaked.js"), "console.log(1);");
        const convDir = path.join(cliBrainDir, "conv-scratch-escape");
        fs.mkdirSync(convDir, { recursive: true });
        fs.writeFileSync(path.join(convDir, "plan.md"), "# Safe plan");
        fs.symlinkSync(outsideDir, path.join(convDir, "scratch"), "dir");

        const result = getConversationArtifacts("conv-scratch-escape", {
          rootDir: tempDir,
          db: testDb,
        });
        expect(result.artifacts.map((a) => a.name)).toEqual(["plan.md"]);
      } finally {
        fs.rmSync(outsideDir, { recursive: true, force: true });
      }
    });

    it("enforces lexical containment even when lexicalErrorCode: null is passed", () => {
      const outsideDir = fs.mkdtempSync(
        path.join(os.tmpdir(), "agy-art-lex-out-"),
      );
      try {
        const outsideMissing = path.join(outsideDir, "nonexistent.txt");

        try {
          assertCanonicalContainment(outsideMissing, [cliBrainDir], {
            lexicalErrorCode: null,
          });
          expect.fail("Expected FORBIDDEN_PATH");
        } catch (err) {
          expect(err.status).toBe(403);
          expect(err.code).toBe("FORBIDDEN_PATH");
        }
      } finally {
        fs.rmSync(outsideDir, { recursive: true, force: true });
      }
    });

    it("preserves catalog artifacts when rootDir has a symlinked parent directory", async () => {
      const linkParent = fs.mkdtempSync(
        path.join(os.tmpdir(), "agy-art-symlink-parent-"),
      );
      const linkedRoot = path.join(linkParent, "linked-root");
      try {
        fs.symlinkSync(tempDir, linkedRoot, "dir");

        const syncRes = listAllArtifacts(testDb, { rootDir: linkedRoot });
        expect(syncRes.stats.total).toBe(6);

        const asyncRes = await listAllArtifactsAsync(testDb, {
          rootDir: linkedRoot,
        });
        expect(asyncRes.stats.total).toBe(6);
      } finally {
        fs.rmSync(linkParent, { recursive: true, force: true });
      }
    });
  });
});
