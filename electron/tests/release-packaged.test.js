import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "../..");

const PACKAGED_ASAR_CANDIDATES = [
  "dist-electron/linux-unpacked/resources/app.asar",
  "dist-electron/win-unpacked/resources/app.asar",
  "dist-electron/mac/Antigravity Toolbox.app/Contents/Resources/app.asar",
  "dist-electron/mac-arm64/Antigravity Toolbox.app/Contents/Resources/app.asar",
];

test("packaged release artifacts embed builtinOAuth.generated.json and boot cleanly", () => {
  const asar = require("@electron/asar");
  const foundAsars = PACKAGED_ASAR_CANDIDATES.map((rel) =>
    path.join(projectRoot, rel),
  ).filter((p) => fs.existsSync(p));

  assert.ok(
    foundAsars.length > 0,
    `Expected packaged app.asar in dist-electron/, checked: ${PACKAGED_ASAR_CANDIDATES.join(", ")}`,
  );

  for (const asarPath of foundAsars) {
    const raw = asar
      .extractFile(asarPath, "server/src/config/builtinOAuth.generated.json")
      .toString("utf8");
    const parsed = JSON.parse(raw);
    assert.equal(
      typeof parsed.clientId === "string" && parsed.clientId.trim().length > 0,
      true,
      `${asarPath} must contain a non-empty builtinOAuth clientId`,
    );
    assert.equal(
      typeof parsed.clientSecret === "string" &&
        parsed.clientSecret.trim().length > 0,
      true,
      `${asarPath} must contain a non-empty builtinOAuth clientSecret`,
    );
  }

  const linuxBin = path.join(
    projectRoot,
    "dist-electron/linux-unpacked/antigravity-toolbox",
  );
  if (process.platform === "linux" && fs.existsSync(linuxBin)) {
    const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), "agy-rel-data-"));
    const tmpUd = fs.mkdtempSync(path.join(os.tmpdir(), "agy-rel-ud-"));
    try {
      const args = [
        "--smoke-test",
        "--no-sandbox",
        `--user-data-dir=${tmpUd}`,
      ];
      if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
        args.push("--headless");
      }
      const res = spawnSync(linuxBin, args, {
        env: {
          ...process.env,
          ELECTRON_SMOKE_TEST: "1",
          ANTIGRAVITY_DATA_DIR: tmpData,
        },
        encoding: "utf8",
        timeout: 20000,
      });
      assert.equal(
        res.status,
        0,
        `Packaged binary smoke test failed (${res.status}):\n${res.stdout}\n${res.stderr}`,
      );
    } finally {
      fs.rmSync(tmpData, { recursive: true, force: true });
      fs.rmSync(tmpUd, { recursive: true, force: true });
    }
  }
});
