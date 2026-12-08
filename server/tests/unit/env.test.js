import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadProjectEnv } from "../../src/config/env.js";

const ENV_KEYS = [
  "ANTIGRAVITY_TEST_PRIMARY",
  "ANTIGRAVITY_TEST_FALLBACK",
  "ANTIGRAVITY_TEST_OVERRIDE",
  "ANTIGRAVITY_DATA_DIR",
];

describe("loadProjectEnv", () => {
  let tmpDir;
  let savedEnv;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-env-test-"));
    savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
    for (const key of ENV_KEYS) {
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("skips loading inside Vitest/test unless force is true", () => {
    const envPath = path.join(tmpDir, ".env");
    fs.writeFileSync(envPath, "ANTIGRAVITY_TEST_PRIMARY=should-not-load\n");

    expect(loadProjectEnv({ envPath })).toBe(false);
    expect(process.env.ANTIGRAVITY_TEST_PRIMARY).toBeUndefined();
  });

  it("loads repo .env and falls back to user hub .env without overwriting existing env or repo .env", () => {
    const repoEnvPath = path.join(tmpDir, "repo.env");
    const hubDir = path.join(tmpDir, "gemini-root", "antigravity-hub");
    fs.mkdirSync(hubDir, { recursive: true });
    const userEnvPath = path.join(hubDir, ".env");

    fs.writeFileSync(
      repoEnvPath,
      [
        "ANTIGRAVITY_TEST_PRIMARY=from-repo",
        "ANTIGRAVITY_TEST_OVERRIDE=from-repo",
      ].join("\n") + "\n",
    );
    fs.writeFileSync(
      userEnvPath,
      [
        "ANTIGRAVITY_TEST_PRIMARY=from-user",
        "ANTIGRAVITY_TEST_FALLBACK=from-user",
        "ANTIGRAVITY_TEST_OVERRIDE=from-user",
      ].join("\n") + "\n",
    );

    process.env.ANTIGRAVITY_TEST_OVERRIDE = "from-process";

    const loaded = loadProjectEnv({
      envPath: repoEnvPath,
      userEnvPath,
      force: true,
    });
    expect(loaded).toBe(true);
    expect(process.env.ANTIGRAVITY_TEST_OVERRIDE).toBe("from-process");
    expect(process.env.ANTIGRAVITY_TEST_PRIMARY).toBe("from-repo");
    expect(process.env.ANTIGRAVITY_TEST_FALLBACK).toBe("from-user");
  });

  it("resolves ~/.gemini/antigravity-hub/.env via ANTIGRAVITY_DATA_DIR when packaged repo .env is missing", () => {
    const missingRepoEnv = path.join(tmpDir, "missing-asar.env");
    const dataDir = path.join(tmpDir, "custom-gemini");
    const hubDir = path.join(dataDir, "antigravity-hub");
    fs.mkdirSync(hubDir, { recursive: true });
    fs.writeFileSync(
      path.join(hubDir, ".env"),
      "ANTIGRAVITY_TEST_FALLBACK=from-packaged-user-env\n",
    );

    process.env.ANTIGRAVITY_DATA_DIR = dataDir;
    const loaded = loadProjectEnv({
      envPath: missingRepoEnv,
      userEnvPath: path.join(hubDir, ".env"),
      force: true,
    });

    expect(loaded).toBe(true);
    expect(process.env.ANTIGRAVITY_TEST_FALLBACK).toBe(
      "from-packaged-user-env",
    );
  });

  it("ignores symlinked env files safely", () => {
    const realTarget = path.join(tmpDir, "secret.env");
    const symlinkEnv = path.join(tmpDir, "symlink.env");
    fs.writeFileSync(realTarget, "ANTIGRAVITY_TEST_PRIMARY=from-symlink\n");
    fs.symlinkSync(realTarget, symlinkEnv);

    const loaded = loadProjectEnv({
      envPath: symlinkEnv,
      userEnvPath: path.join(tmpDir, "nonexistent.env"),
      force: true,
    });
    expect(loaded).toBe(true);
    expect(process.env.ANTIGRAVITY_TEST_PRIMARY).toBeUndefined();
  });
});
