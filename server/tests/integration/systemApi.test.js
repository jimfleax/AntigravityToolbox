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
  getHubConfigPath,
  updateSystemConfig,
} from "../../src/services/systemService.js";
import { launchTerminalSession } from "../../src/services/operationsService.js";

describe("System API & Terminal Fallback Integration Tests", () => {
  let app;
  let authed;
  let hubDb;
  let testDb;
  let tempDir;

  beforeEach(async () => {
    testDb = createTestDb();
    hubDb = createTestHubDb();
    const secretStore = createTestSecretStore();
    const auth = await createAuthenticatedSession(hubDb, secretStore);
    tempDir = path.join(
      os.tmpdir(),
      "agy-sys-api-test-" +
        Date.now() +
        "-" +
        Math.random().toString(36).slice(2, 7),
    );
    fs.mkdirSync(tempDir, { recursive: true });
    app = createApp({ db: testDb, rootDir: tempDir, hubDb, secretStore });
    authed = createAuthedAgent(app, auth);
  });

  afterEach(() => {
    hubDb?.close();
    if (testDb && testDb.close) {
      try {
        testDb.close();
      } catch {}
    }
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe("GET /api/system/status", () => {
    it("returns 200 with full diagnostic metadata", async () => {
      const res = await authed.get("/api/system/status");
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.driver).toBeDefined();
      expect(res.body.database).toBeDefined();
      expect(res.body.database.total_conversations).toBe(4);
      expect(res.body.paths).toBeDefined();
      expect(res.body.paths.rootSource).toBeDefined();
      expect(res.body.terminal).toBeDefined();
      expect("source" in res.body.terminal).toBe(true);
      expect(res.body.cli_tools).toBeDefined();
      expect(Array.isArray(res.body.cli_tools.available)).toBe(true);
      expect(res.body.system).toBeDefined();
      expect(res.body.system.platform).toBe(process.platform);
    });

    it("returns 200 with missing database status when conversation_summaries.db does not exist", async () => {
      const ideOnlyRoot = path.join(tempDir, "ide-only-root");
      fs.mkdirSync(path.join(ideOnlyRoot, "antigravity", "conversations"), {
        recursive: true,
      });
      const secretStore = createTestSecretStore();
      const auth = await createAuthenticatedSession(hubDb, secretStore);
      const noDbApp = createApp({
        rootDir: ideOnlyRoot,
        hubDb,
        secretStore,
      });
      const noDbAuthed = createAuthedAgent(noDbApp, auth);

      const res = await noDbAuthed.get("/api/system/status");
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.database.available).toBe(false);
      expect(res.body.database.profile).toBe("missing");
      expect(res.body.database.total_conversations).toBe(0);
      expect(res.body.paths.surfaces.ide.exists).toBe(true);
      expect(res.body.paths.surfaces.cli.exists).toBe(false);
    });
  });

  describe("GET /api/system/config & POST /api/system/config", () => {
    it("GET returns 200 with default configuration initially", async () => {
      const res = await authed.get("/api/system/config");
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.config).toEqual({
        terminal_emulator: "auto",
        custom_terminal_command: "",
        cli_resume_template: "agy --conversation {id}",
        launch_cwd_mode: "workspace",
      });
    });

    it("POST updates configuration and persists to disk", async () => {
      const updatePayload = {
        terminal_emulator: "custom",
        custom_terminal_command: "foot --",
        cli_resume_template: "antigravity resume {id}",
      };

      const postRes = await authed
        .post("/api/system/config")
        .send(updatePayload);

      expect(postRes.status).toBe(200);
      expect(postRes.body.success).toBe(true);
      expect(postRes.body.config.terminal_emulator).toBe("custom");
      expect(postRes.body.config.custom_terminal_command).toBe("foot --");
      expect(postRes.body.config.cli_resume_template).toBe(
        "antigravity resume {id}",
      );

      // Verify persistence via GET
      const getRes = await authed.get("/api/system/config");
      expect(getRes.status).toBe(200);
      expect(getRes.body.config.terminal_emulator).toBe("custom");
      expect(getRes.body.config.custom_terminal_command).toBe("foot --");

      // Verify file on disk
      const configPath = getHubConfigPath(tempDir);
      expect(fs.existsSync(configPath)).toBe(true);
    });

    it("POST rejects invalid launch_cwd_mode with 400", async () => {
      const res = await authed
        .post("/api/system/config")
        .send({ launch_cwd_mode: "invalid_value" });

      expect(res.status).toBe(400);
      expect(res.body.error).toBeDefined();
      expect(res.body.error.code).toBe("INVALID_LAUNCH_CWD_MODE");
    });
  });

  describe("POST /api/system/check-db", () => {
    it("returns 200 with database integrity status", async () => {
      const res = await authed.post("/api/system/check-db");
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.integrity).toBe("ok");
      expect(Array.isArray(res.body.raw)).toBe(true);
      expect(res.body.checked_at).toBeDefined();
    });
  });

  describe("POST /api/system/refresh-db", () => {
    it("returns 200 and refreshes db connection cache", async () => {
      const res = await authed.post("/api/system/refresh-db");
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe("Database connection cache refreshed");
    });
  });

  describe("Operations Service Terminal Launcher Config Fallback", () => {
    it("uses custom_terminal_command from config when options.terminalCommand is not supplied", () => {
      updateSystemConfig(
        {
          terminal_emulator: "custom",
          custom_terminal_command: "foot --",
        },
        tempDir,
      );

      const mockSpawn = vi.fn().mockReturnValue({
        pid: 12345,
        unref: vi.fn(),
      });

      const result = launchTerminalSession("conv-root-1", {
        rootDir: tempDir,
        spawnFn: mockSpawn,
        workspacePath: "/test/workspace",
      });

      expect(result.success).toBe(true);
      expect(result.spawned).toBe(true);
      expect(mockSpawn).toHaveBeenCalled();
      const [bin, args] = mockSpawn.mock.calls[0];
      expect(bin).toBe("foot");
      expect(args).toEqual(["--", "agy", "--conversation", "conv-root-1"]);
    });

    it("uses terminal_emulator from config when set to a specific emulator", () => {
      updateSystemConfig(
        {
          terminal_emulator: "kitty",
          custom_terminal_command: "",
        },
        tempDir,
      );

      const mockSpawn = vi.fn().mockReturnValue({
        pid: 54321,
        unref: vi.fn(),
      });

      const result = launchTerminalSession("conv-root-1", {
        rootDir: tempDir,
        spawnFn: mockSpawn,
      });

      expect(result.success).toBe(true);
      expect(result.spawned).toBe(true);
      expect(mockSpawn).toHaveBeenCalled();
      const [bin, args] = mockSpawn.mock.calls[0];
      expect(bin).toBe("kitty");
      expect(args).toEqual([
        "--directory",
        process.cwd(),
        "agy",
        "--conversation",
        "conv-root-1",
      ]);
    });
  });
});
