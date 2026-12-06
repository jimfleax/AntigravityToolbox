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

const IGNORED_SIDE_CAR_RE = /\.(?:blockmap|ya?ml|sig|asc|sha256|sha512)$/i;

const RELEASE_GROUP_CATALOG = Object.freeze([
  {
    id: "linux",
    os: "Linux",
    description: "x86_64 & amd64 packages ready for every major distribution.",
  },
  {
    id: "macos",
    os: "macOS",
    description: "macOS disk images and application bundles for Apple Silicon and Intel.",
  },
  {
    id: "windows",
    os: "Windows",
    description: "64-bit Windows installer, portable executable, and unpacked archive builds.",
  },
]);

const RELEASE_SLOT_CATALOG = Object.freeze([
  {
    id: "linux-appimage",
    groupId: "linux",
    format: "AppImage",
    title: "Portable AppImage",
    arch: "x86_64",
    note: "Single executable binary — run directly with chmod +x.",
    recommended: true,
    match: ({ pkgRe, verRe }) => new RegExp(`^${pkgRe}-${verRe}-.+\\.AppImage$`),
  },
  {
    id: "linux-deb",
    groupId: "linux",
    format: ".deb",
    title: "Debian / Ubuntu Package",
    arch: "amd64",
    note: "Install via apt or dpkg on Debian, Ubuntu, and Pop!_OS.",
    match: ({ pkgRe, verRe }) => new RegExp(`^${pkgRe}_${verRe}_.+\\.deb$`),
  },
  {
    id: "linux-rpm",
    groupId: "linux",
    format: ".rpm",
    title: "Fedora / RHEL Package",
    arch: "x86_64",
    note: "Install via dnf or rpm on Fedora, RHEL, and openSUSE.",
    match: ({ pkgRe, verRe }) => new RegExp(`^${pkgRe}-${verRe}\\..+\\.rpm$`),
  },
  {
    id: "linux-pacman",
    groupId: "linux",
    format: ".pacman",
    title: "Arch Linux Package",
    arch: "x86_64",
    note: "Install via pacman -U on Arch Linux, Manjaro, and EndeavourOS.",
    match: ({ pkgRe, verRe }) =>
      new RegExp(`^${pkgRe}-${verRe}(?:[-.].+)?\\.pacman$`),
  },
  {
    id: "linux-targz",
    groupId: "linux",
    format: ".tar.gz",
    title: "Compressed Archive",
    arch: "x86_64",
    note: "Portable tarball archive for custom installs and scripts.",
    match: ({ pkgRe, verRe }) => new RegExp(`^${pkgRe}-${verRe}\\.tar\\.gz$`),
  },
  {
    id: "macos-arm64-dmg",
    groupId: "macos",
    format: ".dmg",
    title: "Apple Silicon Disk Image",
    arch: "arm64",
    note: "For M-series Macs — open the .dmg and drag Antigravity Toolbox into Applications.",
    recommended: true,
    match: ({ productRe, verRe }) =>
      new RegExp(`^${productRe}-${verRe}-arm64\\.dmg$`),
  },
  {
    id: "macos-x64-dmg",
    groupId: "macos",
    format: ".dmg",
    title: "Intel Disk Image",
    arch: "x64",
    note: "For Intel Macs — open the .dmg and drag Antigravity Toolbox into Applications.",
    match: ({ productRe, verRe }) =>
      new RegExp(`^${productRe}-${verRe}-x64\\.dmg$`),
  },
  {
    id: "macos-arm64-zip",
    groupId: "macos",
    format: ".zip",
    title: "Apple Silicon Application Bundle",
    arch: "arm64",
    note: "For M-series Macs — unzip and drag Antigravity Toolbox.app into Applications.",
    match: ({ productRe, verRe }) =>
      new RegExp(`^${productRe}-${verRe}-arm64-mac\\.zip$`),
  },
  {
    id: "macos-zip",
    groupId: "macos",
    format: ".zip",
    title: "Intel Application Bundle",
    arch: "x64",
    note: "For Intel Macs — unzip and drag Antigravity Toolbox.app into Applications.",
    match: ({ productRe, verRe }) =>
      new RegExp(`^${productRe}-${verRe}-mac\\.zip$`),
  },
  {
    id: "windows-nsis",
    groupId: "windows",
    format: ".exe",
    title: "Windows Setup Installer",
    arch: "x64",
    note: "Guided installer with Start Menu and Desktop shortcuts.",
    recommended: true,
    match: ({ productRe, verRe }) =>
      new RegExp(`^${productRe}-Setup-${verRe}-.+\\.exe$`),
  },
  {
    id: "windows-exe",
    groupId: "windows",
    format: ".exe",
    title: "Portable Executable",
    arch: "x64",
    note: "Zero-install executable — launch directly from anywhere.",
    match: ({ productRe, verRe }) =>
      new RegExp(`^${productRe}-Portable-${verRe}-.+\\.exe$`),
  },
  {
    id: "windows-zip",
    groupId: "windows",
    format: ".zip",
    title: "Windows Archive",
    arch: "x64",
    note: "Extracted application directory packaged as a zip archive.",
    match: ({ productRe, verRe }) =>
      new RegExp(`^${productRe}-${verRe}-win\\.zip$`),
  },
]);

