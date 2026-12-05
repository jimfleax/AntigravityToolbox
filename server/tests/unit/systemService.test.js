import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createTestDb } from "../helpers/testDb.js";
import {
  DEFAULT_CONFIG,
  getHubConfigPath,
  getSystemConfig,
  updateSystemConfig,
  getSystemStatus,
  checkDatabaseIntegrity,
  formatBytes,
  detectTerminals,
  detectCliTools,
} from "../../src/services/systemService.js";

describe("System Service (server/src/services/systemService.js)", () => {
  let tempDir;
  let testDb;

  beforeEach(() => {
    testDb = createTestDb();
    tempDir = path.join(
      os.tmpdir(),
      "agy-sys-test-" +
        Date.now() +
        "-" +
        Math.random().toString(36).slice(2, 7),
    );
    fs.mkdirSync(tempDir, { recursive: true });
  });

  afterEach(() => {
    if (testDb && testDb.close) {
      try {
        testDb.close();
      } catch {}
    }
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe("DEFAULT_CONFIG & getHubConfigPath", () => {
    it("exports DEFAULT_CONFIG with expected values", () => {
      expect(DEFAULT_CONFIG).toEqual({
        terminal_emulator: "auto",
        custom_terminal_command: "",
        cli_resume_template: "agy --conversation {id}",
        launch_cwd_mode: "workspace",
      });
    });

    it("getHubConfigPath resolves hub-config.json inside antigravity-cli root", () => {
      const configPath = getHubConfigPath(tempDir);
      expect(configPath).toBe(
        path.join(tempDir, "antigravity-cli", "hub-config.json"),
      );
    });
  });

  describe("getSystemConfig", () => {
    it("returns DEFAULT_CONFIG when hub-config.json does not exist", () => {
      const config = getSystemConfig(tempDir);
      expect(config).toEqual(DEFAULT_CONFIG);
    });

    it("reads and parses hub-config.json safely, merging with DEFAULT_CONFIG", () => {
      const configPath = getHubConfigPath(tempDir);
      fs.mkdirSync(path.dirname(configPath), { recursive: true });
      fs.writeFileSync(
        configPath,
        JSON.stringify({
          terminal_emulator: "kitty",
          custom_terminal_command: "kitty -e",
        }),
      );

      const config = getSystemConfig(tempDir);
      expect(config).toEqual({
        terminal_emulator: "kitty",
        custom_terminal_command: "kitty -e",
        cli_resume_template: "agy --conversation {id}",
        launch_cwd_mode: "workspace",
      });
    });

    it("returns DEFAULT_CONFIG if hub-config.json contains malformed JSON", () => {
      const configPath = getHubConfigPath(tempDir);
      fs.mkdirSync(path.dirname(configPath), { recursive: true });
      fs.writeFileSync(configPath, "invalid json content {{{");

      const config = getSystemConfig(tempDir);
      expect(config).toEqual(DEFAULT_CONFIG);
    });
  });

  describe("updateSystemConfig", () => {
    it("creates hub-config.json and merges updates with DEFAULT_CONFIG", () => {
      const updated = updateSystemConfig(
        {
          terminal_emulator: "alacritty",
          launch_cwd_mode: "current",
        },
        tempDir,
      );

      expect(updated.terminal_emulator).toBe("alacritty");
      expect(updated.launch_cwd_mode).toBe("current");
      expect(updated.cli_resume_template).toBe("agy --conversation {id}");

      const onDisk = JSON.parse(
        fs.readFileSync(getHubConfigPath(tempDir), "utf8"),
      );
      expect(onDisk).toEqual(updated);
    });

    it("preserves existing custom settings when updating a single key", () => {
      updateSystemConfig(
        { custom_terminal_command: "wezterm start --" },
        tempDir,
      );
      const updated2 = updateSystemConfig(
        { terminal_emulator: "custom" },
        tempDir,
      );

      expect(updated2.custom_terminal_command).toBe("wezterm start --");
      expect(updated2.terminal_emulator).toBe("custom");
    });

    it("rejects non-object updates with validation error", () => {
      expect(() => updateSystemConfig(null, tempDir)).toThrow(
        /Invalid updates/,
      );
      expect(() => updateSystemConfig("string", tempDir)).toThrow(
        /Invalid updates/,
      );
      expect(() => updateSystemConfig([], tempDir)).toThrow(/Invalid updates/);
    });

    it("validates launch_cwd_mode", () => {
      expect(() =>
        updateSystemConfig({ launch_cwd_mode: "invalid_mode" }, tempDir),
      ).toThrow(/Invalid launch_cwd_mode/);
    });
  });

  describe("formatBytes helper", () => {
    it("formats byte values into human-readable strings", () => {
      expect(formatBytes(0)).toBe("0 B");
      expect(formatBytes(1024)).toBe("1 KB");
      expect(formatBytes(1474560)).toBe("1.41 MB");
      expect(formatBytes(1073741824)).toBe("1 GB");
    });
  });

  describe("getSystemStatus", () => {
    it("gathers live database, path verification, terminal detection, and system info", async () => {
      const status = await getSystemStatus(testDb, tempDir);
      expect(status).toBeDefined();
      expect(status.driver).toBeDefined();
      expect(status.database).toBeDefined();
      expect(status.database.total_conversations).toBe(4);
      expect(status.database.size_formatted).toBeDefined();
      expect(typeof status.database.wal_mode).toBe("boolean");
      expect(status.paths).toBeDefined();
      expect(status.paths.geminiRoot).toBeDefined();
      expect(Array.isArray(status.paths.missing)).toBe(true);
      expect(status.terminal).toBeDefined();
      expect(Array.isArray(status.terminal.available)).toBe(true);
      expect(status.system).toBeDefined();
      expect(status.system.platform).toBe(process.platform);
      expect(status.system.node_version).toBe(process.version);
      expect(typeof status.system.uptime_seconds).toBe("number");
    });
  });

  describe("checkDatabaseIntegrity", () => {
    it("runs PRAGMA quick_check; and returns success with ok integrity", () => {
      const result = checkDatabaseIntegrity(testDb);
      expect(result.success).toBe(true);
      expect(result.integrity).toBe("ok");
      expect(Array.isArray(result.raw)).toBe(true);
      expect(result.checked_at).toBeDefined();
    });
  });

  describe("detectTerminals & detectCliTools", () => {
    function makeExec(dir, name) {
      const fullPath = path.join(dir, name);
      fs.writeFileSync(fullPath, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
      return fullPath;
    }

    it("ignores non-executable files or directories in PATH and respects xdg-terminals.list on Linux", async () => {
      const binDir = path.join(tempDir, "bin");
      fs.mkdirSync(binDir, { recursive: true });
      // Directory named ptyxis should NOT count as executable terminal
      fs.mkdirSync(path.join(binDir, "ptyxis"));
      // Non-executable file named gnome-terminal should NOT count
      fs.writeFileSync(path.join(binDir, "gnome-terminal"), "not-exec", {
        mode: 0o644,
      });
      // Executable ghostty and kitty
      makeExec(binDir, "ghostty");
      makeExec(binDir, "kitty");

      const xdgList = path.join(tempDir, "xdg-terminals.list");
      fs.writeFileSync(xdgList, "# comment\nkitty.desktop\n");

      const result = await detectTerminals({
        platform: "linux",
        env: {},
        pathEnv: binDir,
        xdgTerminalsListPath: xdgList,
      });

      if (process.platform === "win32") {
        // Windows NTFS does not enforce POSIX 0o644 vs 0o755 execute bits,
        // but directories must still be ignored and xdg-terminals.list honored.
        expect(result.available).not.toContain("ptyxis");
        expect(result.available).toEqual(
          expect.arrayContaining(["ghostty", "kitty"]),
        );
      } else {
        expect(result.available).toEqual(["ghostty", "kitty"]);
      }
      expect(result.detected).toBe("kitty");
      expect(result.source).toBe("xdg-terminals.list");
    });

    it("ignores invalid $TERMINAL and falls back to active session hint or ranked executable", async () => {
      const binDir = path.join(tempDir, "bin");
      fs.mkdirSync(binDir, { recursive: true });
      makeExec(binDir, "ghostty");
      makeExec(binDir, "ptyxis");

      const result = await detectTerminals({
        platform: "linux",
        env: {
          TERMINAL: "nonexistent-terminal",
          GHOSTTY_RESOURCES_DIR: "/usr/share/ghostty",
        },
        pathEnv: binDir,
        xdgTerminalsListPath: path.join(tempDir, "missing-xdg-list"),
      });

      expect(result.detected).toBe("ghostty");
      expect(result.source).toBe("env:session");
    });

    it("detects installed macOS .app bundles and Windows wt.exe / pwsh.exe", async () => {
      const appsDir = path.join(tempDir, "Applications");
      fs.mkdirSync(path.join(appsDir, "Ghostty.app"), { recursive: true });
      fs.mkdirSync(path.join(appsDir, "iTerm.app"), { recursive: true });

      const macResult = await detectTerminals({
        platform: "darwin",
        env: {},
        applicationsDirs: [appsDir],
      });
      expect(macResult.available).toContain("Ghostty");
      expect(macResult.available).toContain("iTerm");
      expect(macResult.available).toContain("Terminal");
      expect(macResult.detected).toBe("Ghostty");

      const winBin = path.join(tempDir, "winapps");
      fs.mkdirSync(winBin, { recursive: true });
      makeExec(winBin, "wt.exe");
      makeExec(winBin, "pwsh.exe");

      const winResult = await detectTerminals({
        platform: "win32",
        env: { LOCALAPPDATA: tempDir },
        pathEnv: winBin,
      });
      expect(winResult.available).toContain("wt.exe");
      expect(winResult.available).toContain("pwsh.exe");
      expect(winResult.detected).toBe("wt.exe");
    });

    it("detects installed Antigravity/Gemini CLI binaries", async () => {
      const binDir = path.join(tempDir, "cli-bin");
      fs.mkdirSync(binDir, { recursive: true });
      const agyPath = makeExec(binDir, "agy");
      makeExec(binDir, "antigravity");

      const cli = await detectCliTools({ pathEnv: binDir, platform: "linux" });
      expect(cli.available).toEqual(["agy", "antigravity"]);
      expect(cli.detected).toBe("agy");
      expect(cli.paths.agy).toBe(agyPath);
    });
  });
});
