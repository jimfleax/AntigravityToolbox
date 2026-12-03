import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createApp } from "../../src/app.js";
import { parseCliArgs, getHelpText, getPackageVersion } from "../../src/cli.js";
import { createTestDb } from "../helpers/testDb.js";
import {
  createTestHubDb,
  createTestSecretStore,
  createAuthenticatedSession,
  createAuthedAgent,
} from "../helpers/testAuth.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe("Phase 6: Production Packaging & CLI Integration Tests", () => {
  let app;
  let authed;
  let hubDb;
  let testDb;
  let tempClientDir;

  beforeEach(async () => {
    testDb = createTestDb();
    hubDb = createTestHubDb();
    const secretStore = createTestSecretStore();
    const auth = await createAuthenticatedSession(hubDb, secretStore);
    tempClientDir = path.join(
      os.tmpdir(),
      `agy-phase6-client-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    );
    fs.mkdirSync(path.join(tempClientDir, "assets"), { recursive: true });

    // Seed mock index.html and static asset
    fs.writeFileSync(
      path.join(tempClientDir, "index.html"),
      '<!DOCTYPE html><html><head><title>Antigravity Hub</title></head><body><div id="root"></div></body></html>',
    );
    fs.writeFileSync(
      path.join(tempClientDir, "assets", "app.js"),
      'console.log("Antigravity Client Loaded");',
    );
    fs.writeFileSync(
      path.join(tempClientDir, "antigravity-icon.png"),
      "mock-binary-icon-data",
    );

    app = createApp({
      db: testDb,
      clientDistDir: tempClientDir,
      serveStatic: true,
      hubDb,
      secretStore,
    });
    authed = createAuthedAgent(app, auth);
  });

  afterEach(() => {
    hubDb?.close();
    if (testDb && testDb.close) {
      try {
        testDb.close();
      } catch {}
    }
    if (fs.existsSync(tempClientDir)) {
      fs.rmSync(tempClientDir, { recursive: true, force: true });
    }
  });

  describe("Unified Production Static Hosting", () => {
    it("serves index.html at root GET /", async () => {
      const res = await authed.get("/");
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toMatch(/text\/html/);
      expect(res.text).toContain("<title>Antigravity Hub</title>");
    });

    it("serves static assets from /assets directory", async () => {
      const res = await authed.get("/assets/app.js");
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toMatch(/javascript/);
      expect(res.text).toContain('console.log("Antigravity Client Loaded");');
    });

    it("serves static root assets like /antigravity-icon.png", async () => {
      const res = await authed.get("/antigravity-icon.png");
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toMatch(/image\/png/);
      const content = res.text || (res.body ? res.body.toString("utf8") : "");
      expect(content).toBe("mock-binary-icon-data");
    });

    it("falls back to index.html for non-API client routes (GET /conversations)", async () => {
      const res = await authed.get("/conversations");
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toMatch(/text\/html/);
      expect(res.text).toContain('<div id="root"></div>');
    });

    it("falls back to index.html for parameterized client routes (GET /conversations/uuid-1234)", async () => {
      const res = await authed.get("/conversations/uuid-1234");
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toMatch(/text\/html/);
      expect(res.text).toContain('<div id="root"></div>');
    });
  });

  describe("API Precedence and Route Isolation", () => {
    it("retains JSON response for valid API route GET /api/health", async () => {
      const res = await authed.get("/api/health");
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toMatch(/json/);
      expect(res.body).toHaveProperty("status", "ok");
    });

    it("returns JSON 404 for unknown /api/* routes instead of index.html", async () => {
      const res = await authed.get("/api/does-not-exist");
      expect(res.status).toBe(404);
      expect(res.headers["content-type"]).toMatch(/json/);
      expect(res.body).toHaveProperty("error");
      expect(res.body.error.code).toBe("NOT_FOUND");
    });
  });

  describe("CLI Arguments & Options Parsing", () => {
    it("defaults to port 3001 and openBrowser true", () => {
      const opts = parseCliArgs([]);
      expect(opts.port).toBe(3001);
      expect(opts.openBrowser).toBe(true);
      expect(opts.help).toBe(false);
      expect(opts.version).toBe(false);
    });

    it("parses custom port flag --port 8080 and alias -p 9000", () => {
      expect(parseCliArgs(["--port", "8080"]).port).toBe(8080);
      expect(parseCliArgs(["-p", "9000"]).port).toBe(9000);
    });

    it("throws descriptive error on invalid port", () => {
      expect(() => parseCliArgs(["--port", "not-a-port"])).toThrow(
        /Invalid port number/,
      );
      expect(() => parseCliArgs(["--port", "999999"])).toThrow(
        /Invalid port number/,
      );
    });

    it("parses --no-open flag to disable browser launching", () => {
      const opts = parseCliArgs(["--no-open"]);
      expect(opts.openBrowser).toBe(false);
    });

    it("parses --data-dir flag", () => {
      const opts = parseCliArgs(["--data-dir", "/tmp/custom-gemini"]);
      expect(opts.dataDir).toBe("/tmp/custom-gemini");
    });

    it("parses --help and -h flags", () => {
      expect(parseCliArgs(["--help"]).help).toBe(true);
      expect(parseCliArgs(["-h"]).help).toBe(true);
      expect(getHelpText()).toContain("USAGE:");
    });

    it("parses --version and -v flags", () => {
      expect(parseCliArgs(["--version"]).version).toBe(true);
      expect(parseCliArgs(["-v"]).version).toBe(true);
      expect(getPackageVersion()).toMatch(/^\d+\.\d+\.\d+/);
    });
  });

  describe("Executable Binary CLI Smoke Tests", () => {
    const binPath = path.resolve(__dirname, "../../../bin/antigravity-hub.js");

    it("executes bin/antigravity-hub.js --help and returns exit code 0", () => {
      const proc = spawnSync("node", [binPath, "--help"], { encoding: "utf8" });
      expect(proc.status).toBe(0);
      expect(proc.stdout).toContain("Antigravity Toolbox");
      expect(proc.stdout).toContain("--port");
    });

    it("executes bin/antigravity-hub.js --version and returns exit code 0", () => {
      const proc = spawnSync("node", [binPath, "--version"], {
        encoding: "utf8",
      });
      expect(proc.status).toBe(0);
      expect(proc.stdout.trim()).toMatch(/^\d+\.\d+\.\d+/);
    });
  });
});