export function resolvePlatformBuildScript(
  platform,
  { hostPlatform = process.platform, hasBsdtar = false, selectedPlatforms = [] } = {},
) {
  if (platform === "linux") {
    const includePacman = !selectedPlatforms.includes("pacman") && hasBsdtar;
    return includePacman ? "dist:linux:all" : "dist:linux";
  }
  if (platform === "win") {
    return hostPlatform === "win32" ? "dist:win" : "dist:win:cross";
  }
  if (platform === "mac") {
    return hostPlatform === "darwin" ? "dist:mac" : "dist:mac:zip";
  }
  return PLATFORM_BUILD_SCRIPTS[platform];
}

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
    syncFromRelease: false,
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
    } else if (arg === "--sync-from-release") {
      opts.syncFromRelease = true;
      opts.skipBuild = true;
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

function buildSlotMatchers({
  version,
  pkgName = "antigravity-toolbox",
  productName = "Antigravity Toolbox",
}) {
  const pkgRe = escapeRegExp(pkgName);
  const productRe = escapeRegExp(productName).replace(/(?:\\ | )+/g, "[ .]");
  const verRe = escapeRegExp(version);
  return RELEASE_SLOT_CATALOG.map((slot) => ({
    ...slot,
    re: slot.match({ pkgRe, productRe, verRe }),
  }));
}

function restoreDisplayFilename(filename, productName = "Antigravity Toolbox") {
  const normalizedProduct = normalizeGitHubAssetName(productName);
  if (normalizedProduct !== productName && filename.startsWith(normalizedProduct)) {
    return `${productName}${filename.slice(normalizedProduct.length)}`;
  }
  return filename;
}

function inferExtraReleaseEntry(
  filename,
  { bytes = null, size = null, url = null, productName = "Antigravity Toolbox" } = {},
) {
  const lower = filename.toLowerCase();
  let groupId = null;
  let format = path.extname(filename) || "binary";
  let title = "Desktop Package";
  let note = "Direct desktop release archive hosted on GitHub Releases.";

  if (lower.endsWith(".tar.gz")) {
    groupId = "linux";
    format = ".tar.gz";
    title = "Compressed Archive";
  } else if (lower.endsWith(".appimage")) {
    groupId = "linux";
    format = "AppImage";
    title = "Portable AppImage";
  } else if (lower.endsWith(".deb")) {
    groupId = "linux";
    format = ".deb";
    title = "Debian / Ubuntu Package";
  } else if (lower.endsWith(".rpm")) {
    groupId = "linux";
    format = ".rpm";
    title = "Fedora / RHEL Package";
  } else if (lower.endsWith(".pacman")) {
    groupId = "linux";
    format = ".pacman";
    title = "Arch Linux Package";
  } else if (lower.endsWith(".dmg")) {
    groupId = "macos";
    format = ".dmg";
    title = "macOS Disk Image";
  } else if (lower.endsWith(".pkg")) {
    groupId = "macos";
    format = ".pkg";
    title = "macOS Installer Package";
  } else if (lower.includes("mac") && lower.endsWith(".zip")) {
    groupId = "macos";
    format = ".zip";
    title = "macOS Application Bundle";
  } else if (lower.endsWith(".exe")) {
    groupId = "windows";
    format = ".exe";
    title = lower.includes("setup")
      ? "Windows Setup Installer"
      : lower.includes("portable")
        ? "Portable Executable"
        : "Windows Executable";
  } else if (lower.endsWith(".msi")) {
    groupId = "windows";
    format = ".msi";
    title = "Windows MSI Installer";
  } else if (lower.includes("win") && lower.endsWith(".zip")) {
    groupId = "windows";
    format = ".zip";
    title = "Windows Archive";
  }

  if (!groupId) return null;

  let arch = "x64";
  if (lower.includes("arm64") || lower.includes("aarch64")) {
    arch = "arm64";
  } else if (lower.includes("universal")) {
    arch = "universal";
  } else if (lower.includes("amd64")) {
    arch = "amd64";
  } else if (lower.includes("x86_64")) {
    arch = "x86_64";
  }

  const displayName = restoreDisplayFilename(filename, productName);
  const slug = displayName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return {
    groupId,
    file: {
      id: `${groupId}-extra-${slug}`,
      format,
      title,
      filename: displayName,
      arch,
      size: size || (bytes != null ? formatMiB(bytes) : "Unknown"),
      note,
      ...(url ? { url } : {}),
    },
  };
}

function formatSummaryForGroup(groupId, files) {
  if (groupId === "windows") {
    const labels = [];
    if (files.some((f) => f.id === "windows-nsis")) labels.push("Setup .exe");
    if (files.some((f) => f.id === "windows-exe")) labels.push("Portable .exe");
    for (const f of files) {
      if (f.id !== "windows-nsis" && f.id !== "windows-exe" && !labels.includes(f.format)) {
        labels.push(f.format);
      }
    }
    return labels.join(" · ");
  }

  const seen = [];
  for (const f of files) {
    if (!seen.includes(f.format)) seen.push(f.format);
  }
  return seen.join(" · ");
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
  const slotMatchers = buildSlotMatchers({ version, pkgName, productName });
  const pkgRe = escapeRegExp(pkgName);
  const productRe = escapeRegExp(productName).replace(/(?:\\ | )+/g, "[ .]");
  const verRe = escapeRegExp(version);

  const extraMatcher = new RegExp(
    `^(?:${pkgRe}|${productRe}).*${verRe}.*\\.(?:AppImage|deb|rpm|pacman|tar\\.gz|dmg|pkg|exe|msi|zip)$`,
  );

  const bySlot = {};
  const uploadMap = new Map();

  for (const ent of entries) {
    if (!ent.isFile()) continue;
    const filename = ent.name;
    if (IGNORED_SIDE_CAR_RE.test(filename)) continue;

    const fullPath = path.join(distDir, filename);
    const stat = fs.statSync(fullPath);
    let matched = false;

    for (const matcher of slotMatchers) {
      if (matcher.re.test(filename)) {
        const record = {
          slot: matcher.id,
          filename,
          path: fullPath,
          bytes: stat.size,
          size: formatMiB(stat.size),
        };
        bySlot[matcher.id] = record;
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
 * Builds showcase releaseDownloads.json strictly from executables present in the release.
 * Never retains stale cards or empty OS groups for executables absent from the release.
 */
export function buildShowcaseManifest({
  existingManifest = {},
  tag,
  releasesUrl,
  discoveredArtifacts = { bySlot: {}, uploadFiles: [] },
  uploadedAssets = [],
  version = null,
  pkgName = "antigravity-toolbox",
  productName = "Antigravity Toolbox",
}) {
  const cleanReleasesUrl = releasesUrl.replace(/\/+$/, "");
  const downloadBaseUrl = `${cleanReleasesUrl}/download/${tag}`;
  const targetVersion = version || tag.replace(/^v/, "");
  const slotMatchers = buildSlotMatchers({
    version: targetVersion,
    pkgName,
    productName,
  });

  const existingGroupsById = new Map(
    (existingManifest.groups || []).map((g) => [g.id, g]),
  );
  const existingFilesById = new Map();
  for (const g of existingManifest.groups || []) {
    for (const f of g.files || []) {
      existingFilesById.set(f.id, f);
    }
  }

  const groupBuckets = new Map(
    RELEASE_GROUP_CATALOG.map((group) => [
      group.id,
      {
        id: group.id,
        os: existingGroupsById.get(group.id)?.os || group.os,
        description:
          existingGroupsById.get(group.id)?.description || group.description,
        files: [],
      },
    ]),
  );

  const updatedSlots = [];
  const missingSlots = [];
  const unmatchedAssets = [];
  const hasRemoteAssets = Array.isArray(uploadedAssets) && uploadedAssets.length > 0;

  if (hasRemoteAssets) {
    const assetBySlot = new Map();
    const extraAssets = [];

    for (const asset of uploadedAssets) {
      if (!asset?.name || IGNORED_SIDE_CAR_RE.test(asset.name)) continue;
      const matcher = slotMatchers.find((m) => m.re.test(asset.name));
      if (matcher) {
        assetBySlot.set(matcher.id, asset);
      } else {
        extraAssets.push(asset);
      }
    }

    for (const slot of RELEASE_SLOT_CATALOG) {
      const asset = assetBySlot.get(slot.id);
      if (!asset) {
        missingSlots.push(slot.id);
        continue;
      }

      const localBuilt = discoveredArtifacts?.bySlot?.[slot.id];
      const existingFile = existingFilesById.get(slot.id);
      const displayFilename =
        localBuilt?.filename || restoreDisplayFilename(asset.name, productName);
      const size =
        asset.size != null
          ? formatMiB(asset.size)
          : localBuilt?.size || existingFile?.size || "Unknown";
      const url =
        asset.url ||
        `${downloadBaseUrl}/${encodeURIComponent(normalizeGitHubAssetName(asset.name))}`;

      const entry = {
        id: slot.id,
        format: slot.format,
        title: existingFile?.title || slot.title,
        filename: displayFilename,
        arch: existingFile?.arch || slot.arch,
        size,
        note: existingFile?.note || slot.note,
        ...(slot.recommended ? { recommended: true } : {}),
        url,
      };
      groupBuckets.get(slot.groupId).files.push(entry);
      updatedSlots.push(slot.id);
    }

    for (const asset of extraAssets) {
      const url =
        asset.url ||
        `${downloadBaseUrl}/${encodeURIComponent(normalizeGitHubAssetName(asset.name))}`;
      const inferred = inferExtraReleaseEntry(asset.name, {
        bytes: asset.size,
        url,
        productName,
      });
      if (!inferred) {
        unmatchedAssets.push(asset.name);
        continue;
      }
      groupBuckets.get(inferred.groupId).files.push(inferred.file);
      updatedSlots.push(inferred.file.id);
    }
  } else {
    for (const slot of RELEASE_SLOT_CATALOG) {
      const built = discoveredArtifacts?.bySlot?.[slot.id];
      if (!built) {
        missingSlots.push(slot.id);
        continue;
      }

      const existingFile = existingFilesById.get(slot.id);
      const ghName = normalizeGitHubAssetName(built.filename);
      const entry = {
        id: slot.id,
        format: slot.format,
        title: existingFile?.title || slot.title,
        filename: built.filename,
        arch: existingFile?.arch || slot.arch,
        size: built.size,
        note: existingFile?.note || slot.note,
        ...(slot.recommended ? { recommended: true } : {}),
        url: `${downloadBaseUrl}/${encodeURIComponent(ghName)}`,
      };
      groupBuckets.get(slot.groupId).files.push(entry);
      updatedSlots.push(slot.id);
    }

    for (const extra of discoveredArtifacts?.uploadFiles || []) {
      if (extra.slot) continue;
      const ghName = normalizeGitHubAssetName(extra.filename);
      const inferred = inferExtraReleaseEntry(extra.filename, {
        bytes: extra.bytes,
        size: extra.size,
        url: `${downloadBaseUrl}/${encodeURIComponent(ghName)}`,
        productName,
      });
      if (!inferred) {
        unmatchedAssets.push(extra.filename);
        continue;
      }
      groupBuckets.get(inferred.groupId).files.push(inferred.file);
      updatedSlots.push(inferred.file.id);
    }
  }

  const groups = [];
  for (const group of groupBuckets.values()) {
    if (group.files.length === 0) continue;
    groups.push({
      id: group.id,
      os: group.os,
      formats: formatSummaryForGroup(group.id, group.files),
      description: group.description,
      files: group.files,
    });
  }

  return {
    manifest: {
      releaseTag: tag,
      releasesUrl: cleanReleasesUrl,
      downloadBaseUrl,
      groups,
    },
    updatedSlots,
    missingSlots,
    unmatchedAssets,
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
  const targetVersion =
    options.version || (options.tag ? options.tag.replace(/^v/, "") : pkg.version);
  const tag = options.tag || `v${targetVersion}`;
  const releasesUrl = resolveReleasesUrl(pkg, options.repo);
  const repoSlug =
    options.repo ||
    releasesUrl
      .replace(/^https:\/\/github\.com\//, "")
      .replace(/\/releases$/, "");
  const pkgName = pkg.name || "antigravity-toolbox";
  const productName = pkg.productName || "Antigravity Toolbox";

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

  if ((!options.skipUpload || options.syncFromRelease) && !options.dryRun) {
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
    let hasBsdtar = false;
    if (options.platforms.includes("linux") && !options.platforms.includes("pacman")) {
      const bsdtarCheck = execFn("which", ["bsdtar"], { cwd: rootDir, quiet: true });
      hasBsdtar = bsdtarCheck.status === 0;
    }

    let clientBuilt = Boolean(options.skipClientBuild);
    for (const platform of options.platforms) {
      const scriptName = resolvePlatformBuildScript(platform, {
        hostPlatform: deps.hostPlatform || process.platform,
        hasBsdtar,
        selectedPlatforms: options.platforms,
      });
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
    pkgName,
    productName,
  });

  if (
    discovered.uploadFiles.length === 0 &&
    !options.dryRun &&
    !options.syncFromRelease
  ) {
    throw createReleaseError(
      "NO_ARTIFACTS",
      `No built artifacts found for version ${targetVersion} in ${distDir}`,
      "discover",
    );
  }

  if (!options.dryRun && !options.syncFromRelease) {
    for (const file of discovered.uploadFiles) {
      file.sha256 = sha256File(file.path);
    }
  }

  // 4. Upload to GitHub Releases (or fetch existing release assets in --sync-from-release mode)
  let releaseUrl = `${releasesUrl}/tag/${tag}`;
  let uploadedAssets = [];

  if (options.syncFromRelease && !options.dryRun) {
    log(`[release] Fetching live release assets for ${tag}...`);
    const syncView = assertCommandOk(
      execFn(
        "gh",
        ["release", "view", tag, "--repo", repoSlug, "--json", "tagName,url,assets"],
        { cwd: rootDir, quiet: true },
      ),
      "RELEASE_SYNC_FAILED",
      `Failed to fetch GitHub release ${tag}`,
      "upload",
    );
    const parsedRelease = JSON.parse(syncView.stdout);
    releaseUrl = parsedRelease.url || releaseUrl;
    uploadedAssets = Array.isArray(parsedRelease.assets) ? parsedRelease.assets : [];
    if (uploadedAssets.length === 0) {
      throw createReleaseError(
        "NO_RELEASE_ASSETS",
        `GitHub release ${tag} has no uploaded assets`,
        "upload",
      );
    }
  } else if (!options.skipUpload && !options.dryRun) {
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
  const { manifest, updatedSlots, missingSlots, unmatchedAssets } =
    buildShowcaseManifest({
      existingManifest,
      tag,
      releasesUrl,
      discoveredArtifacts: discovered,
      uploadedAssets,
      version: targetVersion,
      pkgName,
      productName,
    });

  if (missingSlots.length > 0) {
    warnings.push(
      `Catalog slots absent from ${tag} release (omitted from showcase): ${missingSlots.join(", ")}`,
    );
  }
  if (unmatchedAssets.length > 0) {
    warnings.push(
      `Release assets could not be mapped to an OS group: ${unmatchedAssets.join(", ")}`,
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
    unmatchedAssets,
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
      "--sync-from-release": "Sync showcase manifest directly from existing GitHub Release assets",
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
