import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT_DIR = path.resolve(__dirname, "../..");

const SEMVER_REGEX = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const TAG_REGEX = /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const ALLOWED_PLATFORMS = new Set(["linux", "win", "mac", "pacman"]);

const PLATFORM_BUILD_SCRIPTS = Object.freeze({
  linux: "dist:linux",
  win: "dist:win:cross",
  mac: "dist:mac:zip",
  pacman: "dist:pacman",
});

function createReleaseError(code, message, step = "preflight", details = {}) {
  const err = new Error(message);
  err.code = code;
  err.step = step;
  err.details = details;
  return err;
}

export function formatMiB(bytes) {
  return `${(Number(bytes) / (1024 * 1024)).toFixed(1)} MB`;
}

export function normalizeGitHubAssetName(filename) {
  return String(filename).replace(/\s+/g, ".");
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function parsePlatforms(raw) {
  const tokens = String(raw || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  if (tokens.length === 0 || tokens.includes("all")) {
    return ["linux", "win", "mac"];
  }
  if (tokens.includes("auto")) {
    if (process.platform === "darwin") return ["mac"];
    if (process.platform === "win32") return ["win"];
    return ["linux"];
  }
  for (const token of tokens) {
    if (!ALLOWED_PLATFORMS.has(token)) {
      throw createReleaseError(
        "INVALID_PLATFORM",
        `Unsupported platform "${token}". Allowed: linux, win, mac, pacman, all, auto`,
      );
    }
  }
  return [...new Set(tokens)];
}

export function parseCliArgs(argv = []) {
  const opts = {
    tag: null,
    version: null,
    platforms: ["linux", "win", "mac"],
    notes: null,
    notesFile: null,
    prerelease: false,
    draft: false,
    skipBuild: false,
    skipUpload: false,
    skipShowcaseVerify: false,
    skipClientBuild: false,
    allowDirty: false,
    dryRun: false,
    json: false,
    repo: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const nextValue = () => {
      if (i + 1 >= argv.length) {
        throw createReleaseError("INVALID_ARGS", `Missing value for ${arg}`);
      }
      i += 1;
      return argv[i];
    };

    if (arg === "-h" || arg === "--help") {
      opts.help = true;
    } else if (arg === "--tag") {
      opts.tag = nextValue().trim();
    } else if (arg === "--version") {
      opts.version = nextValue().trim();
    } else if (arg === "--platforms") {
      opts.platforms = parsePlatforms(nextValue());
    } else if (arg === "--notes") {
      opts.notes = nextValue();
    } else if (arg === "--notes-file") {
      opts.notesFile = nextValue();
    } else if (arg === "--repo") {
      opts.repo = nextValue().trim();
    } else if (arg === "--prerelease") {
      opts.prerelease = true;
    } else if (arg === "--draft") {
      opts.draft = true;
    } else if (arg === "--skip-build") {
      opts.skipBuild = true;
    } else if (arg === "--skip-upload") {
      opts.skipUpload = true;
    } else if (arg === "--skip-showcase-verify") {
      opts.skipShowcaseVerify = true;
    } else if (arg === "--skip-client-build") {
      opts.skipClientBuild = true;
    } else if (arg === "--allow-dirty") {
      opts.allowDirty = true;
    } else if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg === "--json") {
      opts.json = true;
    } else {
      throw createReleaseError("INVALID_ARGS", `Unknown option: ${arg}`);
    }
  }

  if (opts.version && !SEMVER_REGEX.test(opts.version)) {
    throw createReleaseError(
      "INVALID_VERSION",
      `Invalid semver version "${opts.version}" (expected X.Y.Z)`,
    );
  }
  if (opts.tag && !TAG_REGEX.test(opts.tag)) {
    throw createReleaseError(
      "INVALID_TAG",
      `Invalid release tag "${opts.tag}" (expected vX.Y.Z)`,
    );
  }
  if (opts.repo && !/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(opts.repo)) {
    throw createReleaseError(
      "INVALID_REPO",
      `Invalid GitHub repo slug "${opts.repo}" (expected owner/name)`,
    );
  }

  return opts;
}

function defaultExec(cmd, args, { cwd, quiet = false } = {}) {
  const res = spawnSync(cmd, args, {
    cwd,
    shell: false,
    encoding: "utf8",
    stdio: quiet ? "pipe" : ["ignore", "pipe", "pipe"],
  });
  if (res.error) {
    return {
      status: 1,
      stdout: res.stdout || "",
      stderr: res.error.message,
    };
  }
  return {
    status: res.status ?? 1,
    stdout: res.stdout || "",
    stderr: res.stderr || "",
  };
}

function assertCommandOk(res, code, message, step) {
  if (res.status !== 0) {
    throw createReleaseError(code, message, step, {
      status: res.status,
      stderr: (res.stderr || "").trim(),
      stdout: (res.stdout || "").trim(),
    });
  }
  return res;
}

function resolveReleasesUrl(pkg, explicitRepo) {
  if (explicitRepo) {
    return `https://github.com/${explicitRepo}/releases`;
  }
  const homepage = typeof pkg.homepage === "string" ? pkg.homepage.trim() : "";
  if (homepage.startsWith("https://github.com/")) {
    return `${homepage.replace(/\/+$/, "")}/releases`;
  }
  throw createReleaseError(
    "MISSING_REPO",
    "Could not resolve GitHub releases URL from package.json homepage or --repo",
  );
}

/**
 * Discovers built installer artifacts in dist-electron/ matching the target version and app identity.
 */
export function discoverBuiltArtifacts({
  distDir,
  version,
  pkgName = "antigravity-toolbox",
  productName = "Antigravity Toolbox",
}) {
  if (!fs.existsSync(distDir)) {
    return { bySlot: {}, uploadFiles: [] };
  }

  const entries = fs.readdirSync(distDir, { withFileTypes: true });
  const escapedPkg = escapeRegExp(pkgName);
  const escapedProduct = escapeRegExp(productName);
  const escapedVer = escapeRegExp(version);

  const slotMatchers = [
    {
      slot: "linux-appimage",
      re: new RegExp(`^${escapedPkg}-${escapedVer}-.+\\.AppImage$`),
    },
    {
      slot: "linux-deb",
      re: new RegExp(`^${escapedPkg}_${escapedVer}_.+\\.deb$`),
    },
    {
      slot: "linux-rpm",
      re: new RegExp(`^${escapedPkg}-${escapedVer}\\..+\\.rpm$`),
    },
    {
      slot: "linux-targz",
      re: new RegExp(`^${escapedPkg}-${escapedVer}\\.tar\\.gz$`),
    },
    {
      slot: "macos-arm64-zip",
      re: new RegExp(`^${escapedProduct}-${escapedVer}-arm64-mac\\.zip$`),
    },
    {
      slot: "macos-zip",
      re: new RegExp(`^${escapedProduct}-${escapedVer}-mac\\.zip$`),
    },
    {
      slot: "windows-exe",
      re: new RegExp(`^${escapedProduct}-Portable-${escapedVer}-.+\\.exe$`),
    },
    {
      slot: "windows-zip",
      re: new RegExp(`^${escapedProduct}-${escapedVer}-win\\.zip$`),
    },
  ];

  const extraMatcher = new RegExp(
    `^(?:${escapedPkg}|${escapedProduct}).*${escapedVer}.*\\.(?:pacman|dmg|exe)$`,
  );

  const bySlot = {};
  const uploadMap = new Map();

  for (const ent of entries) {
    if (!ent.isFile()) continue;
    const filename = ent.name;
    if (filename.endsWith(".blockmap") || filename.endsWith(".yml")) continue;

    const fullPath = path.join(distDir, filename);
    const stat = fs.statSync(fullPath);
    let matched = false;

    for (const matcher of slotMatchers) {
      if (matcher.re.test(filename)) {
        const record = {
          slot: matcher.slot,
          filename,
          path: fullPath,
          bytes: stat.size,
          size: formatMiB(stat.size),
        };
        bySlot[matcher.slot] = record;
        uploadMap.set(filename, record);
        matched = true;
        break;
      }
    }

    if (!matched && extraMatcher.test(filename)) {
      uploadMap.set(filename, {
        slot: null,
        filename,
        path: fullPath,
        bytes: stat.size,
        size: formatMiB(stat.size),
      });
    }
  }

  const uploadFiles = Array.from(uploadMap.values()).sort((a, b) =>
    a.filename.localeCompare(b.filename),
  );
  return { bySlot, uploadFiles };
}

/**
 * Updates showcase releaseDownloads.json data cleanly with uploaded GitHub Release asset URLs and sizes.
 */
export function buildShowcaseManifest({
  existingManifest,
  tag,
  releasesUrl,
  discoveredArtifacts,
  uploadedAssets = [],
}) {
  const cleanReleasesUrl = releasesUrl.replace(/\/+$/, "");
  const downloadBaseUrl = `${cleanReleasesUrl}/download/${tag}`;

  const assetByName = new Map();
  for (const asset of uploadedAssets) {
    if (asset?.name && asset?.url) {
      assetByName.set(asset.name, asset.url);
    }
  }

  const updatedSlots = [];
  const missingSlots = [];

  const groups = (existingManifest.groups || []).map((group) => ({
    ...group,
    files: (group.files || []).map((file) => {
      const built = discoveredArtifacts?.bySlot?.[file.id];
      if (!built) {
        missingSlots.push(file.id);
        return { ...file };
      }

      const ghName = normalizeGitHubAssetName(built.filename);
      const url =
        assetByName.get(built.filename) ||
        assetByName.get(ghName) ||
        `${downloadBaseUrl}/${encodeURIComponent(ghName)}`;

      updatedSlots.push(file.id);
      return {
        ...file,
        filename: built.filename,
        size: built.size,
        url,
      };
    }),
  }));

  return {
    manifest: {
      releaseTag: tag,
      releasesUrl: cleanReleasesUrl,
      downloadBaseUrl,
      groups,
    },
    updatedSlots,
    missingSlots,
  };
}

function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  const tmpPath = path.join(
    dir,
    `.${path.basename(filePath)}.tmp.${process.pid}`,
  );
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + "\n", "utf8");
  fs.renameSync(tmpPath, filePath);
}

