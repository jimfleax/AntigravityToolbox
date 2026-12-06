import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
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
import {
  openSystemDirectory,
  openDirectoryInTerminal,
} from "../../src/services/operationsService.js";

describe("Storage Operations - openSystemDirectory & openDirectoryInTerminal", () => {
  let tempDir;

  beforeEach(() => {
    tempDir = path.join(
      os.tmpdir(),
      `agy-storage-ops-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    );
    fs.mkdirSync(tempDir, { recursive: true });
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe("openSystemDirectory", () => {
    it("rejects non-existent directory with 404 error", () => {
      const missing = path.join(tempDir, "does-not-exist");
      expect(() => openSystemDirectory(missing, { rootDir: tempDir })).toThrow(
        /Directory not found/,
      );
    });

    it("rejects file paths that are not directories with 400 error", () => {
      const filePath = path.join(tempDir, "file.txt");
      fs.writeFileSync(filePath, "hello");
      expect(() => openSystemDirectory(filePath, { rootDir: tempDir })).toThrow(
        /Path is not a directory/,
      );
    });

    it("rejects directories outside allowed boundaries with 403 error", () => {
      expect(() => openSystemDirectory("/etc", { rootDir: tempDir })).toThrow(
        /Access denied/,
      );
    });

    it("spawns platform file manager on valid directory", () => {
      const mockSpawn = vi
        .fn()
        .mockReturnValue({ unref: vi.fn(), on: vi.fn() });
      const result = openSystemDirectory(tempDir, {
        rootDir: tempDir,
        spawnFn: mockSpawn,
        platform: "linux",
      });

      expect(result.success).toBe(true);
      expect(mockSpawn).toHaveBeenCalled();
      const [cmd, args, opts] = mockSpawn.mock.calls[0];
      expect(cmd).toBe("xdg-open");
      expect(args).toEqual([fs.realpathSync(tempDir)]);
      expect(opts.detached).toBe(true);
    });

    it("resolves nested subdirectories and intra-root symlinks to canonical path", () => {
      const nestedDir = path.join(tempDir, "level1", "level2");
      fs.mkdirSync(nestedDir, { recursive: true });
      const realNested = fs.realpathSync(nestedDir);

      const linkDir = path.join(tempDir, "shortcut");
      fs.symlinkSync(nestedDir, linkDir, "dir");

      const mockSpawn = vi
        .fn()
        .mockReturnValue({ unref: vi.fn(), on: vi.fn() });

      const nestedResult = openSystemDirectory(nestedDir, {
        rootDir: tempDir,
        spawnFn: mockSpawn,
        platform: "linux",
      });
      expect(nestedResult.success).toBe(true);
      expect(nestedResult.path).toBe(realNested);
      expect(mockSpawn.mock.calls[0][1]).toEqual([realNested]);

      const linkResult = openSystemDirectory(linkDir, {
        rootDir: tempDir,
        spawnFn: mockSpawn,
        platform: "linux",
      });
      expect(linkResult.success).toBe(true);
      expect(linkResult.path).toBe(realNested);
      expect(mockSpawn.mock.calls[1][1]).toEqual([realNested]);
    });

    it("preserves exact error codes for invalid, missing, non-dir, forbidden, and escaping symlink paths", () => {
      const mockSpawn = vi.fn();
      const filePath = path.join(tempDir, "plain.txt");
      fs.writeFileSync(filePath, "data");

      const escapeLink = path.join(tempDir, "escape-link");
      fs.symlinkSync("/etc", escapeLink, "dir");

      const cases = [
        { input: "   ", status: 400, code: "INVALID_PATH" },
        {
          input: path.join(tempDir, "missing-dir"),
          status: 404,
          code: "DIRECTORY_NOT_FOUND",
        },
        { input: filePath, status: 400, code: "NOT_A_DIRECTORY" },
        { input: "/etc", status: 403, code: "FORBIDDEN_PATH" },
        { input: escapeLink, status: 403, code: "PATH_TRAVERSAL" },
      ];

      for (const testCase of cases) {
        let caught = null;
        try {
          openSystemDirectory(testCase.input, {
            rootDir: tempDir,
            spawnFn: mockSpawn,
          });
        } catch (err) {
          caught = err;
        }
        expect(caught).toBeTruthy();
        expect(caught.status).toBe(testCase.status);
        expect(caught.code).toBe(testCase.code);
      }

      expect(mockSpawn).not.toHaveBeenCalled();
    });
  });

  describe("openDirectoryInTerminal", () => {
    it("spawns terminal emulator with cwd set to target directory", () => {
      const mockSpawn = vi
        .fn()
        .mockReturnValue({ pid: 12345, unref: vi.fn(), on: vi.fn() });
      const result = openDirectoryInTerminal(tempDir, {
        rootDir: tempDir,
        spawnFn: mockSpawn,
        platform: "linux",
        terminalCommand: "kitty",
      });

      expect(result.success).toBe(true);
      expect(mockSpawn).toHaveBeenCalled();
      const [cmd, , opts] = mockSpawn.mock.calls[0];
      const realTempDir = fs.realpathSync(tempDir);
      expect(cmd).toBe("kitty");
      expect(opts.cwd).toBe(realTempDir);
    });

    it("passes --working-directory=<dir> when opening directory in ghostty", () => {
      const mockSpawn = vi
        .fn()
        .mockReturnValue({ pid: 23456, unref: vi.fn(), on: vi.fn() });
      const result = openDirectoryInTerminal(tempDir, {
        rootDir: tempDir,
        spawnFn: mockSpawn,
        platform: "linux",
        terminalCommand: "ghostty",
      });

      expect(result.success).toBe(true);
      expect(mockSpawn).toHaveBeenCalled();
      const [cmd, args, opts] = mockSpawn.mock.calls[0];
      const realTempDir = fs.realpathSync(tempDir);
      expect(cmd).toBe("ghostty");
      expect(args).toEqual([`--working-directory=${realTempDir}`]);
      expect(opts.cwd).toBe(realTempDir);
    });

    it("resolves nested subdirectories and intra-root symlinks for terminal cwd and rejects escapes", () => {
      const nestedDir = path.join(tempDir, "workspace", "sub");
      fs.mkdirSync(nestedDir, { recursive: true });
      const realNested = fs.realpathSync(nestedDir);

      const intraLink = path.join(tempDir, "ws-link");
      fs.symlinkSync(nestedDir, intraLink, "dir");

      const mockSpawn = vi
        .fn()
        .mockReturnValue({ pid: 34567, unref: vi.fn(), on: vi.fn() });

      const nestedRes = openDirectoryInTerminal(nestedDir, {
        rootDir: tempDir,
        spawnFn: mockSpawn,
        platform: "linux",
        terminalCommand: "kitty",
      });
      expect(nestedRes.success).toBe(true);
      expect(nestedRes.path).toBe(realNested);
      expect(mockSpawn.mock.calls[0][2].cwd).toBe(realNested);

      const linkRes = openDirectoryInTerminal(intraLink, {
        rootDir: tempDir,
        spawnFn: mockSpawn,
        platform: "linux",
        terminalCommand: "kitty",
      });
      expect(linkRes.success).toBe(true);
      expect(linkRes.path).toBe(realNested);
      expect(mockSpawn.mock.calls[1][2].cwd).toBe(realNested);

      const escapeLink = path.join(tempDir, "escape-term");
      fs.symlinkSync("/etc", escapeLink, "dir");

      let caught = null;
      try {
        openDirectoryInTerminal(escapeLink, {
          rootDir: tempDir,
          spawnFn: mockSpawn,
          platform: "linux",
          terminalCommand: "kitty",
        });
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeTruthy();
      expect(caught.status).toBe(403);
      expect(caught.code).toBe("PATH_TRAVERSAL");
      expect(mockSpawn).toHaveBeenCalledTimes(2);
    });
  });

  describe("POST /api/operations/open-directory & POST /api/operations/open-terminal-directory", () => {
    it("enforces directory containment and forwards resolved canonical path on valid requests", async () => {
      const testDb = createTestDb();
      const hubDb = createTestHubDb();
      const secretStore = createTestSecretStore();
      const auth = await createAuthenticatedSession(hubDb, secretStore);
      const mockSpawn = vi
        .fn()
        .mockReturnValue({ pid: 44444, unref: vi.fn(), on: vi.fn() });

      const cliDir = path.join(tempDir, "antigravity-cli");
      fs.mkdirSync(cliDir, { recursive: true });
      fs.writeFileSync(
        path.join(cliDir, "hub-config.json"),
        JSON.stringify({ terminal_emulator: "kitty" }),
      );

      const nestedDir = path.join(tempDir, "proj", "nested");
      fs.mkdirSync(nestedDir, { recursive: true });
      const realNested = fs.realpathSync(nestedDir);

      const filePath = path.join(tempDir, "not-a-dir.txt");
      fs.writeFileSync(filePath, "hello");

      const escapeLink = path.join(tempDir, "api-escape");
      fs.symlinkSync("/etc", escapeLink, "dir");

      try {
        const app = createApp({
          db: testDb,
          rootDir: tempDir,
          spawnFn: mockSpawn,
          hubDb,
          secretStore,
        });
        const authed = createAuthedAgent(app, auth);

        const openDirRes = await authed
          .post("/api/operations/open-directory")
          .send({ path: nestedDir });
        expect(openDirRes.status).toBe(200);
        expect(openDirRes.body.success).toBe(true);
        expect(openDirRes.body.path).toBe(realNested);

        const openTermRes = await authed
          .post("/api/operations/open-terminal-directory")
          .send({ path: nestedDir });
        expect(openTermRes.status).toBe(200);
        expect(openTermRes.body.success).toBe(true);
        expect(openTermRes.body.path).toBe(realNested);
        expect(mockSpawn).toHaveBeenCalledTimes(2);
        expect(mockSpawn.mock.calls[1][2].cwd).toBe(realNested);

        for (const endpoint of [
          "/api/operations/open-directory",
          "/api/operations/open-terminal-directory",
        ]) {
          const invalidRes = await authed
            .post(endpoint)
            .send({ path: "   " });
          expect(invalidRes.status).toBe(400);
          expect(invalidRes.body.error.code).toBe("INVALID_PATH");

          const notDirRes = await authed
            .post(endpoint)
            .send({ path: filePath });
          expect(notDirRes.status).toBe(400);
          expect(notDirRes.body.error.code).toBe("NOT_A_DIRECTORY");

          const missingRes = await authed
            .post(endpoint)
            .send({ path: path.join(tempDir, "missing") });
          expect(missingRes.status).toBe(404);
          expect(missingRes.body.error.code).toBe("DIRECTORY_NOT_FOUND");

          const forbiddenRes = await authed
            .post(endpoint)
            .send({ path: "/etc" });
          expect(forbiddenRes.status).toBe(403);
          expect(forbiddenRes.body.error.code).toBe("FORBIDDEN_PATH");

          const escapeRes = await authed
            .post(endpoint)
            .send({ path: escapeLink });
          expect(escapeRes.status).toBe(403);
          expect(escapeRes.body.error.code).toBe("PATH_TRAVERSAL");
        }

        expect(mockSpawn).toHaveBeenCalledTimes(2);
      } finally {
        hubDb.close();
        testDb.close();
      }
    });
  });
});
