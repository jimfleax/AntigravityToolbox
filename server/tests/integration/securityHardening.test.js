import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import net from "node:net";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  createApp,
  isLoopbackOrigin,
  LOOPBACK_ORIGIN_REGEX,
} from "../../src/app.js";
import { createTestDb } from "../helpers/testDb.js";
import {
  createTestHubDb,
  createTestSecretStore,
  createAuthenticatedSession,
  createAuthedAgent,
} from "../helpers/testAuth.js";

async function createAuthedSecurityApp(deps = {}) {
  const hubDb = createTestHubDb();
  const secretStore = createTestSecretStore();
  const auth = await createAuthenticatedSession(hubDb, secretStore);
  const app = createApp({ ...deps, hubDb, secretStore });
  const authed = createAuthedAgent(app, auth);
  return { app, authed, hubDb };
}
import {
  assertCanonicalContainment,
  isPathWithinRoots,
} from "../../src/utils/pathSecurity.js";
import {
  isConversationLocked,
  deleteConversation,
  launchTerminalSession,
  openSystemDirectory,
  openDirectoryInTerminal,
} from "../../src/services/operationsService.js";
import {
  scanDiskConversations,
  getActiveLocks,
  auditConversations,
} from "../../src/services/discoveryService.js";
import {
  validateSafeSkillPath,
  getSkillContent,
  openSkillInEditor,
  revealSkillInFolder,
  validateEditorBinary,
  ALLOWED_EDITORS,
} from "../../src/services/skillService.js";
import {
  resolveSafeArtifactPath,
  getArtifactContent,
  getConversationArtifacts,
  getConversationMeta,
  listAllArtifacts,
  clearArtifactCache,
} from "../../src/services/artifactService.js";
import { getConversationTranscript } from "../../src/services/transcriptService.js";
import {
  searchConversations,
  searchFallbackLike,
} from "../../src/services/searchService.js";
import {
  executeStorageCleanup,
  updateSystemConfig,
  getHubConfigPath,
} from "../../src/services/systemService.js";
import {
  registerConnectionCloseHook,
  closeAllConnections,
  SqliteDatabaseWrapper,
  createConnection,
  getDb,
  executeWriteTransaction,
} from "../../src/db/connection.js";
import { createShutdownHandler } from "../../../bin/antigravity-hub.js";
import {
  createElectronSecretProvider,
  focusBrowserWindow,
  isAllowedExternalUrl,
  isAllowedLocalAppNavigation,
} from "../../../electron/securityBridge.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "../../..");

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

