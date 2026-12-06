import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

import {
  assertCanonicalContainment,
  resolveExistingEntryInDir,
} from "../../src/utils/pathSecurity.js";

describe("pathSecurity", () => {
  let tempDir;
  let realRoot;
  let symlinkRoot;
  let outsideDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-pathsec-"));
    realRoot = path.join(tempDir, "real-root");
    symlinkRoot = path.join(tempDir, "link-root");
    outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-pathsec-out-"));
    fs.mkdirSync(realRoot, { recursive: true });
    fs.symlinkSync(realRoot, symlinkRoot, "dir");
  });

  afterEach(() => {
    for (const dir of [tempDir, outsideDir]) {
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  describe("assertCanonicalContainment", () => {
    it("rejects empty, whitespace, non-string, and null-byte paths with 400 INVALID_PATH", () => {
      for (const badPath of ["", "   ", null, undefined, 42, "bad\0path"]) {
        try {
          assertCanonicalContainment(badPath, [realRoot]);
          expect.fail(`Expected INVALID_PATH for ${String(badPath)}`);
        } catch (err) {
          expect(err.status).toBe(400);
          expect(err.code).toBe("INVALID_PATH");
        }
      }
    });

    it("enforces lexical containment with custom or fallback error codes and rejects empty allowedRoots", () => {
      const outsideFile = path.join(outsideDir, "secret.txt");
      fs.writeFileSync(outsideFile, "secret");

      try {
        assertCanonicalContainment(outsideFile, []);
        expect.fail("Expected FORBIDDEN_PATH for empty allowedRoots");
      } catch (err) {
        expect(err.status).toBe(403);
        expect(err.code).toBe("FORBIDDEN_PATH");
      }

      try {
        assertCanonicalContainment(
          path.join(realRoot, "..", "outside", "secret.txt"),
          [realRoot],
          {
            lexicalErrorCode: "CUSTOM_OUTSIDE",
            lexicalErrorMessage: "Custom outside message",
          },
        );
        expect.fail("Expected CUSTOM_OUTSIDE");
      } catch (err) {
        expect(err.status).toBe(403);
        expect(err.code).toBe("CUSTOM_OUTSIDE");
        expect(err.message).toBe("Custom outside message");
      }

      try {
        assertCanonicalContainment(outsideFile, [realRoot], {
          lexicalErrorCode: null,
        });
        expect.fail("Expected fallback FORBIDDEN_PATH");
      } catch (err) {
        expect(err.status).toBe(403);
        expect(err.code).toBe("FORBIDDEN_PATH");
      }
    });

    it("resolves existing files, directories, root itself, ..-prefixed filenames, and internal symlinks to canonical paths", () => {
      const subDir = path.join(realRoot, "sub");
      const targetDir = path.join(realRoot, "target");
      fs.mkdirSync(subDir, { recursive: true });
      fs.mkdirSync(targetDir, { recursive: true });

      const safeFile = path.join(subDir, "notes.md");
      const dotDotFile = path.join(realRoot, "..notes.md");
      const targetFile = path.join(targetDir, "real.txt");
      fs.writeFileSync(safeFile, "# Notes");
      fs.writeFileSync(dotDotFile, "# DotDot");
      fs.writeFileSync(targetFile, "inside");

      const internalLink = path.join(subDir, "alias");
      fs.symlinkSync(targetDir, internalLink, "dir");

      const realCanonicalRoot = fs.realpathSync(realRoot);

      expect(assertCanonicalContainment(symlinkRoot, [symlinkRoot])).toBe(
        realCanonicalRoot,
      );
      expect(
        assertCanonicalContainment(`  ${path.join(symlinkRoot, "sub", "notes.md")}  `, [
          symlinkRoot,
        ]),
      ).toBe(fs.realpathSync(safeFile));
      expect(assertCanonicalContainment(dotDotFile, [realRoot])).toBe(
        fs.realpathSync(dotDotFile),
      );
      expect(
        assertCanonicalContainment(
          path.join(symlinkRoot, "sub", "alias", "real.txt"),
          [symlinkRoot],
        ),
      ).toBe(fs.realpathSync(targetFile));
    });

    it("throws 404 notFoundCode for missing targets when allowNonExistent is false and resolves them when true", () => {
      const missingPath = path.join(symlinkRoot, "missing-dir", "child.txt");

      try {
        assertCanonicalContainment(missingPath, [symlinkRoot], {
          notFoundCode: "ARTIFACT_NOT_FOUND",
          notFoundMessage: "Missing artifact",
        });
        expect.fail("Expected ARTIFACT_NOT_FOUND");
      } catch (err) {
        expect(err.status).toBe(404);
        expect(err.code).toBe("ARTIFACT_NOT_FOUND");
        expect(err.message).toBe("Missing artifact");
      }

      const resolved = assertCanonicalContainment(missingPath, [symlinkRoot], {
        allowNonExistent: true,
      });
      expect(resolved).toBe(
        path.join(fs.realpathSync(realRoot), "missing-dir", "child.txt"),
      );

      // Non-existent allowedRoot under symlinked parent
      const futureRoot = path.join(symlinkRoot, "future-root");
      expect(
        assertCanonicalContainment(
          path.join(futureRoot, "nested", "file.md"),
          [futureRoot],
          { allowNonExistent: true },
        ),
      ).toBe(
        path.join(
          fs.realpathSync(realRoot),
          "future-root",
          "nested",
          "file.md",
        ),
      );
    });

    it("blocks escaping file, directory, chained, and dangling symlinks with 403 PATH_TRAVERSAL", () => {
      const outsideFile = path.join(outsideDir, "secret.txt");
      fs.writeFileSync(outsideFile, "TOP_SECRET");

      const fileEscape = path.join(realRoot, "leak.txt");
      const dirEscape = path.join(realRoot, "escape-dir");
      const danglingEscape = path.join(realRoot, "dangling-out.txt");
      const internalSub = path.join(realRoot, "inner");
      fs.mkdirSync(internalSub, { recursive: true });
      const chainedDangling1 = path.join(realRoot, "chain-1");
      const chainedDangling2 = path.join(internalSub, "chain-2");

      fs.symlinkSync(outsideFile, fileEscape);
      fs.symlinkSync(outsideDir, dirEscape, "dir");
      fs.symlinkSync(path.join(outsideDir, "missing.txt"), danglingEscape);
      fs.symlinkSync("inner/chain-2", chainedDangling1);
      fs.symlinkSync(
        path.join("..", "..", path.basename(outsideDir), "missing.txt"),
        chainedDangling2,
      );

      for (const badTarget of [
        fileEscape,
        path.join(dirEscape, "secret.txt"),
        path.join(dirEscape, "missing", "nested.txt"),
        danglingEscape,
        chainedDangling1,
      ]) {
        try {
          assertCanonicalContainment(badTarget, [realRoot], {
            allowNonExistent: true,
          });
          expect.fail(`Expected PATH_TRAVERSAL for ${badTarget}`);
        } catch (err) {
          expect(err.status).toBe(403);
          expect(err.code).toBe("PATH_TRAVERSAL");
        }
      }
    });

    it("blocks direct ELOOP symlinks, cyclic dangling symlinks, and excessive dangling symlink depth with 403 PATH_TRAVERSAL", () => {
      const eloopLink = path.join(realRoot, "self-eloop");
      fs.symlinkSync("self-eloop", eloopLink);

      const cycleA = path.join(realRoot, "cycle-a");
      const cycleB = path.join(realRoot, "cycle-b");
      fs.symlinkSync("missing/../cycle-b", cycleA);
      fs.symlinkSync("missing/../cycle-a", cycleB);

      // Chain of 42 dangling symlinks exceeds MAX_SYMLINK_DEPTH (40)
      for (let i = 0; i < 42; i += 1) {
        const nextName = i === 41 ? "final-missing.txt" : `hop-${i + 1}`;
        fs.symlinkSync(nextName, path.join(realRoot, `hop-${i}`));
      }

      for (const cyclicTarget of [
        eloopLink,
        path.join(eloopLink, "sub", "file.txt"),
        cycleA,
        path.join(realRoot, "hop-0"),
      ]) {
        try {
          assertCanonicalContainment(cyclicTarget, [realRoot], {
            allowNonExistent: true,
          });
          expect.fail(`Expected PATH_TRAVERSAL for ${cyclicTarget}`);
        } catch (err) {
          expect(err.status).toBe(403);
          expect(err.code).toBe("PATH_TRAVERSAL");
        }
      }
    });

    it("throws 400 PATH_ACCESS_ERROR when traversing through a regular file as a directory", () => {
      const regularFile = path.join(realRoot, "plain.txt");
      fs.writeFileSync(regularFile, "data");

      try {
        assertCanonicalContainment(path.join(regularFile, "child.txt"), [
          realRoot,
        ]);
        expect.fail("Expected PATH_ACCESS_ERROR");
      } catch (err) {
        expect(err.status).toBe(400);
        expect(err.code).toBe("PATH_ACCESS_ERROR");
      }
    });

    it("resolves a dangling symlink targeting a non-existent path via an OS-symlinked allowedRoot when allowNonExistent is true", () => {
      const danglingLink = path.join(realRoot, "dangling-via-root");
      fs.symlinkSync(path.join(symlinkRoot, "future.txt"), danglingLink);

      const resolved = assertCanonicalContainment(
        path.join(symlinkRoot, "dangling-via-root"),
        [symlinkRoot],
        { allowNonExistent: true },
      );

      expect(resolved).toBe(path.join(fs.realpathSync(realRoot), "future.txt"));
    });
  });

  describe("resolveExistingEntryInDir", () => {
    it("resolves existing entries via symlinked baseDir and returns null for missing entries, missing dirs, file baseDir, or internal dangling symlinks", () => {
      const existingFile = path.join(realRoot, "entry.json");
      fs.writeFileSync(existingFile, "{}");
      fs.symlinkSync("missing-internal.json", path.join(realRoot, "dangling-in.json"));

      expect(resolveExistingEntryInDir(symlinkRoot, "entry.json")).toBe(
        fs.realpathSync(existingFile),
      );
      expect(resolveExistingEntryInDir(symlinkRoot, "absent.json")).toBeNull();
      expect(resolveExistingEntryInDir(symlinkRoot, "dangling-in.json")).toBeNull();
      expect(
        resolveExistingEntryInDir(path.join(realRoot, "no-such-dir"), "entry.json"),
      ).toBeNull();
      expect(resolveExistingEntryInDir(existingFile, "child")).toBeNull();
    });

    it("rejects invalid baseDir/entryName, traversal segments, and escaping symlinks", () => {
      const outsideFile = path.join(outsideDir, "secret.txt");
      fs.writeFileSync(outsideFile, "secret");
      fs.symlinkSync(outsideFile, path.join(realRoot, "escape.txt"));

      for (const badBase of ["", "   ", null, "bad\0dir"]) {
        try {
          resolveExistingEntryInDir(badBase, "entry.json");
          expect.fail("Expected INVALID_PATH for bad baseDir");
        } catch (err) {
          expect(err.status).toBe(400);
          expect(err.code).toBe("INVALID_PATH");
        }
      }

      for (const badEntry of ["", null, "bad\0entry"]) {
        try {
          resolveExistingEntryInDir(realRoot, badEntry);
          expect.fail("Expected INVALID_PATH for bad entryName");
        } catch (err) {
          expect(err.status).toBe(400);
          expect(err.code).toBe("INVALID_PATH");
        }
      }

      for (const unsafeEntry of [".", "..", "a/b", "a\\b", "../secret"]) {
        try {
          resolveExistingEntryInDir(realRoot, unsafeEntry);
          expect.fail(`Expected FORBIDDEN_PATH for ${unsafeEntry}`);
        } catch (err) {
          expect(err.status).toBe(403);
          expect(err.code).toBe("FORBIDDEN_PATH");
        }
      }

      try {
        resolveExistingEntryInDir(realRoot, "escape.txt");
        expect.fail("Expected PATH_TRAVERSAL");
      } catch (err) {
        expect(err.status).toBe(403);
        expect(err.code).toBe("PATH_TRAVERSAL");
      }
    });
  });
});
