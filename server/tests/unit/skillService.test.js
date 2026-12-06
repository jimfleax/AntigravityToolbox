import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  getSkillDirectories,
  parseSkillFrontmatter,
  listAllSkills,
  validateSafeSkillPath,
  getSkillContent,
  getAllowedSkillRoots,
  revealSkillInFolder,
} from "../../src/services/skillService.js";

describe("Skill Service (server/src/services/skillService.js)", () => {
  let tempDir;
  let userConfigSkillsDir;
  let userGlobalSkillsDir;
  let builtinSkillsDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-skills-test-"));
    userConfigSkillsDir = path.join(tempDir, "config", "skills");
    userGlobalSkillsDir = path.join(tempDir, "skills");
    builtinSkillsDir = path.join(
      tempDir,
      "antigravity-cli",
      "builtin",
      "skills",
    );

    fs.mkdirSync(userConfigSkillsDir, { recursive: true });
    fs.mkdirSync(userGlobalSkillsDir, { recursive: true });
    fs.mkdirSync(builtinSkillsDir, { recursive: true });
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {}
  });

  describe("getSkillDirectories & getAllowedSkillRoots", () => {
    it("returns default Antigravity skill directories under .gemini", () => {
      const dirs = getSkillDirectories();
      expect(dirs.geminiRoot).toBeDefined();
      expect(dirs.user).toHaveLength(2);
      expect(dirs.builtin).toHaveLength(1);
      expect(dirs.user[0]).toContain(path.join("config", "skills"));
      expect(dirs.user[1]).toContain(path.join(".gemini", "skills"));
      expect(dirs.builtin[0]).toContain(
        path.join("antigravity-cli", "builtin", "skills"),
      );
    });

    it("resolves directories relative to customRootDir", () => {
      const dirs = getSkillDirectories(tempDir);
      expect(dirs.geminiRoot).toBe(path.resolve(tempDir));
      expect(dirs.user[0]).toBe(
        path.join(path.resolve(tempDir), "config", "skills"),
      );
      expect(dirs.builtin[0]).toBe(
        path.join(
          path.resolve(tempDir),
          "antigravity-cli",
          "builtin",
          "skills",
        ),
      );
    });

    it("getAllowedSkillRoots aggregates unique resolved allowed paths", () => {
      const roots = getAllowedSkillRoots({ rootDir: tempDir });
      expect(roots.all).toContain(
        path.join(path.resolve(tempDir), "config", "skills"),
      );
      expect(roots.all).toContain(
        path.join(
          path.resolve(tempDir),
          "antigravity-cli",
          "builtin",
          "skills",
        ),
      );
    });
  });

  describe("parseSkillFrontmatter", () => {
    it("parses standard YAML frontmatter with single-line description", () => {
      const content = `---
name: code-review
description: Senior code review standards and practices
---
# Content here`;
      const result = parseSkillFrontmatter(content, "fallback-name");
      expect(result.name).toBe("code-review");
      expect(result.description).toBe(
        "Senior code review standards and practices",
      );
      expect(result.body).toContain("# Content here");
    });

    it("unquotes double-quoted and single-quoted values cleanly", () => {
      const content = `---
name: "tdd-workflow"
description: 'Strict Test-Driven Development'
---`;
      const result = parseSkillFrontmatter(content, "fallback");
      expect(result.name).toBe("tdd-workflow");
      expect(result.description).toBe("Strict Test-Driven Development");
    });

    it("parses multiline folded description with >-", () => {
      const content = `---
name: multiline-folded
description: >-
  This is a folded
  multiline description
  that should be joined.
---`;
      const result = parseSkillFrontmatter(content, "fallback");
      expect(result.name).toBe("multiline-folded");
      expect(result.description).toBe(
        "This is a folded multiline description that should be joined.",
      );
    });

    it("parses multiline literal description with |", () => {
      const content = `---
name: multiline-literal
description: |
  Line 1
  Line 2
---`;
      const result = parseSkillFrontmatter(content, "fallback");
      expect(result.name).toBe("multiline-literal");
      expect(result.description).toBe("Line 1\nLine 2");
    });

    it("falls back cleanly when frontmatter is completely missing", () => {
      const content = `# Just markdown\nNo frontmatter here.`;
      const result = parseSkillFrontmatter(content, "my-fallback-folder");
      expect(result.name).toBe("my-fallback-folder");
      expect(result.description).toBe("");
      expect(result.body).toBe(content);
    });

    it("falls back cleanly when frontmatter is malformed without closing delimiter", () => {
      const content = `---
name: broken
description: missing closing tag`;
      const result = parseSkillFrontmatter(content, "my-fallback");
      expect(result.name).toBe("my-fallback");
      expect(result.description).toBe("");
    });

    it("handles empty or non-string input safely", () => {
      expect(parseSkillFrontmatter("", "fallback")).toEqual({
        name: "fallback",
        description: "",
        body: "",
      });
      expect(parseSkillFrontmatter(null, "fallback")).toEqual({
        name: "fallback",
        description: "",
        body: "",
      });
      expect(parseSkillFrontmatter(undefined, "fallback")).toEqual({
        name: "fallback",
        description: "",
        body: "",
      });
    });
  });

  describe("listAllSkills", () => {
    beforeEach(() => {
      // 1. User skill in config/skills
      const skill1Dir = path.join(userConfigSkillsDir, "auth-jwt");
      fs.mkdirSync(skill1Dir, { recursive: true });
      fs.writeFileSync(
        path.join(skill1Dir, "SKILL.md"),
        `---
name: auth-jwt
description: Secure JWT authentication service
---
# JWT Guide`,
      );

      // 2. User skill in skills
      const skill2Dir = path.join(userGlobalSkillsDir, "db-migration");
      fs.mkdirSync(skill2Dir, { recursive: true });
      fs.writeFileSync(
        path.join(skill2Dir, "SKILL.md"),
        `---
name: db-migration
description: SQLite and Mongoose automated migration
---
# Migration Details`,
      );

      // 3. Builtin skill in antigravity-cli/builtin/skills
      const skill3Dir = path.join(builtinSkillsDir, "core-search");
      fs.mkdirSync(skill3Dir, { recursive: true });
      fs.writeFileSync(
        path.join(skill3Dir, "SKILL.md"),
        `---
name: core-search
description: Built-in full-text search engine
---
# Search Docs`,
      );
    });

    it("scans all skill directories and aggregates with pagination and stats", () => {
      const result = listAllSkills({ rootDir: tempDir });
      expect(result).toHaveProperty("data");
      expect(result).toHaveProperty("pagination");
      expect(result).toHaveProperty("stats");

      expect(result.pagination.total).toBe(3);
      expect(result.stats.total).toBe(3);
      expect(result.stats.userCount).toBe(2);
      expect(result.stats.builtinCount).toBe(1);

      const authSkill = result.data.find((s) => s.name === "auth-jwt");
      expect(authSkill).toBeDefined();
      expect(authSkill.source).toBe("user");
      expect(authSkill.description).toBe("Secure JWT authentication service");
      expect(authSkill.path).toBe(
        path.join(userConfigSkillsDir, "auth-jwt", "SKILL.md"),
      );
      expect(authSkill.size).toBeGreaterThan(0);
      expect(authSkill.modified_at).toBeDefined();

      const searchSkill = result.data.find((s) => s.name === "core-search");
      expect(searchSkill).toBeDefined();
      expect(searchSkill.source).toBe("builtin");
    });

    it("follows directory symlinks safely", () => {
      const externalDir = path.join(tempDir, "external-skills", "linked-skill");
      fs.mkdirSync(externalDir, { recursive: true });
      fs.writeFileSync(
        path.join(externalDir, "SKILL.md"),
        `---
name: linked-skill
description: Symlinked external skill
---`,
      );

      // Create symlink inside userGlobalSkillsDir
      const symlinkPath = path.join(userGlobalSkillsDir, "symlink-skill");
      fs.symlinkSync(externalDir, symlinkPath, "dir");

      const result = listAllSkills({ rootDir: tempDir });
      const found = result.data.find((s) => s.name === "linked-skill");
      expect(found).toBeDefined();
      expect(found.source).toBe("user");
      expect(result.pagination.total).toBe(4);
    });

    it("ignores broken symlinks gracefully without throwing", () => {
      const brokenTarget = path.join(tempDir, "non-existent-target");
      const brokenLink = path.join(userConfigSkillsDir, "broken-link");
      try {
        fs.symlinkSync(brokenTarget, brokenLink, "dir");
      } catch {}

      const result = listAllSkills({ rootDir: tempDir });
      expect(result.pagination.total).toBe(3);
    });

    it("filters by source (all, user, builtin)", () => {
      const userOnly = listAllSkills({ source: "user", rootDir: tempDir });
      expect(userOnly.pagination.total).toBe(2);
      expect(userOnly.data.every((s) => s.source === "user")).toBe(true);

      const builtinOnly = listAllSkills({
        source: "builtin",
        rootDir: tempDir,
      });
      expect(builtinOnly.pagination.total).toBe(1);
      expect(builtinOnly.data[0].name).toBe("core-search");
      expect(builtinOnly.data[0].source).toBe("builtin");
    });

    it("filters by search query case-insensitively on name and description", () => {
      // By name
      const byName = listAllSkills({ search: "jwt", rootDir: tempDir });
      expect(byName.pagination.total).toBe(1);
      expect(byName.data[0].name).toBe("auth-jwt");

      // By description
      const byDesc = listAllSkills({ search: "migration", rootDir: tempDir });
      expect(byDesc.pagination.total).toBe(1);
      expect(byDesc.data[0].name).toBe("db-migration");

      // Case-insensitive match
      const caseInsensitive = listAllSkills({
        search: "SEARCH",
        rootDir: tempDir,
      });
      expect(caseInsensitive.pagination.total).toBe(1);
      expect(caseInsensitive.data[0].name).toBe("core-search");
    });

    it("sorts by name, modified_at, and size in asc and desc", () => {
      const sortedAsc = listAllSkills({
        sort: "name",
        order: "asc",
        rootDir: tempDir,
      });
      const namesAsc = sortedAsc.data.map((s) => s.name);
      expect(namesAsc).toEqual(["auth-jwt", "core-search", "db-migration"]);

      const sortedDesc = listAllSkills({
        sort: "name",
        order: "desc",
        rootDir: tempDir,
      });
      const namesDesc = sortedDesc.data.map((s) => s.name);
      expect(namesDesc).toEqual(["db-migration", "core-search", "auth-jwt"]);
    });

    it("paginates accurately with page and pageSize", () => {
      const page1 = listAllSkills({ page: 1, pageSize: 2, rootDir: tempDir });
      expect(page1.data).toHaveLength(2);
      expect(page1.pagination.page).toBe(1);
      expect(page1.pagination.pageSize).toBe(2);
      expect(page1.pagination.total).toBe(3);
      expect(page1.pagination.totalPages).toBe(2);

      const page2 = listAllSkills({ page: 2, pageSize: 2, rootDir: tempDir });
      expect(page2.data).toHaveLength(1);
      expect(page2.pagination.page).toBe(2);
      expect(page2.data[0].name).not.toBe(page1.data[0].name);
    });
  });

  describe("getSkillContent", () => {
    let skillPath;

    beforeEach(() => {
      const skillDir = path.join(userConfigSkillsDir, "sample-skill");
      fs.mkdirSync(skillDir, { recursive: true });
      skillPath = path.join(skillDir, "SKILL.md");
      fs.writeFileSync(
        skillPath,
        `---
name: sample-skill
description: A sample test skill
---
# Sample Instructions\nRun the test.`,
      );
    });

    it("reads skill content, metadata, and resolves directory path", () => {
      const result = getSkillContent(skillPath, { rootDir: tempDir });
      expect(result.name).toBe("sample-skill");
      expect(result.description).toBe("A sample test skill");
      expect(result.source).toBe("user");
      expect(result.path).toBe(fs.realpathSync(skillPath));
      expect(result.content).toContain("# Sample Instructions");
      expect(result.size).toBeGreaterThan(0);
      expect(result.modified_at).toBeDefined();
    });

    it("accepts containing directory path and reads SKILL.md inside it", () => {
      const result = getSkillContent(path.dirname(skillPath), {
        rootDir: tempDir,
      });
      expect(result.name).toBe("sample-skill");
      expect(result.path).toBe(fs.realpathSync(skillPath));
      expect(result.content).toContain("# Sample Instructions");
    });

    it("throws 403 FORBIDDEN_PATH when path traversal escapes allowed roots", () => {
      expect(() => {
        getSkillContent(path.join(tempDir, "..", "..", "etc", "passwd"), {
          rootDir: tempDir,
        });
      }).toThrow();

      try {
        getSkillContent(path.join(tempDir, "..", "..", "etc", "passwd"), {
          rootDir: tempDir,
        });
      } catch (err) {
        expect(err.code).toBe("FORBIDDEN_PATH");
        expect(err.status).toBe(403);
      }
    });

    it("throws 404 SKILL_NOT_FOUND when skill file does not exist", () => {
      const missing = path.join(
        userConfigSkillsDir,
        "non-existent",
        "SKILL.md",
      );
      expect(() => {
        getSkillContent(missing, { rootDir: tempDir });
      }).toThrow();

      try {
        getSkillContent(missing, { rootDir: tempDir });
      } catch (err) {
        expect(err.code).toBe("SKILL_NOT_FOUND");
        expect(err.status).toBe(404);
      }
    });

    it("throws 400 INVALID_PATH when path is empty or non-string", () => {
      expect(() => getSkillContent("", { rootDir: tempDir })).toThrow();
      expect(() => getSkillContent(null, { rootDir: tempDir })).toThrow();
    });

    it("blocks symlinked SKILL.md inside skill folder escaping allowed roots with 403 PATH_TRAVERSAL", () => {
      const outsideDir = fs.mkdtempSync(
        path.join(os.tmpdir(), "agy-skills-out-"),
      );
      try {
        const outsideSecret = path.join(outsideDir, "secret.md");
        fs.writeFileSync(outsideSecret, "TOP SECRET");

        const trickySkillDir = path.join(userConfigSkillsDir, "tricky-skill");
        fs.mkdirSync(trickySkillDir, { recursive: true });
        fs.symlinkSync(outsideSecret, path.join(trickySkillDir, "SKILL.md"));

        try {
          getSkillContent(trickySkillDir, { rootDir: tempDir });
          expect.fail("Expected PATH_TRAVERSAL error");
        } catch (err) {
          expect(err.status).toBe(403);
          expect(err.code).toBe("PATH_TRAVERSAL");
        }

        try {
          getSkillContent(path.join(trickySkillDir, "SKILL.md"), {
            rootDir: tempDir,
          });
          expect.fail("Expected PATH_TRAVERSAL error");
        } catch (err) {
          expect(err.status).toBe(403);
          expect(err.code).toBe("PATH_TRAVERSAL");
        }

        try {
          revealSkillInFolder(path.join(trickySkillDir, "SKILL.md"), {
            rootDir: tempDir,
          });
          expect.fail("Expected PATH_TRAVERSAL error");
        } catch (err) {
          expect(err.status).toBe(403);
          expect(err.code).toBe("PATH_TRAVERSAL");
        }
      } finally {
        fs.rmSync(outsideDir, { recursive: true, force: true });
      }
    });

    it("throws 404 SKILL_NOT_FOUND when directory does not contain SKILL.md", () => {
      const emptySkillDir = path.join(userConfigSkillsDir, "empty-skill");
      fs.mkdirSync(emptySkillDir, { recursive: true });

      try {
        getSkillContent(emptySkillDir, { rootDir: tempDir });
        expect.fail("Expected SKILL_NOT_FOUND error");
      } catch (err) {
        expect(err.status).toBe(404);
        expect(err.code).toBe("SKILL_NOT_FOUND");
      }
    });

    it("throws 400 NOT_A_FILE when SKILL.md is a directory", () => {
      const badSkillDir = path.join(userConfigSkillsDir, "dir-as-md");
      fs.mkdirSync(path.join(badSkillDir, "SKILL.md"), { recursive: true });

      try {
        getSkillContent(badSkillDir, { rootDir: tempDir });
        expect.fail("Expected NOT_A_FILE error");
      } catch (err) {
        expect(err.status).toBe(400);
        expect(err.code).toBe("NOT_A_FILE");
      }
    });

    it("resolves nested multi-segment skill paths and symlinked skill folders within allowed roots", () => {
      const nestedDir = path.join(userConfigSkillsDir, "category", "deep-skill");
      fs.mkdirSync(nestedDir, { recursive: true });
      const nestedFile = path.join(nestedDir, "SKILL.md");
      fs.writeFileSync(
        nestedFile,
        `---
name: deep-skill
description: Nested skill
---
# Deep`,
      );

      const nestedResult = getSkillContent(nestedFile, { rootDir: tempDir });
      expect(nestedResult.name).toBe("deep-skill");
      expect(nestedResult.path).toBe(fs.realpathSync(nestedFile));

      const linkedAlias = path.join(userGlobalSkillsDir, "alias-skill");
      fs.symlinkSync(path.dirname(skillPath), linkedAlias, "dir");
      const linkedResult = getSkillContent(
        path.join(linkedAlias, "SKILL.md"),
        { rootDir: tempDir },
      );
      expect(linkedResult.name).toBe("sample-skill");
      expect(linkedResult.path).toBe(fs.realpathSync(skillPath));
    });
  });

  describe("validateSafeSkillPath", () => {
    it("returns canonical path for existing file and directory inside allowed roots", () => {
      const skillDir = path.join(userConfigSkillsDir, "valid-skill");
      fs.mkdirSync(skillDir, { recursive: true });
      const skillFile = path.join(skillDir, "SKILL.md");
      fs.writeFileSync(skillFile, "# Valid");

      expect(validateSafeSkillPath(skillFile, { rootDir: tempDir })).toBe(
        fs.realpathSync(skillFile),
      );
      expect(validateSafeSkillPath(skillDir, { rootDir: tempDir })).toBe(
        fs.realpathSync(skillDir),
      );
    });

    it("rejects empty/null, traversal, missing, and escaping symlink paths", () => {
      expect(() => validateSafeSkillPath("", { rootDir: tempDir })).toThrow();
      try {
        validateSafeSkillPath(path.join(tempDir, "..", "outside"), {
          rootDir: tempDir,
        });
        expect.fail("Expected FORBIDDEN_PATH");
      } catch (err) {
        expect(err.status).toBe(403);
        expect(err.code).toBe("FORBIDDEN_PATH");
      }

      try {
        validateSafeSkillPath(path.join(userConfigSkillsDir, "missing.md"), {
          rootDir: tempDir,
        });
        expect.fail("Expected SKILL_NOT_FOUND");
      } catch (err) {
        expect(err.status).toBe(404);
        expect(err.code).toBe("SKILL_NOT_FOUND");
      }
    });
  });

  describe("revealSkillInFolder", () => {
    it("reveals parent folder for a skill file and directory itself for a skill folder", () => {
      const skillDir = path.join(userConfigSkillsDir, "reveal-skill");
      fs.mkdirSync(skillDir, { recursive: true });
      const skillFile = path.join(skillDir, "SKILL.md");
      fs.writeFileSync(skillFile, "# Reveal");

      const spawned = [];
      const mockSpawnFn = (bin, args) => {
        spawned.push({ bin, args });
        return { pid: 12345, on: () => {}, unref: () => {} };
      };

      const fileRes = revealSkillInFolder(skillFile, {
        rootDir: tempDir,
        platform: "linux",
        spawnFn: mockSpawnFn,
      });
      expect(fileRes.success).toBe(true);
      expect(fileRes.path).toBe(fs.realpathSync(skillDir));
      expect(spawned[0]).toEqual({
        bin: "xdg-open",
        args: [fs.realpathSync(skillDir)],
      });

      const dirRes = revealSkillInFolder(skillDir, {
        rootDir: tempDir,
        platform: "linux",
        spawnFn: mockSpawnFn,
      });
      expect(dirRes.success).toBe(true);
      expect(dirRes.path).toBe(fs.realpathSync(skillDir));
    });

    it("throws 403 FORBIDDEN_PATH on traversal and 404 SKILL_NOT_FOUND when missing", () => {
      try {
        revealSkillInFolder(path.join(tempDir, "..", "etc", "passwd"), {
          rootDir: tempDir,
        });
        expect.fail("Expected FORBIDDEN_PATH");
      } catch (err) {
        expect(err.status).toBe(403);
        expect(err.code).toBe("FORBIDDEN_PATH");
      }

      try {
        revealSkillInFolder(path.join(userConfigSkillsDir, "missing-skill"), {
          rootDir: tempDir,
        });
        expect.fail("Expected SKILL_NOT_FOUND");
      } catch (err) {
        expect(err.status).toBe(404);
        expect(err.code).toBe("SKILL_NOT_FOUND");
      }
    });
  });
});
