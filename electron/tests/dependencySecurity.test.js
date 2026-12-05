import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const projectRoot = path.resolve(path.dirname(__filename), "../..");
const appBuilderRequire = createRequire(
  path.join(projectRoot, "node_modules", "app-builder-lib", "package.json"),
);
const nodeGypRequire = createRequire(
  path.join(projectRoot, "node_modules", "node-gyp", "package.json"),
);
const appBuilderTar = appBuilderRequire("tar");
const nodeGypTar = nodeGypRequire("tar");
const { minimatch } = require("minimatch");

test("root tar supports electron-builder & node-gyp create/extract strip roundtrip", async () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-tar-rt-"));
  const srcDir = path.join(baseDir, "src");
  const outDir = path.join(baseDir, "out");
  fs.mkdirSync(path.join(srcDir, "nested"), { recursive: true });
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(srcDir, "nested", "hello.txt"), "ok", "utf8");

  const archivePath = path.join(baseDir, "bundle.tar");
  try {
    await appBuilderTar.create(
      { file: archivePath, portable: true, cwd: srcDir, prefix: "pkg-prefix" },
      ["."],
    );
    await appBuilderTar.extract({ file: archivePath, cwd: outDir, strip: 1 });
    assert.equal(
      fs.readFileSync(path.join(outDir, "nested", "hello.txt"), "utf8"),
      "ok",
    );
  } finally {
    fs.rmSync(baseDir, { recursive: true, force: true });
  }
});

test("root tar supports node-gyp pipeline stream extraction with strip and filter", async () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-tar-stream-"));
  const srcDir = path.join(baseDir, "headers");
  const outDir = path.join(baseDir, "extract");
  fs.mkdirSync(path.join(srcDir, "include"), { recursive: true });
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(srcDir, "include", "node.h"), "#define NODE 1\n", "utf8");
  fs.writeFileSync(path.join(srcDir, "ignored.txt"), "skip", "utf8");

  const tgzPath = path.join(baseDir, "headers.tar.gz");
  try {
    await nodeGypTar.create(
      { file: tgzPath, gzip: true, cwd: baseDir },
      ["headers"],
    );

    let extractedCount = 0;
    await pipeline(
      fs.createReadStream(tgzPath),
      zlib.createGunzip(),
      nodeGypTar.extract({
        strip: 1,
        cwd: outDir,
        filter: (entryPath) => {
          const ok = path.extname(entryPath) === ".h";
          if (ok) extractedCount += 1;
          return ok;
        },
        onwarn: (code, msg) => {
          throw new Error(`Unexpected tar warn ${code}: ${msg}`);
        },
      }),
    );

    assert.equal(extractedCount, 1);
    assert.equal(
      fs.readFileSync(path.join(outDir, "include", "node.h"), "utf8"),
      "#define NODE 1\n",
    );
    assert.equal(fs.existsSync(path.join(outDir, "ignored.txt")), false);
  } finally {
    fs.rmSync(baseDir, { recursive: true, force: true });
  }
});

test("root minimatch does not poison shared matcher cache via __proto__ options (GHSA-3924-r96c-gp9w)", () => {
  const smuggled = JSON.parse('{"__proto__":{"nocase":true}}');
  minimatch("FOO-CACHE-PROBE.TXT", "foo-cache-probe.txt", smuggled);
  assert.equal(
    minimatch("FOO-CACHE-PROBE.TXT", "foo-cache-probe.txt"),
    false,
    "Shared matcher cache must remain case-sensitive for subsequent callers without options",
  );
});
