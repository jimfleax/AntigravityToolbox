import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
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
  });
});
