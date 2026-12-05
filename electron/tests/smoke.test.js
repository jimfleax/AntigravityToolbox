import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import {
  createElectronSecretProvider,
  isAllowedExternalUrl,
  isAllowedLocalAppNavigation,
} from "../securityBridge.js";

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "../..");

test("securityBridge: createElectronSecretProvider fails closed when safeStorage is unavailable", () => {
  const unavailable = createElectronSecretProvider({
    isEncryptionAvailable: () => false,
  });
  assert.equal(unavailable.isEncryptionAvailable(), false);
  assert.throws(
    () => unavailable.encryptString("secret"),
    (err) => err.code === "SAFE_STORAGE_UNAVAILABLE" && err.status === 503,
  );
  assert.throws(
    () => unavailable.decryptString(Buffer.from("abc")),
    (err) => err.code === "SAFE_STORAGE_UNAVAILABLE" && err.status === 503,
  );

  const available = createElectronSecretProvider({
    isEncryptionAvailable: () => true,
    encryptString: (s) => Buffer.from(`enc:${s}`),
    decryptString: (b) => b.toString("utf8").replace(/^enc:/, ""),
  });
  const enc = available.encryptString("hello");
  assert.equal(available.decryptString(enc), "hello");
});

test("securityBridge: URL and navigation allowlists block non-http(s) and external origins", () => {
  assert.equal(
    isAllowedExternalUrl("https://accounts.google.com/o/oauth2/v2/auth"),
    true,
  );
  assert.equal(isAllowedExternalUrl("http://127.0.0.1:3001/callback"), true);
  assert.equal(isAllowedExternalUrl("file:///etc/passwd"), false);
  assert.equal(isAllowedExternalUrl("javascript:alert(1)"), false);

  assert.equal(
    isAllowedLocalAppNavigation("http://127.0.0.1:45678/sync", 45678),
    true,
  );
  assert.equal(
    isAllowedLocalAppNavigation("http://localhost:3000/signin", 45678),
    true,
  );
  assert.equal(
    isAllowedLocalAppNavigation(
      "https://accounts.google.com/o/oauth2/v2/auth",
      45678,
    ),
    false,
  );
});

test("electron --smoke-test boots embedded server, creates hub.db, and exits cleanly with no WAL/SHM locks", () => {
  const electronBin = require("electron");
  assert.equal(
    fs.existsSync(electronBin),
    true,
    "Electron binary must exist in node_modules/electron",
  );

  const tmpAgyDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "agy-electron-smoke-data-"),
  );
  const tmpUserData = fs.mkdtempSync(
    path.join(os.tmpdir(), "agy-electron-smoke-ud-"),
  );

  try {
    const args = [
      ".",
      "--smoke-test",
      "--no-sandbox",
      `--user-data-dir=${tmpUserData}`,
    ];
    const hasDisplay = Boolean(
      process.env.DISPLAY || process.env.WAYLAND_DISPLAY,
    );
    if (!hasDisplay) {
      args.push("--headless");
    }

    const res = spawnSync(electronBin, args, {
      cwd: projectRoot,
      env: {
        ...process.env,
        ELECTRON_SMOKE_TEST: "1",
        ANTIGRAVITY_DATA_DIR: tmpAgyDir,
      },
      encoding: "utf8",
      timeout: 20000,
    });

    assert.equal(
      res.status,
      0,
      `Electron smoke test exited with ${res.status}.\nSTDOUT:\n${res.stdout}\nSTDERR:\n${res.stderr}`,
    );
    assert.match(
      res.stdout,
      /\[Electron Main\] Embedded Express server running on http:\/\/127\.0\.0\.1:\d+/,
    );
    assert.match(
      res.stdout,
      /\[Electron Smoke Test\] IPC handlers registered\. Exiting cleanly\./,
    );

    const hubDir = path.join(tmpAgyDir, "antigravity-hub");
    const hubDbPath = path.join(hubDir, "hub.db");
    assert.equal(
      fs.existsSync(hubDbPath),
      true,
      "hub.db should be created in isolated ANTIGRAVITY_DATA_DIR",
    );
    assert.equal(
      fs.existsSync(`${hubDbPath}-wal`),
      false,
      "hub.db-wal should not remain after clean shutdown",
    );
    assert.equal(
      fs.existsSync(`${hubDbPath}-shm`),
      false,
      "hub.db-shm should not remain after clean shutdown",
    );
  } finally {
    fs.rmSync(tmpAgyDir, { recursive: true, force: true });
    fs.rmSync(tmpUserData, { recursive: true, force: true });
  }
});
