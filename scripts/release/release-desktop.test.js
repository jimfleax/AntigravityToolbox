import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  parseCliArgs,
  formatMiB,
  discoverBuiltArtifacts,
  buildShowcaseManifest,
  runRelease,
} from "./release-desktop.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "../..");

test("parseCliArgs parses agent-first flags and rejects invalid semver tags", () => {
  const parsed = parseCliArgs([
    "--tag",
    "v1.2.3",
    "--platforms",
    "linux,win",
    "--skip-build",
    "--dry-run",
    "--json",
    "--allow-dirty",
    "--notes",
    "Bug fixes",
  ]);
  assert.equal(parsed.tag, "v1.2.3");
  assert.deepEqual(parsed.platforms, ["linux", "win"]);
  assert.equal(parsed.skipBuild, true);
  assert.equal(parsed.dryRun, true);
  assert.equal(parsed.json, true);
  assert.equal(parsed.allowDirty, true);
  assert.equal(parsed.notes, "Bug fixes");

  assert.throws(
    () => parseCliArgs(["--tag", "invalid-tag;rm"]),
    (err) => err.code === "INVALID_TAG",
  );
  assert.throws(
    () => parseCliArgs(["--platforms", "solaris"]),
    (err) => err.code === "INVALID_PLATFORM",
  );
});

