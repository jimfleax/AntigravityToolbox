import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const tar = require("tar");
const { minimatch } = require("minimatch");

/**
 * Builds a minimal 512-byte ustar header block for an arbitrary entry without
 * relying on node-tar's own serializer (independent test oracle).
 */
function buildUstarHeader({ name, typeflag = "0", linkname = "", mode = 0o755, size = 0 }) {
  const buf = Buffer.alloc(512, 0);
  buf.write(name, 0, 100, "utf8");
  buf.write(mode.toString(8).padStart(7, "0") + "\0", 100, 8, "ascii");
  buf.write("0000000\0", 108, 8, "ascii");
  buf.write("0000000\0", 116, 8, "ascii");
  buf.write(size.toString(8).padStart(11, "0") + "\0", 124, 12, "ascii");
  buf.write("00000000000\0", 136, 12, "ascii");
  buf.fill(0x20, 148, 156); // checksum placeholder spaces
  buf.write(typeflag, 156, 1, "ascii");
  if (linkname) {
    buf.write(linkname, 157, 100, "utf8");
  }
  buf.write("ustar\0", 257, 6, "ascii");
  buf.write("00", 263, 2, "ascii");

  let sum = 0;
  for (let i = 0; i < 512; i += 1) {
    sum += buf[i];
  }
  buf.write(sum.toString(8).padStart(6, "0") + "\0 ", 148, 8, "ascii");
  return buf;
}

test("root tar blocks backslash-padded symlink escape outside extraction cwd (GHSA-hqgx-p3r3-2cfg)", async () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-tar-sec-"));
  const extractDir = path.join(baseDir, "extract");
  fs.mkdirSync(extractDir, { recursive: true });
  fs.writeFileSync(path.join(baseDir, "SENTINEL.txt"), "OUT-OF-TREE", "utf8");

  const archiveBuffer = Buffer.concat([
    buildUstarHeader({ name: "A\\B/", typeflag: "5", mode: 0o755 }),
    buildUstarHeader({
      name: "escape",
      typeflag: "2",
      linkname: "A\\B/../../SENTINEL.txt",
      mode: 0o777,
    }),
    Buffer.alloc(1024, 0),
  ]);
  const tarPath = path.join(baseDir, "escape.tar");
  fs.writeFileSync(tarPath, archiveBuffer);

  try {
    await tar.x({ file: tarPath, cwd: extractDir }).catch(() => {});

    const escapePath = path.join(extractDir, "escape");
    if (fs.existsSync(escapePath) || fs.lstatSync(escapePath, { throwIfNoEntry: false })) {
      const resolved = fs.realpathSync(escapePath);
      const realExtractDir = fs.realpathSync(extractDir);
      assert.equal(
        resolved.startsWith(realExtractDir + path.sep),
        true,
        `Symlink escaped extraction directory: resolved to ${resolved}`,
      );
    }
  } finally {
    fs.rmSync(baseDir, { recursive: true, force: true });
  }
});

test("root tar supports electron-builder & node-gyp create/extract strip roundtrip", async () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-tar-rt-"));
  const srcDir = path.join(baseDir, "src");
  const outDir = path.join(baseDir, "out");
  fs.mkdirSync(path.join(srcDir, "nested"), { recursive: true });
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(srcDir, "nested", "hello.txt"), "ok", "utf8");

  const archivePath = path.join(baseDir, "bundle.tar");
  try {
    await tar.create(
      { file: archivePath, portable: true, cwd: srcDir, prefix: "pkg-prefix" },
      ["."],
    );
    await tar.extract({ file: archivePath, cwd: outDir, strip: 1 });
    assert.equal(
      fs.readFileSync(path.join(outDir, "nested", "hello.txt"), "utf8"),
      "ok",
    );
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