describe("Phase 0 Security, Presence Lock & Symlink Hardening", () => {
  let tempDir;
  let outsideDir;
  let db;
  let mockSpawn;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-p0-sec-"));
    outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-p0-out-"));
    db = createTestDb();
    mockSpawn = vi.fn().mockReturnValue({
      pid: 42424,
      on: vi.fn(),
      unref: vi.fn(),
    });
    clearArtifactCache();
  });

  afterEach(() => {
    try {
      closeAllConnections();
    } catch {}
    if (db && db.close) {
      try {
        db.close();
      } catch {}
    }
    for (const dir of [tempDir, outsideDir]) {
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
    clearArtifactCache();
  });

  describe("1. Loopback CORS & Mutating Origin/Referer Guard (R-4.1-01)", () => {
    it("exports LOOPBACK_ORIGIN_REGEX and validates loopback origins strictly", () => {
      expect(LOOPBACK_ORIGIN_REGEX).toBeInstanceOf(RegExp);
      expect(isLoopbackOrigin("http://localhost:3000")).toBe(true);
      expect(isLoopbackOrigin("http://127.0.0.1:3001")).toBe(true);
      expect(isLoopbackOrigin("https://127.0.0.1:8443")).toBe(true);
      expect(isLoopbackOrigin("http://[::1]:5173")).toBe(true);
      expect(isLoopbackOrigin("http://localhost")).toBe(true);

      expect(isLoopbackOrigin("null")).toBe(false);
      expect(isLoopbackOrigin("")).toBe(false);
      expect(isLoopbackOrigin(undefined)).toBe(false);
      expect(isLoopbackOrigin("http://localhost.evil.com")).toBe(false);
      expect(isLoopbackOrigin("http://evil@localhost:3000")).toBe(false);
      expect(isLoopbackOrigin("file://")).toBe(false);
      expect(isLoopbackOrigin("https://evil.example")).toBe(false);
      expect(isLoopbackOrigin("http://localhost:99999")).toBe(false);
      expect(isLoopbackOrigin("http://localhost:0")).toBe(false);
    });

    it("permits loopback Origins on GET /api/health with credentials: true", async () => {
      const app = createApp({ db, rootDir: tempDir, spawnFn: mockSpawn });

      for (const origin of [
        "http://localhost:3000",
        "http://127.0.0.1:3001",
        "http://[::1]:5173",
      ]) {
        const res = await request(app).get("/api/health").set("Origin", origin);
        expect(res.status).toBe(200);
        expect(res.headers["access-control-allow-origin"]).toBe(origin);
        expect(res.headers["access-control-allow-credentials"]).toBe("true");
      }
    });

    it("rejects untrusted Origins with 403 FORBIDDEN_ORIGIN and no CORS allow header", async () => {
      const app = createApp({ db, rootDir: tempDir, spawnFn: mockSpawn });

      for (const badOrigin of [
        "https://evil.example",
        "http://localhost.evil.com",
        "http://evil@localhost:3000",
        "null",
      ]) {
        const res = await request(app)
          .get("/api/conversations")
          .set("Origin", badOrigin);
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe("FORBIDDEN_ORIGIN");
        expect(res.body.error.retryable).toBe(false);
        expect(res.headers["access-control-allow-origin"]).toBeUndefined();
      }
    });

    it("blocks mutating /api requests with untrusted Origin or Referer with 403 FORBIDDEN_ORIGIN", async () => {
      const app = createApp({ db, rootDir: tempDir, spawnFn: mockSpawn });

      const postBadOrigin = await request(app)
        .post("/api/system/config")
        .set("Origin", "https://evil.example")
        .send({ launch_cwd_mode: "workspace" });
      expect(postBadOrigin.status).toBe(403);
      expect(postBadOrigin.body.error.code).toBe("FORBIDDEN_ORIGIN");

      const delBadReferer = await request(app)
        .delete("/api/conversations/conv-root-1")
        .set("Referer", "https://evil.example/evil.html");
      expect(delBadReferer.status).toBe(403);
      expect(delBadReferer.body.error.code).toBe("FORBIDDEN_ORIGIN");

      const postMalformedReferer = await request(app)
        .post("/api/system/config")
        .set("Referer", "not-a-valid-url")
        .send({ launch_cwd_mode: "workspace" });
      expect(postMalformedReferer.status).toBe(403);
      expect(postMalformedReferer.body.error.code).toBe("FORBIDDEN_ORIGIN");

      const postDupSlashBadReferer = await request(app)
        .post("//api/system/config")
        .set("Referer", "https://evil.example/csrf")
        .send({ launch_cwd_mode: "workspace" });
      expect(postDupSlashBadReferer.status).toBe(403);
      expect(postDupSlashBadReferer.body.error.code).toBe("FORBIDDEN_ORIGIN");
    });

    it("allows mutating requests without Origin/Referer or with loopback Origin/Referer, and allows GET with cross-origin Referer", async () => {
      const { authed, hubDb } = await createAuthedSecurityApp({
        db,
        rootDir: tempDir,
        spawnFn: mockSpawn,
      });

      const noHeaders = await authed
        .post("/api/system/config")
        .send({ launch_cwd_mode: "workspace" });
      expect(noHeaders.status).toBe(200);

      const loopbackHeaders = await authed
        .post("/api/system/config")
        .set("Origin", "http://127.0.0.1:3001")
        .set("Referer", "http://127.0.0.1:3001/settings")
        .send({ launch_cwd_mode: "workspace" });
      expect(loopbackHeaders.status).toBe(200);

      // Simulate browser redirect on GET with external Referer (e.g. Google OAuth callback)
      const getExternalReferer = await authed
        .get("/api/health")
        .set("Referer", "https://accounts.google.com/");
      expect(getExternalReferer.status).toBe(200);
      hubDb.close();
    });

    it("returns JSON 404 NOT_FOUND for exact /api (GET and POST) even when serveStatic is enabled", async () => {
      const distDir = path.join(tempDir, "client-dist");
      fs.mkdirSync(distDir, { recursive: true });
      fs.writeFileSync(
        path.join(distDir, "index.html"),
        "<html><body>SPA</body></html>",
      );

      const { authed, hubDb } = await createAuthedSecurityApp({
        db,
        rootDir: tempDir,
        clientDistDir: distDir,
        serveStatic: true,
      });

      const getApi = await authed.get("/api");
      expect(getApi.status).toBe(404);
      expect(getApi.headers["content-type"]).toContain("application/json");
      expect(getApi.body.error.code).toBe("NOT_FOUND");

      const postApi = await authed.post("/api");
      expect(postApi.status).toBe(404);
      expect(postApi.headers["content-type"]).toContain("application/json");
      expect(postApi.body.error.code).toBe("NOT_FOUND");
      hubDb.close();
    });
  });

  describe("2. createApp(dependencies) Dependency Injection (R-4.1-04)", () => {
    it("binds hubDb, secretProvider, driveAdapter, oauthProvider, and electronHooks onto app.locals", () => {
      const hubDb = { tag: "hubDb" };
      const secretProvider = { tag: "secretProvider" };
      const driveAdapter = { tag: "driveAdapter" };
      const oauthProvider = { tag: "oauthProvider" };
      const electronHooks = { focusWindow: vi.fn() };

      const app = createApp({
        db,
        rootDir: tempDir,
        hubDb,
        secretProvider,
        driveAdapter,
        oauthProvider,
        electronHooks,
      });

      expect(app.locals.hubDb).toBe(hubDb);
      expect(app.locals.secretProvider).toBe(secretProvider);
      expect(app.locals.driveAdapter).toBe(driveAdapter);
      expect(app.locals.oauthProvider).toBe(oauthProvider);
      expect(app.locals.electronHooks).toBe(electronHooks);
    });
  });

  describe("3. verifyLive Presence Lock Default (R-4.1-02)", () => {
    it("defaults verifyLive to true even when rootDir is supplied", async () => {
      const presenceDir = path.join(tempDir, "antigravity-cli", "presence");
      const convDir = path.join(tempDir, "antigravity-cli", "conversations");
      fs.mkdirSync(presenceDir, { recursive: true });
      fs.mkdirSync(convDir, { recursive: true });

      const staleLockPath = path.join(presenceDir, "conv-root-1.lock");
      const activeLockPath = path.join(presenceDir, "conv-root-2.lock");
      fs.writeFileSync(staleLockPath, "");
      fs.writeFileSync(activeLockPath, "");

      const activeStat = fs.statSync(activeLockPath);
      const procLocksPath = path.join(tempDir, "proc-locks");
      fs.writeFileSync(
        procLocksPath,
        `1: FLOCK  ADVISORY  WRITE 12345 00:23:${activeStat.ino} 0 EOF\n`,
      );

      // Unheld lock must be false when rootDir is passed (no verifyLive: false override)
      expect(
        isConversationLocked("conv-root-1", {
          rootDir: tempDir,
          procLocksPath,
        }),
      ).toBe(false);
      // Held lock inode must be true
      expect(
        isConversationLocked("conv-root-2", {
          rootDir: tempDir,
          procLocksPath,
        }),
      ).toBe(true);
      // Explicit verifyLive: false override still returns true for file existence
      expect(
        isConversationLocked("conv-root-1", {
          rootDir: tempDir,
          verifyLive: false,
        }),
      ).toBe(true);

      // deleteConversation succeeds on stale lock without force
      const delRes = deleteConversation(db, "conv-root-1", {
        rootDir: tempDir,
        procLocksPath,
        force: false,
      });
      expect(delRes.success).toBe(true);

      // deleteConversation throws 409 PRESENCE_LOCKED on held inode
      expect(() =>
        deleteConversation(db, "conv-root-2", {
          rootDir: tempDir,
          procLocksPath,
          force: false,
        }),
      ).toThrow(/presence lock/i);

      // discoveryService defaults verifyLive = true with rootDir
      const diskMap = await scanDiskConversations({
        rootDir: tempDir,
        procLocksPath,
      });
      expect(diskMap.get("conv-root-2").hasPresenceLock).toBe(true);
      expect(diskMap.get("conv-root-2").isPresenceLockStale).toBe(false);

      const activeLocks = await getActiveLocks({
        rootDir: tempDir,
        procLocksPath,
      });
      expect(activeLocks).toEqual(["conv-root-2"]);

      const wrappedDb = new SqliteDatabaseWrapper(db, "better-sqlite3", false);
      const audit = await auditConversations({
        rootDir: tempDir,
        dbInstance: wrappedDb,
        procLocksPath,
      });
      expect(audit.activeLocks).toEqual(["conv-root-2"]);
    });
  });

  describe("4. Canonical Path Containment & Symlink Traversal Prevention (R-4.1-03)", () => {
    it("pathSecurity helpers handle OS-symlinked roots, dangling symlinks, and allowNonExistent ancestor walks", () => {
      const realRoot = path.join(tempDir, "real-root");
      fs.mkdirSync(realRoot, { recursive: true });
      const symlinkRoot = path.join(tempDir, "link-root");
      fs.symlinkSync(realRoot, symlinkRoot, "dir");

      const insideFile = path.join(realRoot, "safe.txt");
      fs.writeFileSync(insideFile, "ok");

      // OS-symlinked root normalization works for valid file
      expect(isPathWithinRoots(realRoot, [realRoot])).toBe(true);
      const resolvedInside = assertCanonicalContainment(
        path.join(symlinkRoot, "safe.txt"),
        [symlinkRoot],
      );
      expect(resolvedInside).toBe(fs.realpathSync(insideFile));

      // Null byte & empty path rejected
      expect(() => assertCanonicalContainment("", [realRoot])).toThrow();
      expect(() =>
        assertCanonicalContainment("bad\0path", [realRoot]),
      ).toThrow();

      // Dangling symlink pointing outside root -> 403 PATH_TRAVERSAL
      const danglingOut = path.join(realRoot, "dangling-out.txt");
      fs.symlinkSync(path.join(outsideDir, "missing-secret.txt"), danglingOut);
      expect(() =>
        assertCanonicalContainment(danglingOut, [realRoot]),
      ).toThrow();
      try {
        assertCanonicalContainment(danglingOut, [realRoot]);
      } catch (err) {
        expect(err.status).toBe(403);
        expect(err.code).toBe("PATH_TRAVERSAL");
      }

      // allowNonExistent: true rejects nested file under escaping symlinked parent dir
      const escapingParentLink = path.join(realRoot, "escape-dir");
      fs.symlinkSync(outsideDir, escapingParentLink, "dir");
      expect(() =>
        assertCanonicalContainment(
          path.join(escapingParentLink, "nested", "restore.txt"),
          [realRoot],
          { allowNonExistent: true },
        ),
      ).toThrow();
      try {
        assertCanonicalContainment(
          path.join(escapingParentLink, "nested", "restore.txt"),
          [realRoot],
          { allowNonExistent: true },
        );
      } catch (err) {
        expect(err.status).toBe(403);
        expect(err.code).toBe("PATH_TRAVERSAL");
      }

      // allowNonExistent: true resolves safe non-existent nested target inside root
      const safeNewTarget = assertCanonicalContainment(
        path.join(symlinkRoot, "new-subdir", "nested", "file.md"),
        [symlinkRoot],
        { allowNonExistent: true },
      );
      expect(safeNewTarget).toBe(
        path.join(fs.realpathSync(realRoot), "new-subdir", "nested", "file.md"),
      );
    });

    it("blocks symlink escapes in skillService and GET /api/skills/content with 403 PATH_TRAVERSAL", async () => {
      const skillsDir = path.join(tempDir, "config", "skills");
      fs.mkdirSync(skillsDir, { recursive: true });

      const secretFile = path.join(outsideDir, "secret.txt");
      fs.writeFileSync(secretFile, "TOP_SECRET");

      // 1. Direct symlinked skill directory pointing outside
      const escapingSkillDir = path.join(skillsDir, "evil-skill");
      fs.symlinkSync(outsideDir, escapingSkillDir, "dir");

      expect(() =>
        validateSafeSkillPath(path.join(escapingSkillDir, "secret.txt"), {
          rootDir: tempDir,
        }),
      ).toThrow();
      try {
        validateSafeSkillPath(path.join(escapingSkillDir, "secret.txt"), {
          rootDir: tempDir,
        });
      } catch (err) {
        expect(err.status).toBe(403);
        expect(err.code).toBe("PATH_TRAVERSAL");
      }

      // 2. Valid skill directory containing symlinked SKILL.md pointing outside
      const validDirWithBadMd = path.join(skillsDir, "tricky-skill");
      fs.mkdirSync(validDirWithBadMd, { recursive: true });
      fs.symlinkSync(secretFile, path.join(validDirWithBadMd, "SKILL.md"));

      try {
        getSkillContent(validDirWithBadMd, { rootDir: tempDir });
        expect.fail("Expected PATH_TRAVERSAL error");
      } catch (err) {
        expect(err.status).toBe(403);
        expect(err.code).toBe("PATH_TRAVERSAL");
      }

      const { authed, hubDb } = await createAuthedSecurityApp({
        db,
        rootDir: tempDir,
        spawnFn: mockSpawn,
      });
      const res = await authed.get(
        `/api/skills/content?path=${encodeURIComponent(path.join(validDirWithBadMd, "SKILL.md"))}`,
      );
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("PATH_TRAVERSAL");
      hubDb.close();
    });

    it("blocks file, directory, and dangling symlink escapes in artifactService & endpoints with 403 PATH_TRAVERSAL", async () => {
      const brainDir = path.join(
        tempDir,
        "antigravity-cli",
        "brain",
        "conv-root-1",
      );
      fs.mkdirSync(brainDir, { recursive: true });

      const secretFile = path.join(outsideDir, "secret.txt");
      fs.writeFileSync(secretFile, "OUTSIDE_ARTIFACT_SECRET");

      // Symlink file
      fs.symlinkSync(secretFile, path.join(brainDir, "leak.md"));
      // Symlink dir
      fs.symlinkSync(outsideDir, path.join(brainDir, "linked-dir"), "dir");
      // Dangling symlink
      fs.symlinkSync(
        path.join(outsideDir, "nonexistent.txt"),
        path.join(brainDir, "dangling.md"),
      );

      for (const badRel of [
        "leak.md",
        "linked-dir/secret.txt",
        "dangling.md",
      ]) {
        try {
          resolveSafeArtifactPath("conv-root-1", badRel, tempDir);
          expect.fail(`Expected PATH_TRAVERSAL for ${badRel}`);
        } catch (err) {
          expect(err.status).toBe(403);
          expect(err.code).toBe("PATH_TRAVERSAL");
        }
      }

      // Escaping companion metadata symlink
      fs.writeFileSync(path.join(brainDir, "normal.md"), "# Normal");
      const secretMeta = path.join(outsideDir, "meta.json");
      fs.writeFileSync(secretMeta, JSON.stringify({ summary: "LEAKED" }));
      fs.symlinkSync(
        secretMeta,
        path.join(brainDir, "normal.md.metadata.json"),
      );

      expect(() =>
        getArtifactContent("conv-root-1", "normal.md", {
          rootDir: tempDir,
          db,
        }),
      ).toThrow();

      const { authed, hubDb } = await createAuthedSecurityApp({
        db,
        rootDir: tempDir,
        spawnFn: mockSpawn,
      });
      const contentRes = await authed.get(
        "/api/artifacts/content?conversationId=conv-root-1&path=leak.md",
      );
      expect(contentRes.status).toBe(403);
      expect(contentRes.body.error.code).toBe("PATH_TRAVERSAL");

      const rawRes = await authed.get(
        "/api/artifacts/raw?conversationId=conv-root-1&path=linked-dir/secret.txt",
      );
      expect(rawRes.status).toBe(403);
      expect(rawRes.body.error.code).toBe("PATH_TRAVERSAL");
      hubDb.close();
    });

    it("blocks symlinked directory escape in openSystemDirectory and openDirectoryInTerminal with 403 PATH_TRAVERSAL", () => {
      const symlinkDir = path.join(tempDir, "escape-etc");
      fs.symlinkSync("/etc", symlinkDir, "dir");

      try {
        openSystemDirectory(symlinkDir, {
          rootDir: tempDir,
          spawnFn: mockSpawn,
        });
        expect.fail("Expected PATH_TRAVERSAL");
      } catch (err) {
        expect(err.status).toBe(403);
        expect(err.code).toBe("PATH_TRAVERSAL");
      }

      try {
        openDirectoryInTerminal(symlinkDir, {
          rootDir: tempDir,
          spawnFn: mockSpawn,
        });
        expect.fail("Expected PATH_TRAVERSAL");
      } catch (err) {
        expect(err.status).toBe(403);
        expect(err.code).toBe("PATH_TRAVERSAL");
      }

      expect(mockSpawn).not.toHaveBeenCalled();
    });
  });

  describe("5. Process Spawner Allowlists & Spawn Failure Handling (4.1/PRD.md #5)", () => {
    it("validates editor binaries strictly and forwards spawnFn / returns accurate failure on throw", async () => {
      expect(ALLOWED_EDITORS.has("cursor")).toBe(true);
      expect(validateEditorBinary(undefined)).toBe("code");

      const skillsDir = path.join(tempDir, "config", "skills", "valid-skill");
      fs.mkdirSync(skillsDir, { recursive: true });
      const skillFile = path.join(skillsDir, "SKILL.md");
      fs.writeFileSync(skillFile, "---\nname: valid-skill\n---\n# Hi");

      const { authed, hubDb } = await createAuthedSecurityApp({
        db,
        rootDir: tempDir,
        spawnFn: mockSpawn,
      });

      for (const badEditor of [
        "bash -c whoami",
        "/bin/sh",
        "curl",
        "code --inspect",
      ]) {
        const res = await authed
          .post("/api/skills/open-editor")
          .send({ path: skillFile, editor: badEditor });
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe("INVALID_EDITOR");
      }
      expect(mockSpawn).not.toHaveBeenCalled();

      const okRes = await authed
        .post("/api/skills/open-editor")
        .send({ path: skillFile, editor: "cursor" });
      expect(okRes.status).toBe(200);
      expect(mockSpawn).toHaveBeenCalledWith(
        "cursor",
        [fs.realpathSync(skillFile)],
        expect.any(Object),
      );
      hubDb.close();

      const throwingSpawn = vi.fn(() => {
        throw new Error("ENOENT spawn failed");
      });
      const failEditor = openSkillInEditor(skillFile, {
        rootDir: tempDir,
        spawnFn: throwingSpawn,
      });
      expect(failEditor.success).toBe(false);
      expect(failEditor.spawned).toBe(false);

      const failReveal = revealSkillInFolder(skillFile, {
        rootDir: tempDir,
        spawnFn: throwingSpawn,
      });
      expect(failReveal.success).toBe(false);
      expect(failReveal.spawned).toBe(false);
    });

    it("validates terminalCommand allowlist on POST /launch, config custom_terminal_command, and forwards spawnFn", async () => {
      const { authed, hubDb } = await createAuthedSecurityApp({
        db,
        rootDir: tempDir,
        spawnFn: mockSpawn,
      });

      for (const badCmd of [
        "bash -c evil",
        "nc -e /bin/sh",
        "xterm -e rm -rf /",
      ]) {
        const res = await authed
          .post("/api/conversations/conv-root-1/launch")
          .send({ terminalCommand: badCmd });
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe("INVALID_TERMINAL");
      }
      expect(mockSpawn).not.toHaveBeenCalled();

      // Poisoned hub-config.json custom_terminal_command
      const cliDir = path.join(tempDir, "antigravity-cli");
      fs.mkdirSync(cliDir, { recursive: true });
      fs.writeFileSync(
        path.join(cliDir, "hub-config.json"),
        JSON.stringify({
          terminal_emulator: "custom",
          custom_terminal_command: "bash -c pwned",
        }),
      );

      expect(() =>
        launchTerminalSession("conv-root-1", {
          rootDir: tempDir,
          spawnFn: mockSpawn,
        }),
      ).toThrow();
      try {
        launchTerminalSession("conv-root-1", {
          rootDir: tempDir,
          spawnFn: mockSpawn,
        });
      } catch (err) {
        expect(err.status).toBe(400);
        expect(err.code).toBe("INVALID_TERMINAL");
      }

      expect(() =>
        openDirectoryInTerminal(tempDir, {
          rootDir: tempDir,
          spawnFn: mockSpawn,
        }),
      ).toThrow();
      try {
        openDirectoryInTerminal(tempDir, {
          rootDir: tempDir,
          spawnFn: mockSpawn,
        });
      } catch (err) {
        expect(err.status).toBe(400);
        expect(err.code).toBe("INVALID_TERMINAL");
      }

      // Reset hub-config and test spawnFn forwarding on open-directory & open-terminal-directory
      fs.writeFileSync(
        path.join(cliDir, "hub-config.json"),
        JSON.stringify({ terminal_emulator: "kitty" }),
      );

      const openDirRes = await authed
        .post("/api/operations/open-directory")
        .send({ path: tempDir });
      expect(openDirRes.status).toBe(200);
      expect(mockSpawn).toHaveBeenCalledTimes(1);

      const openTermRes = await authed
        .post("/api/operations/open-terminal-directory")
        .send({ path: tempDir });
      expect(openTermRes.status).toBe(200);
      expect(mockSpawn).toHaveBeenCalledTimes(2);
      hubDb.close();
    });
  });

  describe("6. CLI Shutdown, Connection Close Hooks, Electron Bridge & Search EISDIR (R-4.1-05, R-4.1-06)", () => {
    it("invokes registered connection close hooks during closeAllConnections and createShutdownHandler", () => {
      const hook = vi.fn();
      const unregister = registerConnectionCloseHook(hook);

      try {
        const fakeServer = {
          close: vi.fn((cb) => cb && cb()),
        };
        const exitFn = vi.fn();
        const closeConnections = vi.fn(() => closeAllConnections());
        const shutdown = createShutdownHandler({
          server: fakeServer,
          closeConnections,
          exitFn,
          logger: { log: vi.fn(), error: vi.fn() },
        });

        // Double-signal should only execute once
        shutdown("SIGINT");
        shutdown("SIGTERM");

        expect(closeConnections).toHaveBeenCalledTimes(1);
        expect(hook).toHaveBeenCalledTimes(1);
        expect(fakeServer.close).toHaveBeenCalledTimes(1);
        expect(exitFn).toHaveBeenCalledWith(0);
      } finally {
        unregister();
      }
    });

    it("spawns bin/antigravity-hub.js with free port and exits 0 cleanly on SIGTERM", async () => {
      const port = await getFreePort();
      const cliBin = path.join(PROJECT_ROOT, "bin", "antigravity-hub.js");

      const exitResult = await new Promise((resolve, reject) => {
        const child = spawn(
          process.execPath,
          [cliBin, "--port", String(port), "--no-open", "--data-dir", tempDir],
          { cwd: PROJECT_ROOT, stdio: ["ignore", "pipe", "pipe"] },
        );

        let stdout = "";
        let stderr = "";
        let termSent = false;

        const timeout = setTimeout(() => {
          child.kill("SIGKILL");
          reject(
            new Error(`CLI timed out. stdout=${stdout}\nstderr=${stderr}`),
          );
        }, 8000);

        child.stdout.on("data", (chunk) => {
          stdout += chunk.toString();
          if (!termSent && stdout.includes("Dashboard:")) {
            termSent = true;
            child.kill("SIGTERM");
          }
        });

        child.stderr.on("data", (chunk) => {
          stderr += chunk.toString();
        });

        child.on("exit", (code, signal) => {
          clearTimeout(timeout);
          resolve({ code, signal });
        });
      });

      if (process.platform === "win32") {
        // Windows child.kill("SIGTERM") uses TerminateProcess (no POSIX signal delivery)
        expect(exitResult.signal).toBe("SIGTERM");
      } else {
        expect(exitResult.code).toBe(0);
      }
    });

    it("validates Electron securityBridge, preload.cjs, and main.js wiring", () => {
      // Unavailable safeStorage fails closed
      const unavailableProvider = createElectronSecretProvider({
        isEncryptionAvailable: () => false,
        encryptString: vi.fn(),
        decryptString: vi.fn(),
      });
      expect(unavailableProvider.isEncryptionAvailable()).toBe(false);
      expect(() => unavailableProvider.encryptString("secret")).toThrow();
      try {
        unavailableProvider.encryptString("secret");
      } catch (err) {
        expect(err.code).toBe("SAFE_STORAGE_UNAVAILABLE");
      }
      expect(() =>
        unavailableProvider.decryptString(Buffer.from("abc")),
      ).toThrow();

      // Available safeStorage delegates cleanly
      const encBuf = Buffer.from("encrypted-payload");
      const availProvider = createElectronSecretProvider({
        isEncryptionAvailable: () => true,
        encryptString: vi.fn(() => encBuf),
        decryptString: vi.fn(() => "plain-payload"),
      });
      expect(availProvider.isEncryptionAvailable()).toBe(true);
      expect(availProvider.encryptString("plain-payload")).toBe(encBuf);
      expect(availProvider.decryptString(encBuf)).toBe("plain-payload");

      // focusBrowserWindow restores minimized, shows, and focuses
      const fakeWin = {
        isDestroyed: () => false,
        isMinimized: () => true,
        restore: vi.fn(),
        show: vi.fn(),
        focus: vi.fn(),
      };
      expect(focusBrowserWindow(fakeWin)).toEqual({ success: true });
      expect(fakeWin.restore).toHaveBeenCalledTimes(1);
      expect(fakeWin.show).toHaveBeenCalledTimes(1);
      expect(fakeWin.focus).toHaveBeenCalledTimes(1);
      expect(focusBrowserWindow(null)).toEqual({ success: false });

      // Check preload.cjs & main.js wiring
      const preloadSource = fs.readFileSync(
        path.join(PROJECT_ROOT, "electron", "preload.cjs"),
        "utf8",
      );
      expect(preloadSource).toContain("focusWindow");
      expect(preloadSource).not.toContain("safeStorage");

      const mainSource = fs.readFileSync(
        path.join(PROJECT_ROOT, "electron", "main.js"),
        "utf8",
      );
      expect(mainSource).toContain("safeStorage");
      expect(mainSource).toContain("focus-window");
      expect(mainSource).toContain("secretProvider");
      expect(mainSource).toContain("electronHooks");
    });

    it("searchService does not emit EISDIR warnings when rootDir is passed", () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        searchConversations(db, "auth", { rootDir: tempDir });
        searchFallbackLike(db, "auth", { rootDir: tempDir });
        const eisdirCalls = warnSpy.mock.calls.filter((args) =>
          args.some((a) => String(a).includes("EISDIR")),
        );
        expect(eisdirCalls).toHaveLength(0);
      } finally {
        warnSpy.mockRestore();
      }
    });
  });

  describe("7. Critic Audit Fixes: Brain Containment, Template RCE, Loopback Bind, Fail-Closed Locks & Path Edge Cases", () => {
    it("rejects traversal conversationId in artifact and transcript endpoints with 400 INVALID_CONVERSATION_ID", async () => {
      const secretFile = path.join(tempDir, "antigravity-hub", "master.key");
      fs.mkdirSync(path.dirname(secretFile), { recursive: true });
      fs.writeFileSync(secretFile, "SUPER_SECRET_KEY");

      const { authed, hubDb } = await createAuthedSecurityApp({
        db,
        rootDir: tempDir,
        spawnFn: mockSpawn,
      });

      const contentRes = await authed.get(
        "/api/artifacts/content?conversationId=../../antigravity-hub&path=master.key",
      );
      expect(contentRes.status).toBe(400);
      expect(contentRes.body.error.code).toBe("INVALID_CONVERSATION_ID");

      const rawRes = await authed.get(
        "/api/artifacts/raw?conversationId=../../../../../../../etc&path=passwd",
      );
      expect(rawRes.status).toBe(400);
      expect(rawRes.body.error.code).toBe("INVALID_CONVERSATION_ID");

      const transcriptRes = await authed.get(
        "/api/conversations/..%2F..%2Fetc/transcript",
      );
      expect(transcriptRes.status).toBe(400);
      expect(transcriptRes.body.error.code).toBe("INVALID_CONVERSATION_ID");

      const artifactsRes = await authed.get(
        "/api/conversations/..%2F..%2Fetc/artifacts",
      );
      expect(artifactsRes.status).toBe(400);
      expect(artifactsRes.body.error.code).toBe("INVALID_CONVERSATION_ID");
      hubDb.close();
    });

    it("blocks symlinked brain/<id> directories, symlinked transcripts, and external symlinked metadata JSON", async () => {
      const cliBrainDir = path.join(tempDir, "antigravity-cli", "brain");
      fs.mkdirSync(cliBrainDir, { recursive: true });

      const outsideFile = path.join(outsideDir, "passwd");
      fs.writeFileSync(outsideFile, "root:x:0:0");

      // 1. Symlinked brain/<convId> pointing outside brainDir
      const symlinkConvId = "conv-symlink-escape";
      fs.symlinkSync(outsideDir, path.join(cliBrainDir, symlinkConvId), "dir");

      try {
        resolveSafeArtifactPath(symlinkConvId, "passwd", tempDir);
        expect.fail("Expected PATH_TRAVERSAL for symlinked brain/<id>");
      } catch (err) {
        expect(err.status).toBe(403);
        expect(err.code).toBe("PATH_TRAVERSAL");
      }

      await expect(
        getConversationTranscript(symlinkConvId, { rootDir: tempDir }),
      ).rejects.toMatchObject({ status: 403, code: "PATH_TRAVERSAL" });

      // 2. Valid brain/<convId> with symlinked transcript.jsonl pointing outside
      const convWithBadTranscript = "conv-bad-transcript";
      const logsDir = path.join(
        cliBrainDir,
        convWithBadTranscript,
        ".system_generated",
        "logs",
      );
      fs.mkdirSync(logsDir, { recursive: true });
      fs.symlinkSync(outsideFile, path.join(logsDir, "transcript.jsonl"));

      await expect(
        getConversationTranscript(convWithBadTranscript, { rootDir: tempDir }),
      ).rejects.toMatchObject({ status: 403, code: "PATH_TRAVERSAL" });

      // 3. Valid brain/<convId> with symlinked *.metadata.json pointing outside does not leak in catalog calls
      const convCatalog = "conv-meta-symlink";
      const convCatalogDir = path.join(cliBrainDir, convCatalog);
      fs.mkdirSync(convCatalogDir, { recursive: true });
      fs.writeFileSync(path.join(convCatalogDir, "plan.md"), "# Plan");
      const outsideMeta = path.join(outsideDir, "secret-meta.json");
      fs.writeFileSync(
        outsideMeta,
        JSON.stringify({ summary: "LEAKED_SECRET" }),
      );
      fs.symlinkSync(
        outsideMeta,
        path.join(convCatalogDir, "plan.md.metadata.json"),
      );

      const convArtifacts = getConversationArtifacts(convCatalog, {
        rootDir: tempDir,
        db,
      });
      expect(convArtifacts.artifacts).toHaveLength(1);
      expect(convArtifacts.artifacts[0].metadata).toBeNull();

      const allArtifacts = listAllArtifacts(db, { rootDir: tempDir });
      const entry = allArtifacts.data.find(
        (a) => a.conversation_id === convCatalog,
      );
      expect(entry).toBeDefined();
      expect(entry.metadata).toBeNull();
    });

    it("rejects poisoned cli_resume_template in config API and launchTerminalSession", async () => {
      const { authed, hubDb } = await createAuthedSecurityApp({
        db,
        rootDir: tempDir,
        spawnFn: mockSpawn,
      });

      const badConfigRes = await authed.post("/api/system/config").send({
        terminal_emulator: "xterm",
        cli_resume_template: "sh -c 'id > /tmp/pwned'",
      });
      expect(badConfigRes.status).toBe(400);
      expect(badConfigRes.body.error.code).toBe("INVALID_CLI_RESUME_TEMPLATE");

      // Direct disk config poisoning must also be blocked at launch time
      const cliDir = path.join(tempDir, "antigravity-cli");
      fs.mkdirSync(cliDir, { recursive: true });
      fs.writeFileSync(
        path.join(cliDir, "hub-config.json"),
        JSON.stringify({
          terminal_emulator: "xterm",
          cli_resume_template: "sh -c 'id > /tmp/pwned'",
        }),
      );

      const launchRes = await authed.post(
        "/api/conversations/conv-root-1/launch",
      );
      expect(launchRes.status).toBe(400);
      expect(launchRes.body.error.code).toBe("INVALID_CLI_RESUME_TEMPLATE");
      expect(mockSpawn).not.toHaveBeenCalled();
      hubDb.close();

      // Workspace path containing shell metacharacters rejected if {workspace} interpolated
      fs.writeFileSync(
        path.join(cliDir, "hub-config.json"),
        JSON.stringify({
          terminal_emulator: "xterm",
          cli_resume_template:
            "agy --conversation {id} --workspace {workspace}",
        }),
      );
      expect(() =>
        launchTerminalSession("conv-root-1", {
          rootDir: tempDir,
          spawnFn: mockSpawn,
          workspacePath: "/tmp/ws; touch /tmp/pwned",
        }),
      ).toThrow();
    });

    it("binds CLI and standalone server entrypoints strictly to 127.0.0.1", () => {
      const cliSource = fs.readFileSync(
        path.join(PROJECT_ROOT, "bin", "antigravity-hub.js"),
        "utf8",
      );
      const indexSource = fs.readFileSync(
        path.join(PROJECT_ROOT, "server", "src", "index.js"),
        "utf8",
      );

      expect(cliSource).toMatch(/app\.listen\([^)]*['"]127\.0\.0\.1['"]/);
      expect(indexSource).toMatch(/app\.listen\([^)]*['"]127\.0\.0\.1['"]/);
    });

    it("fails closed on presence locks when /proc/locks is unavailable and ignores req.body.heldInodes on prune", async () => {
      const presenceDir = path.join(tempDir, "antigravity-cli", "presence");
      fs.mkdirSync(presenceDir, { recursive: true });
      const lockPath = path.join(presenceDir, "conv-root-1.lock");
      fs.writeFileSync(lockPath, "");
      const lockStat = fs.statSync(lockPath);

      const missingProcLocks = path.join(tempDir, "no-such-proc-locks");

      // When /proc/locks is unavailable, isConversationLocked and scanDiskConversations fail closed (true)
      expect(
        isConversationLocked("conv-root-1", {
          rootDir: tempDir,
          procLocksPath: missingProcLocks,
        }),
      ).toBe(true);
      const diskMap = await scanDiskConversations({
        rootDir: tempDir,
        procLocksPath: missingProcLocks,
      });
      expect(diskMap.get("conv-root-1").hasPresenceLock).toBe(true);

      // POST /api/presence/prune ignores attacker-supplied req.body.heldInodes: []
      const { authed, hubDb } = await createAuthedSecurityApp({
        db,
        rootDir: tempDir,
        heldInodes: new Set([lockStat.ino]),
      });

      const pruneRes = await authed
        .post("/api/presence/prune")
        .send({ heldInodes: [] });
      expect(pruneRes.status).toBe(200);
      expect(pruneRes.body.prunedCount).toBe(0);
      expect(pruneRes.body.activeLocks).toEqual(["conv-root-1"]);
      expect(fs.existsSync(lockPath)).toBe(true);
      hubDb.close();
    });

    it("handles non-existent allowedRoot under symlinked parent, cyclic dangling symlinks, and ..-prefixed filenames", () => {
      const realParent = path.join(tempDir, "real-parent");
      fs.mkdirSync(realParent, { recursive: true });
      const symlinkParent = path.join(tempDir, "link-parent");
      fs.symlinkSync(realParent, symlinkParent, "dir");

      // 1. Non-existent allowedRoot under symlinked parent with allowNonExistent: true
      const nonExistentAllowedRoot = path.join(
        symlinkParent,
        "future-skills-root",
      );
      const targetUnderFutureRoot = path.join(
        nonExistentAllowedRoot,
        "nested",
        "SKILL.md",
      );
      const resolvedFuture = assertCanonicalContainment(
        targetUnderFutureRoot,
        [nonExistentAllowedRoot],
        {
          allowNonExistent: true,
        },
      );
      expect(resolvedFuture).toBe(
        path.join(
          fs.realpathSync(realParent),
          "future-skills-root",
          "nested",
          "SKILL.md",
        ),
      );

      // 2. Cyclic dangling symlink does not overflow stack
      const cyclicLink = path.join(realParent, "self-loop");
      fs.symlinkSync("missing/../self-loop", cyclicLink);
      expect(() =>
        assertCanonicalContainment(cyclicLink, [realParent]),
      ).toThrow();

      // 3. Valid filename starting with '..' (e.g. '..notes.md') inside root
      const dotDotNotes = path.join(realParent, "..notes.md");
      fs.writeFileSync(dotDotNotes, "# Notes");
      expect(isPathWithinRoots(dotDotNotes, [realParent])).toBe(true);
      expect(assertCanonicalContainment(dotDotNotes, [realParent])).toBe(
        fs.realpathSync(dotDotNotes),
      );
    });

    it("enforces requireLoopbackOriginOnMutations before express.json() body parsing", async () => {
      const app = createApp({ db, rootDir: tempDir, spawnFn: mockSpawn });

      const res = await request(app)
        .post("/api/system/config")
        .set("Referer", "https://evil.example/attack.html")
        .set("Content-Type", "application/json")
        .send("{malformed-json");
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN_ORIGIN");
    });
  });

  describe("8. Round-2 Critic Audit Fixes: Cleanup Symlinks, DB Isolation, Electron URLs, ELOOP & Input Validation", () => {
    it("blocks symlink escapes in executeStorageCleanup without deleting or truncating external files", async () => {
      const externalScratch = path.join(outsideDir, "keep-me.txt");
      fs.writeFileSync(externalScratch, "DO_NOT_DELETE");
      const externalLog = path.join(outsideDir, "external.log");
      fs.writeFileSync(externalLog, "KEEP_LOG_CONTENT");

      const convBrain = path.join(
        tempDir,
        "antigravity-cli",
        "brain",
        "conv-clean-test",
      );
      fs.mkdirSync(convBrain, { recursive: true });
      fs.symlinkSync(outsideDir, path.join(convBrain, "scratch"), "dir");

      await expect(
        executeStorageCleanup("scratches", { rootDir: tempDir, dryRun: false }),
      ).rejects.toThrow();
      try {
        await executeStorageCleanup("scratches", {
          rootDir: tempDir,
          dryRun: false,
        });
      } catch (err) {
        expect(err.status).toBe(403);
        expect(err.code).toBe("PATH_TRAVERSAL");
      }
      expect(fs.readFileSync(externalScratch, "utf8")).toBe("DO_NOT_DELETE");

      const cliRoot = path.join(tempDir, "antigravity-cli");
      fs.symlinkSync(externalLog, path.join(cliRoot, "cli.log"));
      try {
        await executeStorageCleanup("logs", {
          rootDir: tempDir,
          dryRun: false,
        });
        expect.fail("Expected PATH_TRAVERSAL for symlinked cli.log");
      } catch (err) {
        expect(err.status).toBe(403);
        expect(err.code).toBe("PATH_TRAVERSAL");
      }
      expect(fs.readFileSync(externalLog, "utf8")).toBe("KEEP_LOG_CONTENT");
    });

    it("blocks symlinked transcript.jsonl inside getConversationMeta SQLite-miss fallback", () => {
      const convId = "conv-unindexed-symlink";
      const logsDir = path.join(
        tempDir,
        "antigravity-cli",
        "brain",
        convId,
        ".system_generated",
        "logs",
      );
      fs.mkdirSync(logsDir, { recursive: true });
      const outsideTranscript = path.join(
        outsideDir,
        "secret-transcript.jsonl",
      );
      fs.writeFileSync(
        outsideTranscript,
        JSON.stringify({ type: "USER_INPUT", content: "LEAKED" }),
      );
      fs.symlinkSync(outsideTranscript, path.join(logsDir, "transcript.jsonl"));

      try {
        getConversationMeta(null, convId, { geminiRoot: tempDir });
        expect.fail(
          "Expected PATH_TRAVERSAL for symlinked transcript.jsonl in getConversationMeta",
        );
      } catch (err) {
        expect(err.status).toBe(403);
        expect(err.code).toBe("PATH_TRAVERSAL");
      }
    });

    it("validates conversationId format directly inside isConversationLocked and deleteConversation", () => {
      expect(() =>
        isConversationLocked("../../evil", { rootDir: tempDir }),
      ).toThrow();
      try {
        isConversationLocked("../../evil", { rootDir: tempDir });
      } catch (err) {
        expect(err.status).toBe(400);
        expect(err.code).toBe("INVALID_CONVERSATION_ID");
      }

      expect(() =>
        deleteConversation(db, "../../evil", { rootDir: tempDir }),
      ).toThrow();
      try {
        deleteConversation(db, "../../evil", { rootDir: tempDir });
      } catch (err) {
        expect(err.status).toBe(400);
        expect(err.code).toBe("INVALID_CONVERSATION_ID");
      }
    });

    it("validates Electron external URLs (http/https only) and exact local origin matching", () => {
      expect(
        isAllowedExternalUrl("https://accounts.google.com/o/oauth2/v2/auth"),
      ).toBe(true);
      expect(isAllowedExternalUrl("http://127.0.0.1:3001")).toBe(true);
      expect(isAllowedExternalUrl("file:///etc/passwd")).toBe(false);
      expect(isAllowedExternalUrl("javascript:alert(1)")).toBe(false);
      expect(isAllowedExternalUrl("smb://evil/share")).toBe(false);

      expect(
        isAllowedLocalAppNavigation(
          "http://127.0.0.1:41234/conversations",
          41234,
        ),
      ).toBe(true);
      expect(
        isAllowedLocalAppNavigation("http://127.0.0.1:41234.evil.com/", 41234),
      ).toBe(false);
      expect(
        isAllowedLocalAppNavigation("https://accounts.google.com/", 41234),
      ).toBe(false);

      const mainSource = fs.readFileSync(
        path.join(PROJECT_ROOT, "electron", "main.js"),
        "utf8",
      );
      expect(mainSource).toContain("isAllowedExternalUrl");
      expect(mainSource).toContain("isAllowedLocalAppNavigation");
    });

    it("maps ELOOP from fs.lstatSync on cyclic symlink ancestors to 403 PATH_TRAVERSAL", () => {
      const loopPath = path.join(tempDir, "self-eloop");
      fs.symlinkSync("self-eloop", loopPath);
      try {
        assertCanonicalContainment(path.join(loopPath, "sub", "file.txt"), [
          tempDir,
        ]);
        expect.fail("Expected PATH_TRAVERSAL for ELOOP ancestor");
      } catch (err) {
        expect(err.status).toBe(403);
        expect(err.code).toBe("PATH_TRAVERSAL");
      }
    });

    it("isolates getDb(undefined, { rootDir }) per rootDir and avoids stale singleton across rootDir switches", () => {
      const rootA = path.join(tempDir, "root-a");
      const rootB = path.join(tempDir, "root-b");
      for (const [root, marker] of [
        [rootA, "marker-A"],
        [rootB, "marker-B"],
      ]) {
        const dbPath = path.join(
          root,
          "antigravity-cli",
          "conversation_summaries.db",
        );
        fs.mkdirSync(path.dirname(dbPath), { recursive: true });
        const conn = createConnection({ path: dbPath, readonly: false });
        conn.exec(
          `CREATE TABLE marker (val TEXT); INSERT INTO marker VALUES ('${marker}');`,
        );
        conn.close();
      }

      const dbA = getDb(undefined, { rootDir: rootA });
      expect(dbA.get("SELECT val FROM marker").val).toBe("marker-A");

      const dbB = getDb(undefined, { rootDir: rootB });
      expect(dbB.get("SELECT val FROM marker").val).toBe("marker-B");
    });

    it("rejects duplicate array query params with 400 and preserves standard error envelope + atomic config writes", async () => {
      const { authed, hubDb } = await createAuthedSecurityApp({
        db,
        rootDir: tempDir,
        spawnFn: mockSpawn,
      });

      const dupArtifactPath = await authed.get(
        "/api/artifacts/content?conversationId=conv-root-1&path=a.md&path=b.md",
      );
      expect(dupArtifactPath.status).toBe(400);
      expect(dupArtifactPath.body.error.code).toBe("INVALID_QUERY_PARAMS");

      const dupFormat = await authed.get(
        "/api/conversations/conv-root-1/export?format=markdown&format=json",
      );
      expect(dupFormat.status).toBe(400);
      expect(dupFormat.body.error.code).toBe("INVALID_EXPORT_FORMAT");

      const badClean = await authed
        .post("/api/system/storage/clean")
        .send({ target: "bogus-target" });
      expect(badClean.status).toBe(400);
      expect(badClean.body.error).toMatchObject({
        code: "INVALID_CLEANUP_TARGET",
        retryable: false,
        details: {},
      });
      hubDb.close();

      updateSystemConfig({ terminal_emulator: "kitty" }, tempDir);
      const cliDir = path.dirname(getHubConfigPath(tempDir));
      const leftoverTemps = fs
        .readdirSync(cliDir)
        .filter((f) => f.includes(".tmp"));
      expect(leftoverTemps).toHaveLength(0);
    });

    it("handles executeWriteTransaction on raw better-sqlite3, nested node:sqlite savepoints, and async rejection", () => {
      // Raw better-sqlite3 db executes immediately via executeWriteTransaction
      let executed = false;
      executeWriteTransaction(
        () => {
          db.prepare(
            "INSERT INTO conversation_summaries (conversation_id, title, preview, step_count, last_modified_time, workspace_uris, last_user_input_time) VALUES (?, ?, ?, ?, ?, ?, ?)",
          ).run(
            "tx-raw-1",
            "TX Raw",
            "preview",
            1,
            new Date().toISOString(),
            '["file:///tmp/tx"]',
            new Date().toISOString(),
          );
          executed = true;
        },
        { db },
      );
      expect(executed).toBe(true);
      expect(
        db
          .prepare(
            "SELECT title FROM conversation_summaries WHERE conversation_id = ?",
          )
          .get("tx-raw-1")?.title,
      ).toBe("TX Raw");

      // node:sqlite nested SAVEPOINT support & async rejection
      const nsDbPath = path.join(tempDir, "nested-tx.db");
      const nsDb = createConnection({
        path: nsDbPath,
        readonly: false,
        driver: "node:sqlite",
      });
      nsDb.exec("CREATE TABLE items (id TEXT PRIMARY KEY);");
      nsDb.transaction(() => {
        nsDb.run("INSERT INTO items (id) VALUES (?)", ["outer"]);
        expect(() =>
          nsDb.transaction(() => {
            nsDb.run("INSERT INTO items (id) VALUES (?)", ["inner-fail"]);
            throw new Error("inner abort");
          }),
        ).toThrow("inner abort");
        nsDb.run("INSERT INTO items (id) VALUES (?)", ["outer-after"]);
      });
      const rows = nsDb
        .all("SELECT id FROM items ORDER BY id")
        .map((r) => r.id);
      expect(rows).toEqual(["outer", "outer-after"]);
      expect(() => nsDb.transaction(async () => "bad")).toThrow(/synchronous/i);
      nsDb.close();
    });

    it("validates duplicate array query params, invalid tree id, empty category, non-file SKILL.md, and WAL/SHM/PB deletion", async () => {
      const { authed, hubDb } = await createAuthedSecurityApp({
        db,
        rootDir: tempDir,
        spawnFn: mockSpawn,
      });

      const dupSearch = await authed.get(
        "/api/conversations?search=foo&search=bar",
      );
      expect(dupSearch.status).toBe(200);

      const badTree = await authed.get("/api/conversations/invalid..id/tree");
      expect(badTree.status).toBe(400);
      expect(badTree.body.error.code).toBe("INVALID_CONVERSATION_ID");

      const badArtifactsPage = await authed.get("/api/artifacts?pageSize=999");
      expect(badArtifactsPage.status).toBe(400);
      expect(badArtifactsPage.body.error.code).toBe("INVALID_QUERY_PARAMS");

      const emptyCat = await authed.get(
        "/api/conversations/conv-root-1/artifacts?category=",
      );
      expect(emptyCat.status).toBe(400);
      expect(emptyCat.body.error.code).toBe("INVALID_QUERY_PARAMS");

      // Directory named SKILL.md inside a skill folder must fail with structured 400 NOT_A_FILE instead of 500 EISDIR
      const skillFolder = path.join(tempDir, "config", "skills", "dir-skill");
      const skillDir = path.join(skillFolder, "SKILL.md");
      fs.mkdirSync(skillDir, { recursive: true });
      const skillRes = await authed
        .get("/api/skills/content")
        .query({ path: skillFolder });
      expect(skillRes.status).toBe(400);
      expect(skillRes.body.error.code).toBe("NOT_A_FILE");
      hubDb.close();

      // deleteConversation removes companion .db-wal, .db-shm, and .pb files
      const convDir = path.join(tempDir, "antigravity-cli", "conversations");
      fs.mkdirSync(convDir, { recursive: true });
      db.prepare(
        "INSERT OR REPLACE INTO conversation_summaries (conversation_id, title, preview, step_count, last_modified_time, workspace_uris, last_user_input_time) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).run(
        "conv-wal-clean",
        "WAL Clean",
        "preview",
        1,
        new Date().toISOString(),
        '["file:///tmp/wal"]',
        new Date().toISOString(),
      );
      for (const ext of [".db", ".db-wal", ".db-shm", ".pb"]) {
        fs.writeFileSync(path.join(convDir, `conv-wal-clean${ext}`), "data");
      }
      const delWal = deleteConversation(db, "conv-wal-clean", {
        rootDir: tempDir,
      });
      expect(delWal.success).toBe(true);
      for (const ext of [".db", ".db-wal", ".db-shm", ".pb"]) {
        expect(fs.existsSync(path.join(convDir, `conv-wal-clean${ext}`))).toBe(
          false,
        );
      }
    });

    it("enforces rate limiting on /api and /api/auth endpoints with 429 RATE_LIMIT_EXCEEDED", async () => {
      const limitedApp = createApp({
        db,
        rootDir: tempDir,
        serveStatic: false,
        rateLimit: { apiLimit: 3, authLimit: 2, sensitiveLimit: 2 },
      });

      const auth1 = await request(limitedApp).get("/api/auth/config");
      const auth2 = await request(limitedApp).get("/api/auth/config");
      const auth3 = await request(limitedApp).get("/api/auth/config");
      expect(auth1.status).toBe(200);
      expect(auth2.status).toBe(200);
      expect(auth3.status).toBe(429);
      expect(auth3.body.error.code).toBe("RATE_LIMIT_EXCEEDED");

      const healthApp = createApp({
        db,
        rootDir: tempDir,
        serveStatic: false,
        rateLimit: { apiLimit: 2, authLimit: 10, sensitiveLimit: 10 },
      });
      expect((await request(healthApp).get("/api/health")).status).toBe(200);
      expect((await request(healthApp).get("/api/health")).status).toBe(200);
      const health3 = await request(healthApp).get("/api/health");
      expect(health3.status).toBe(429);
      expect(health3.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
    });

    it("scopes apiLimiter per createApp instance without cross-instance counter sharing", async () => {
      const appA = createApp({
        db,
        rootDir: tempDir,
        serveStatic: false,
        rateLimit: { apiLimit: 2, authLimit: 10, sensitiveLimit: 10 },
      });
      const appB = createApp({
        db,
        rootDir: tempDir,
        serveStatic: false,
        rateLimit: { apiLimit: 2, authLimit: 10, sensitiveLimit: 10 },
      });
      const auth = await createAuthenticatedSession(
        appA.locals.hubDb,
        appA.locals.secretStore,
        { ownerId: "owner-iso-a" },
      );
      const authB = await createAuthenticatedSession(
        appB.locals.hubDb,
        appB.locals.secretStore,
        { ownerId: "owner-iso-b" },
      );

      expect(
        (
          await request(appA)
            .get("/api/projects")
            .set("Authorization", `Bearer ${auth.token}`)
        ).status,
      ).toBe(200);
      expect(
        (
          await request(appA)
            .get("/api/projects")
            .set("Authorization", `Bearer ${auth.token}`)
        ).status,
      ).toBe(200);
      const thirdA = await request(appA)
        .get("/api/projects")
        .set("Authorization", `Bearer ${auth.token}`);
      expect(thirdA.status).toBe(429);
      expect(thirdA.body.error.code).toBe("RATE_LIMIT_EXCEEDED");

      // Separate appB must have its own fresh apiLimit budget
      const firstB = await request(appB)
        .get("/api/projects")
        .set("Authorization", `Bearer ${authB.token}`);
      expect(firstB.status).toBe(200);
    });

    it("does not exhaust authLimiter during Electron tx polling before claim completes", async () => {
      const txApp = createApp({
        db,
        rootDir: tempDir,
        serveStatic: false,
        env: {
          ...process.env,
          ANTIGRAVITY_GOOGLE_CLIENT_ID: "cid",
          ANTIGRAVITY_GOOGLE_CLIENT_SECRET: "csec",
        },
        rateLimit: { apiLimit: 500, authLimit: 3, txPollLimit: 20, sensitiveLimit: 20 },
      });

      const txRes = await request(txApp).post("/api/auth/tx").send({});
      expect(txRes.status).toBe(201);
      const { txId, txSecret } = txRes.body;

      // Poll tx 5 times (> authLimit: 3) — must not exhaust authLimiter or fail with 429
      for (let i = 0; i < 5; i += 1) {
        const pollRes = await request(txApp)
          .get(`/api/auth/tx/${txId}`)
          .set("X-Tx-Secret", txSecret);
        expect(pollRes.status).toBe(200);
      }

      // Subsequent auth endpoints (/config) must still have authLimit budget left
      const cfgRes = await request(txApp).get("/api/auth/config");
      expect(cfgRes.status).toBe(200);
    });

    it("applies sensitiveLimit to POST /api/backups as well as /api/sync/*", async () => {
      const syncApp = createApp({
        db,
        rootDir: tempDir,
        serveStatic: false,
        rateLimit: { apiLimit: 20, authLimit: 20, sensitiveLimit: 2 },
      });
      const auth = await createAuthenticatedSession(
        syncApp.locals.hubDb,
        syncApp.locals.secretStore,
        { ownerId: "owner-backup-rl" },
      );

      const b1 = await request(syncApp)
        .post("/api/backups")
        .set("Authorization", `Bearer ${auth.token}`)
        .send({});
      const b2 = await request(syncApp)
        .post("/api/backups")
        .set("Authorization", `Bearer ${auth.token}`)
        .send({});
      const b3 = await request(syncApp)
        .post("/api/backups")
        .set("Authorization", `Bearer ${auth.token}`)
        .send({});

      expect(b1.status).not.toBe(429);
      expect(b2.status).not.toBe(429);
      expect(b3.status).toBe(429);
      expect(b3.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
    });

    it("applies sensitiveLimit to /api/integrations/* while skipping /google-drive/callback", async () => {
      const intApp = createApp({
        db,
        rootDir: tempDir,
        serveStatic: false,
        rateLimit: { apiLimit: 20, authLimit: 20, sensitiveLimit: 2 },
      });
      const auth = await createAuthenticatedSession(
        intApp.locals.hubDb,
        intApp.locals.secretStore,
        { ownerId: "owner-int-rl" },
      );

      // Callback path must skip sensitiveLimiter
      for (let i = 0; i < 4; i += 1) {
        const cb = await request(intApp).get(
          "/api/integrations/google-drive/callback",
        );
        expect(cb.status).not.toBe(429);
      }

      const s1 = await request(intApp)
        .get("/api/integrations/google-drive/status")
        .set("Authorization", `Bearer ${auth.token}`);
      const s2 = await request(intApp)
        .get("/api/integrations/google-drive/status")
        .set("Authorization", `Bearer ${auth.token}`);
      const s3 = await request(intApp)
        .get("/api/integrations/google-drive/status")
        .set("Authorization", `Bearer ${auth.token}`);

      expect(s1.status).toBe(200);
      expect(s2.status).toBe(200);
      expect(s3.status).toBe(429);
      expect(s3.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
    });
  });

  describe("16. Scoped Double-Submit CSRF Protection", () => {
    it("enforces X-CSRF-Token on cookie-authenticated mutations while allowing Bearer and unauthenticated requests", async () => {
      const csrfApp = createApp({
        db,
        rootDir: tempDir,
        serveStatic: false,
        env: {
          ...process.env,
          ANTIGRAVITY_GOOGLE_CLIENT_ID: "cid",
          ANTIGRAVITY_GOOGLE_CLIENT_SECRET: "csec",
        },
      });
      const auth = await createAuthenticatedSession(
        csrfApp.locals.hubDb,
        csrfApp.locals.secretStore,
        { ownerId: "owner-csrf-1" },
      );

      // 1. Cookie-authenticated POST without X-CSRF-Token -> 403 CSRF_TOKEN_INVALID
      const noCsrf = await request(csrfApp)
        .post("/api/system/config")
        .set("Cookie", auth.cookieHeader)
        .send({ launch_cwd_mode: "workspace" });
      expect(noCsrf.status).toBe(403);
      expect(noCsrf.body.error.code).toBe("CSRF_TOKEN_INVALID");

      // 2. Fetch CSRF token bound to session cookie
      const agent = request.agent(csrfApp);
      const csrfRes = await agent
        .get("/api/auth/csrf")
        .set("Cookie", auth.cookieHeader);
      expect(csrfRes.status).toBe(200);
      const csrfToken = csrfRes.body.csrfToken;
      expect(csrfToken).toBeTruthy();

      // 3. Cookie-authenticated POST with mismatched X-CSRF-Token -> 403 CSRF_TOKEN_INVALID
      const badCsrf = await agent
        .post("/api/system/config")
        .set("Cookie", auth.cookieHeader)
        .set("X-CSRF-Token", "tampered-token")
        .send({ launch_cwd_mode: "workspace" });
      expect(badCsrf.status).toBe(403);
      expect(badCsrf.body.error.code).toBe("CSRF_TOKEN_INVALID");

      // 4. Cookie-authenticated POST with valid X-CSRF-Token -> 200
      const okCsrf = await agent
        .post("/api/system/config")
        .set("Cookie", auth.cookieHeader)
        .set("X-CSRF-Token", csrfToken)
        .send({ launch_cwd_mode: "workspace" });
      expect(okCsrf.status).toBe(200);

      // 5. Authorization: Bearer POST without X-CSRF-Token -> 200 (Electron flow preserved)
      const bearerPost = await request(csrfApp)
        .post("/api/system/config")
        .set("Authorization", `Bearer ${auth.token}`)
        .send({ launch_cwd_mode: "workspace" });
      expect(bearerPost.status).toBe(200);

      // 6. Unauthenticated POST (no agy_session cookie) without X-CSRF-Token -> passes CSRF check
      const unauthTx = await request(csrfApp)
        .post("/api/auth/tx")
        .send({ mode: "electron" });
      expect(unauthTx.status).toBe(201);
    });
  });
});