function runNpmExec(execFn, rootDir, args, code, message, step) {
  const res = execFn("npm", args, { cwd: rootDir, quiet: true });
  return assertCommandOk(res, code, message, step);
}

export function runRelease(options, deps = {}) {
  const rootDir = deps.rootDir || DEFAULT_ROOT_DIR;
  const execFn = deps.execFn || defaultExec;
  const log =
    deps.log ||
    ((msg) => {
      if (!options.json) process.stderr.write(`${msg}\n`);
    });

  const pkgPath = path.join(rootDir, "package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  const targetVersion = options.version || pkg.version;
  const tag = options.tag || `v${targetVersion}`;
  const releasesUrl = resolveReleasesUrl(pkg, options.repo);
  const repoSlug =
    options.repo ||
    releasesUrl
      .replace(/^https:\/\/github\.com\//, "")
      .replace(/\/releases$/, "");

  const warnings = [];

  // 1. Preflight
  if (!options.allowDirty && !options.dryRun) {
    const gitStatus = assertCommandOk(
      execFn("git", ["status", "--porcelain"], { cwd: rootDir, quiet: true }),
      "GIT_STATUS_FAILED",
      "Failed to check git working tree status",
      "preflight",
    );
    if (gitStatus.stdout.trim().length > 0) {
      throw createReleaseError(
        "DIRTY_WORKTREE",
        "Git working tree is dirty. Commit/stash changes or pass --allow-dirty.",
        "preflight",
      );
    }
  }

  if (!options.skipUpload && !options.dryRun) {
    assertCommandOk(
      execFn("gh", ["auth", "status"], { cwd: rootDir, quiet: true }),
      "GH_AUTH_REQUIRED",
      "GitHub CLI (gh) is not authenticated. Run `gh auth login` first.",
      "preflight",
    );
  }

  if (options.version && options.version !== pkg.version && !options.dryRun) {
    pkg.version = options.version;
    writeJsonAtomic(pkgPath, pkg);
    log(`[release] Updated package.json version to ${options.version}`);
  }

  // 2. Build desktop executables
  const executedScripts = [];
  if (!options.skipBuild) {
    let clientBuilt = Boolean(options.skipClientBuild);
    for (const platform of options.platforms) {
      const scriptName = PLATFORM_BUILD_SCRIPTS[platform];
      const npmArgs = ["run", scriptName];
      if (clientBuilt) {
        npmArgs.push("--", "--skip-client-build");
      }
      executedScripts.push(npmArgs.join(" "));
      if (!options.dryRun) {
        log(`[release] Building ${platform} via npm ${npmArgs.join(" ")}...`);
        runNpmExec(
          execFn,
          rootDir,
          npmArgs,
          "BUILD_FAILED",
          `Desktop build failed on "${scriptName}"`,
          "build",
        );
        clientBuilt = true;
      }
    }
  }

  // 3. Discover built artifacts
  const distDir = path.join(rootDir, "dist-electron");
  const discovered = discoverBuiltArtifacts({
    distDir,
    version: targetVersion,
    pkgName: pkg.name || "antigravity-toolbox",
    productName: pkg.productName || "Antigravity Toolbox",
  });

  if (discovered.uploadFiles.length === 0 && !options.dryRun) {
    throw createReleaseError(
      "NO_ARTIFACTS",
      `No built artifacts found for version ${targetVersion} in ${distDir}`,
      "discover",
    );
  }

  if (!options.dryRun) {
    for (const file of discovered.uploadFiles) {
      file.sha256 = sha256File(file.path);
    }
  }

  // 4. Upload to GitHub Releases
  let releaseUrl = `${releasesUrl}/tag/${tag}`;
  let uploadedAssets = [];

  if (!options.skipUpload && !options.dryRun) {
    const viewExisting = execFn(
      "gh",
      ["release", "view", tag, "--repo", repoSlug, "--json", "tagName,url,isDraft"],
      { cwd: rootDir, quiet: true },
    );

    let existingIsDraft;
    if (viewExisting.status !== 0) {
      const createArgs = [
        "release",
        "create",
        tag,
        "--repo",
        repoSlug,
        "--title",
        `${pkg.productName || "Antigravity Toolbox"} ${tag}`,
        "--draft",
      ];
      if (options.notesFile) {
        createArgs.push("--notes-file", options.notesFile);
      } else if (options.notes) {
        createArgs.push("--notes", options.notes);
      } else {
        createArgs.push("--generate-notes");
      }
      if (options.prerelease) createArgs.push("--prerelease");

      log(`[release] Creating draft GitHub Release ${tag} before uploading ${discovered.uploadFiles.length} asset(s)...`);
      assertCommandOk(
        execFn("gh", createArgs, { cwd: rootDir, quiet: true }),
        "RELEASE_CREATE_FAILED",
        `Failed to create GitHub release ${tag}`,
        "upload",
      );
      existingIsDraft = true;
    } else {
      try {
        existingIsDraft = Boolean(JSON.parse(viewExisting.stdout || "{}").isDraft);
      } catch {
        existingIsDraft = false;
      }
    }

    // Upload one asset at a time with retries to avoid concurrent uplink saturation and HTTP 408 timeouts
    const maxUploadAttempts = 3;
    for (let idx = 0; idx < discovered.uploadFiles.length; idx += 1) {
      const file = discovered.uploadFiles[idx];
      let uploadRes;
      for (let attempt = 1; attempt <= maxUploadAttempts; attempt += 1) {
        log(
          `[release] Uploading asset ${idx + 1}/${discovered.uploadFiles.length}: ${file.filename} (${file.size}, attempt ${attempt}/${maxUploadAttempts})...`,
        );
        uploadRes = execFn(
          "gh",
          ["release", "upload", tag, file.path, "--repo", repoSlug, "--clobber"],
          { cwd: rootDir, quiet: true },
        );
        if (uploadRes.status === 0) break;
      }
      assertCommandOk(
        uploadRes,
        "RELEASE_UPLOAD_FAILED",
        `Failed to upload asset "${file.filename}" to GitHub release ${tag}`,
        "upload",
      );
    }

    if (!options.draft && existingIsDraft) {
      log(`[release] Publishing GitHub Release ${tag}...`);
      assertCommandOk(
        execFn(
          "gh",
          ["release", "edit", tag, "--repo", repoSlug, "--draft=false"],
          { cwd: rootDir, quiet: true },
        ),
        "RELEASE_PUBLISH_FAILED",
        `Failed to publish GitHub release ${tag}`,
        "upload",
      );
    }

    const postView = assertCommandOk(
      execFn(
        "gh",
        ["release", "view", tag, "--repo", repoSlug, "--json", "tagName,url,assets"],
        { cwd: rootDir, quiet: true },
      ),
      "RELEASE_VERIFY_FAILED",
      `Failed to verify uploaded assets on GitHub release ${tag}`,
      "upload",
    );
    const parsedRelease = JSON.parse(postView.stdout);
    releaseUrl = parsedRelease.url || releaseUrl;
    uploadedAssets = Array.isArray(parsedRelease.assets) ? parsedRelease.assets : [];
  }

  // 5. Update showcase download links
  const showcaseManifestPath = path.join(
    rootDir,
    "showcase/src/data/releaseDownloads.json",
  );
  const existingManifest = JSON.parse(
    fs.readFileSync(showcaseManifestPath, "utf8"),
  );
  const { manifest, updatedSlots, missingSlots } = buildShowcaseManifest({
    existingManifest,
    tag,
    releasesUrl,
    discoveredArtifacts: discovered,
    uploadedAssets,
  });

  if (missingSlots.length > 0) {
    warnings.push(
      `Showcase slots not present in current dist-electron/ build (kept existing metadata): ${missingSlots.join(", ")}`,
    );
  }

  let showcaseVerified = false;
  if (!options.dryRun) {
    writeJsonAtomic(showcaseManifestPath, manifest);
    log(`[release] Updated ${path.relative(rootDir, showcaseManifestPath)} (${updatedSlots.length} slot(s))`);

    if (!options.skipShowcaseVerify) {
      log("[release] Verifying showcase tests and production build...");
      runNpmExec(
        execFn,
        rootDir,
        ["--prefix", "showcase", "test"],
        "SHOWCASE_TEST_FAILED",
        "Showcase test suite failed after updating download links",
        "verify-showcase",
      );
      runNpmExec(
        execFn,
        rootDir,
        ["--prefix", "showcase", "run", "build"],
        "SHOWCASE_BUILD_FAILED",
        "Showcase Vite build failed after updating download links",
        "verify-showcase",
      );
      showcaseVerified = true;
    }
  }

  return {
    ok: true,
    dryRun: Boolean(options.dryRun),
    version: targetVersion,
    tag,
    repo: repoSlug,
    releaseUrl,
    executedScripts,
    discoveredAssets: discovered.uploadFiles.map((f) => ({
      slot: f.slot,
      filename: f.filename,
      size: f.size,
      bytes: f.bytes,
      ...(f.sha256 ? { sha256: f.sha256 } : {}),
    })),
    uploadedAssets,
    showcaseManifestPath: path.relative(rootDir, showcaseManifestPath),
    updatedSlots,
    missingSlots,
    showcaseVerified,
    warnings,
  };
}

function printHelp(jsonMode) {
  const help = {
    usage: "node scripts/release/release-desktop.js [options]",
    options: {
      "--version <X.Y.Z>": "Bump package.json version before building (sets tag vX.Y.Z unless --tag given)",
      "--tag <vX.Y.Z>": "GitHub Release tag (default: v<package.json version>)",
      "--platforms <csv>": "Comma-separated: linux,win,mac,pacman,all,auto (default: all)",
      "--notes <text>": "Inline release notes when creating a new release",
      "--notes-file <path>": "Path to release notes file",
      "--repo <owner/name>": "Override GitHub owner/repo slug",
      "--prerelease": "Mark created release as pre-release",
      "--draft": "Create release as draft",
      "--skip-build": "Reuse existing installers in dist-electron/",
      "--skip-upload": "Skip GitHub release create/upload (update showcase locally only)",
      "--skip-showcase-verify": "Skip showcase Vitest & Vite build verification",
      "--skip-client-build": "Pass --skip-client-build to build-electron.js",
      "--allow-dirty": "Allow running with uncommitted git changes",
      "--dry-run": "Inspect plan and artifacts without modifying files or GitHub",
      "--json": "Emit structured JSON report to stdout (logs to stderr)",
      "-h, --help": "Show this help message",
    },
  };
  if (jsonMode) {
    process.stdout.write(`${JSON.stringify(help, null, 2)}\n`);
    return;
  }
  console.log(help.usage);
  console.log("\nOptions:");
  for (const [flag, desc] of Object.entries(help.options)) {
    console.log(`  ${flag.padEnd(26)} ${desc}`);
  }
}

function main() {
  const argv = process.argv.slice(2);
  let options;
  try {
    options = parseCliArgs(argv);
    if (options.help) {
      printHelp(options.json);
      return;
    }
    const report = runRelease(options);
    if (options.json) {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    } else {
      console.log(`\nRelease ${report.tag} (${report.dryRun ? "dry-run" : "completed"})`);
      console.log(`Release URL: ${report.releaseUrl}`);
      console.log(`Updated showcase slots (${report.updatedSlots.length}): ${report.updatedSlots.join(", ") || "none"}`);
      if (report.warnings.length > 0) {
        console.warn(`Warnings:\n- ${report.warnings.join("\n- ")}`);
      }
    }
  } catch (err) {
    const payload = {
      ok: false,
      error: {
        code: err.code || "RELEASE_FAILED",
        step: err.step || "unknown",
        message: err.message,
        details: err.details || {},
      },
    };
    if (options?.json || argv.includes("--json")) {
      process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    } else {
      console.error(`[release:${payload.error.step}] ${payload.error.code}: ${payload.error.message}`);
    }
    process.exit(1);
  }
}

const isMainModule =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMainModule) {
  main();
}
