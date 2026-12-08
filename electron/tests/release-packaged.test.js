import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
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

test("packaged release artifacts embed builtinOAuth.generated.json and required entrypoints", () => {
  const asar = require("@electron/asar");
  const foundAsars = PACKAGED_ASAR_CANDIDATES.map((rel) =>
    path.join(projectRoot, rel),
  ).filter((p) => fs.existsSync(p));

  assert.ok(
    foundAsars.length > 0,
    `Expected packaged app.asar in dist-electron/, checked: ${PACKAGED_ASAR_CANDIDATES.join(", ")}`,
  );

  const requiredFiles = [
    ["electron", "main.js"],
    ["server", "src", "app.js"],
    ["client", "dist", "index.html"],
  ];

  for (const asarPath of foundAsars) {
    const builtinKey = path.join(
      "server",
      "src",
      "config",
      "builtinOAuth.generated.json",
    );
    const raw = asar.extractFile(asarPath, builtinKey).toString("utf8");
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

    for (const segments of requiredFiles) {
      const entryKey = path.join(...segments);
      const buf = asar.extractFile(asarPath, entryKey);
      assert.ok(
        buf.length > 0,
        `${asarPath} must contain non-empty ${entryKey}`,
      );
    }
  }
});