test("discoverBuiltArtifacts matches Antigravity Toolbox installers, ignores unrelated builds/blockmaps, and formats MiB", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-rel-art-"));
  try {
    fs.writeFileSync(
      path.join(tmpDir, "antigravity-toolbox-1.2.0-x86_64.AppImage"),
      Buffer.alloc(1024 * 1024 * 2),
    );
    fs.writeFileSync(
      path.join(tmpDir, "antigravity-toolbox_1.2.0_amd64.deb"),
      Buffer.alloc(1024 * 512),
    );
    fs.writeFileSync(
      path.join(tmpDir, "Antigravity Toolbox-Portable-1.2.0-x64.exe"),
      Buffer.alloc(1024 * 1024),
    );
    fs.writeFileSync(
      path.join(tmpDir, "Antigravity Toolbox-1.2.0-arm64-mac.zip"),
      Buffer.alloc(1024 * 256),
    );
    // Must be ignored (old app name, blockmap, yml)
    fs.writeFileSync(
      path.join(tmpDir, "antigravity-conversations-1.0.0-x86_64.AppImage"),
      Buffer.alloc(100),
    );
    fs.writeFileSync(
      path.join(tmpDir, "Antigravity Toolbox-1.2.0-arm64-mac.zip.blockmap"),
      Buffer.alloc(100),
    );
    fs.writeFileSync(path.join(tmpDir, "latest-linux.yml"), "version: 1.2.0");

    const found = discoverBuiltArtifacts({
      distDir: tmpDir,
      version: "1.2.0",
      pkgName: "antigravity-toolbox",
      productName: "Antigravity Toolbox",
    });

    assert.equal(found.bySlot["linux-appimage"].filename, "antigravity-toolbox-1.2.0-x86_64.AppImage");
    assert.equal(found.bySlot["linux-appimage"].size, "2.0 MB");
    assert.equal(found.bySlot["linux-deb"].size, "0.5 MB");
    assert.equal(found.bySlot["windows-exe"].filename, "Antigravity Toolbox-Portable-1.2.0-x64.exe");
    assert.equal(found.bySlot["macos-arm64-zip"].filename, "Antigravity Toolbox-1.2.0-arm64-mac.zip");
    assert.equal(found.uploadFiles.length, 4);
    assert.equal(formatMiB(146799508), "140.0 MB");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("buildShowcaseManifest attaches authoritative GitHub Release URLs and updates sizes/filenames", () => {
  const existing = JSON.parse(
    fs.readFileSync(
      path.join(projectRoot, "showcase/src/data/releaseDownloads.json"),
      "utf8",
    ),
  );
  const discovered = {
    bySlot: {
      "linux-appimage": {
        filename: "antigravity-toolbox-1.1.0-x86_64.AppImage",
        size: "142.5 MB",
      },
      "windows-exe": {
        filename: "Antigravity Toolbox-Portable-1.1.0-x64.exe",
        size: "121.0 MB",
      },
    },
  };
  const uploadedAssets = [
    {
      name: "antigravity-toolbox-1.1.0-x86_64.AppImage",
      url: "https://github.com/jimfleax/AntigravityToolbox/releases/download/v1.1.0/antigravity-toolbox-1.1.0-x86_64.AppImage",
    },
    {
      name: "Antigravity.Toolbox-Portable-1.1.0-x64.exe",
      url: "https://github.com/jimfleax/AntigravityToolbox/releases/download/v1.1.0/Antigravity.Toolbox-Portable-1.1.0-x64.exe",
    },
  ];

  const { manifest, updatedSlots, missingSlots } = buildShowcaseManifest({
    existingManifest: existing,
    tag: "v1.1.0",
    releasesUrl: "https://github.com/jimfleax/AntigravityToolbox/releases",
    discoveredArtifacts: discovered,
    uploadedAssets,
  });

  assert.equal(manifest.releaseTag, "v1.1.0");
  assert.equal(
    manifest.downloadBaseUrl,
    "https://github.com/jimfleax/AntigravityToolbox/releases/download/v1.1.0",
  );
  const linuxAppImage = manifest.groups[0].files.find(
    (f) => f.id === "linux-appimage",
  );
  assert.equal(linuxAppImage.filename, "antigravity-toolbox-1.1.0-x86_64.AppImage");
  assert.equal(linuxAppImage.size, "142.5 MB");
  assert.equal(
    linuxAppImage.url,
    "https://github.com/jimfleax/AntigravityToolbox/releases/download/v1.1.0/antigravity-toolbox-1.1.0-x86_64.AppImage",
  );
  const winExe = manifest.groups[2].files.find((f) => f.id === "windows-exe");
  assert.equal(
    winExe.url,
    "https://github.com/jimfleax/AntigravityToolbox/releases/download/v1.1.0/Antigravity.Toolbox-Portable-1.1.0-x64.exe",
  );
  assert.deepEqual(updatedSlots, ["linux-appimage", "windows-exe"]);
  assert.ok(missingSlots.includes("linux-deb"));
});

test("runRelease orchestrates build, GitHub release upload, showcase update, and verification cleanly with mocked runner", () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-rel-run-"));
  try {
    fs.mkdirSync(path.join(tmpRoot, "dist-electron"), { recursive: true });
    fs.mkdirSync(path.join(tmpRoot, "showcase/src/data"), { recursive: true });
    fs.writeFileSync(
      path.join(tmpRoot, "package.json"),
      JSON.stringify({
        name: "antigravity-toolbox",
        productName: "Antigravity Toolbox",
        version: "1.0.0",
        homepage: "https://github.com/jimfleax/AntigravityToolbox",
      }),
    );
    fs.copyFileSync(
      path.join(projectRoot, "showcase/src/data/releaseDownloads.json"),
      path.join(tmpRoot, "showcase/src/data/releaseDownloads.json"),
    );
    fs.writeFileSync(
      path.join(tmpRoot, "dist-electron/antigravity-toolbox-1.0.1-x86_64.AppImage"),
      Buffer.alloc(1024 * 1024 * 3),
    );
    fs.writeFileSync(
      path.join(tmpRoot, "dist-electron/Antigravity Toolbox-Portable-1.0.1-x64.exe"),
      Buffer.alloc(1024 * 1024 * 2),
    );

    const calls = [];
    const mockRun = (cmd, args) => {
      calls.push([cmd, ...args]);
      if (cmd === "git" && args[0] === "status") {
        return { status: 0, stdout: "", stderr: "" };
      }
      if (cmd === "gh" && args[0] === "auth") {
        return { status: 0, stdout: "Logged in", stderr: "" };
      }
      if (cmd === "gh" && args[0] === "release" && args[1] === "view") {
        // First view returns 1 (release does not exist yet), second view returns uploaded assets
        const viewCount = calls.filter(
          (c) => c[0] === "gh" && c[1] === "release" && c[2] === "view",
        ).length;
        if (viewCount === 1) {
          return { status: 1, stdout: "", stderr: "release not found" };
        }
        return {
          status: 0,
          stdout: JSON.stringify({
            tagName: "v1.0.1",
            url: "https://github.com/jimfleax/AntigravityToolbox/releases/tag/v1.0.1",
            assets: [
              {
                name: "antigravity-toolbox-1.0.1-x86_64.AppImage",
                url: "https://github.com/jimfleax/AntigravityToolbox/releases/download/v1.0.1/antigravity-toolbox-1.0.1-x86_64.AppImage",
              },
              {
                name: "Antigravity.Toolbox-Portable-1.0.1-x64.exe",
                url: "https://github.com/jimfleax/AntigravityToolbox/releases/download/v1.0.1/Antigravity.Toolbox-Portable-1.0.1-x64.exe",
              },
            ],
          }),
          stderr: "",
        };
      }
      return { status: 0, stdout: "", stderr: "" };
    };

    const report = runRelease(
      {
        version: "1.0.1",
        platforms: ["linux", "win"],
        skipBuild: true,
        json: true,
      },
      { rootDir: tmpRoot, execFn: mockRun },
    );

    assert.equal(report.ok, true);
    assert.equal(report.tag, "v1.0.1");
    assert.equal(
      report.releaseUrl,
      "https://github.com/jimfleax/AntigravityToolbox/releases/tag/v1.0.1",
    );
    assert.equal(report.uploadedAssets.length, 2);

    const updatedPkg = JSON.parse(
      fs.readFileSync(path.join(tmpRoot, "package.json"), "utf8"),
    );
    assert.equal(updatedPkg.version, "1.0.1");

    const updatedShowcase = JSON.parse(
      fs.readFileSync(
        path.join(tmpRoot, "showcase/src/data/releaseDownloads.json"),
        "utf8",
      ),
    );
    assert.equal(updatedShowcase.releaseTag, "v1.0.1");
    assert.equal(
      updatedShowcase.groups[2].files[0].url,
      "https://github.com/jimfleax/AntigravityToolbox/releases/download/v1.0.1/Antigravity.Toolbox-Portable-1.0.1-x64.exe",
    );
    assert.ok(
      calls.some(
        (c) =>
          c[0] === "gh" &&
          c[1] === "release" &&
          c[2] === "create" &&
          c[3] === "v1.0.1",
      ),
    );
    assert.ok(
      calls.some((c) => c[0] === "npm" && c.includes("--prefix") && c.includes("test")),
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test("CLI --dry-run --json outputs valid machine-readable JSON without mutating repo", () => {
  const res = spawnSync(
    process.execPath,
    [
      path.join(projectRoot, "scripts/release/release-desktop.js"),
      "--dry-run",
      "--json",
      "--allow-dirty",
      "--skip-build",
      "--platforms",
      "linux",
    ],
    {
      cwd: projectRoot,
      encoding: "utf8",
      timeout: 15000,
    },
  );
  assert.equal(res.status, 0, `stderr: ${res.stderr}`);
  const parsed = JSON.parse(res.stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.dryRun, true);
  assert.ok(parsed.tag.startsWith("v"));
});

test("runRelease creates draft, uploads assets sequentially with retry, and publishes", () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-rel-retry-"));
  try {
    fs.mkdirSync(path.join(tmpRoot, "dist-electron"), { recursive: true });
    fs.mkdirSync(path.join(tmpRoot, "showcase/src/data"), { recursive: true });
    fs.writeFileSync(
      path.join(tmpRoot, "package.json"),
      JSON.stringify({
        name: "antigravity-toolbox",
        productName: "Antigravity Toolbox",
        version: "1.1.1",
        homepage: "https://github.com/jimfleax/AntigravityToolbox",
      }),
    );
    fs.copyFileSync(
      path.join(projectRoot, "showcase/src/data/releaseDownloads.json"),
      path.join(tmpRoot, "showcase/src/data/releaseDownloads.json"),
    );
    fs.writeFileSync(
      path.join(tmpRoot, "dist-electron/antigravity-toolbox-1.1.1-x86_64.AppImage"),
      Buffer.alloc(1024 * 1024),
    );
    fs.writeFileSync(
      path.join(tmpRoot, "dist-electron/Antigravity Toolbox-Portable-1.1.1-x64.exe"),
      Buffer.alloc(1024 * 1024),
    );

    const calls = [];
    let firstUploadFailed = false;
    const mockRun = (cmd, args) => {
      calls.push([cmd, ...args]);
      if (cmd === "git" && args[0] === "status") {
        return { status: 0, stdout: "", stderr: "" };
      }
      if (cmd === "gh" && args[0] === "auth") {
        return { status: 0, stdout: "Logged in", stderr: "" };
      }
      if (cmd === "gh" && args[0] === "release" && args[1] === "view") {
        const viewCount = calls.filter(
          (c) => c[0] === "gh" && c[1] === "release" && c[2] === "view",
        ).length;
        if (viewCount === 1) {
          return { status: 1, stdout: "", stderr: "release not found" };
        }
        return {
          status: 0,
          stdout: JSON.stringify({
            tagName: "v1.1.1",
            url: "https://github.com/jimfleax/AntigravityToolbox/releases/tag/v1.1.1",
            assets: [],
          }),
          stderr: "",
        };
      }
      if (cmd === "gh" && args[0] === "release" && args[1] === "upload") {
        if (!firstUploadFailed) {
          firstUploadFailed = true;
          return { status: 1, stdout: "", stderr: "HTTP 408: Upload body timed out" };
        }
      }
      return { status: 0, stdout: "", stderr: "" };
    };

    const report = runRelease(
      {
        tag: "v1.1.1",
        platforms: ["linux", "win"],
        skipBuild: true,
        skipShowcaseVerify: true,
        json: true,
      },
      { rootDir: tmpRoot, execFn: mockRun },
    );

    assert.equal(report.ok, true);
    const uploadCalls = calls.filter(
      (c) => c[0] === "gh" && c[1] === "release" && c[2] === "upload",
    );
    assert.equal(uploadCalls.length, 3);
    assert.ok(
      calls.some(
        (c) =>
          c[0] === "gh" &&
          c[1] === "release" &&
          c[2] === "create" &&
          c.includes("--draft"),
      ),
    );
    assert.ok(
      calls.some(
        (c) =>
          c[0] === "gh" &&
          c[1] === "release" &&
          c[2] === "edit" &&
          c.includes("--draft=false"),
      ),
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
