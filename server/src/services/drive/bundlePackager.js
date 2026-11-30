import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import * as tar from "tar";
import { encryptFileAes256Gcm } from "../../utils/crypto.js";
import { isPathWithinRoots } from "../../utils/pathSecurity.js";

const EXCLUDED_EXTENSIONS = new Set([".db-wal", ".db-shm"]);

export function shouldExcludeFromBundle(relPosixPath) {
  const base = path.posix.basename(relPosixPath);
  for (const ext of EXCLUDED_EXTENSIONS) {
    if (base.endsWith(ext)) return true;
  }
  if (relPosixPath.startsWith("presence/") && base.endsWith(".lock")) {
    return true;
  }
  return false;
}

/**
 * Classifies a symlink without dereferencing escaping targets into archive content.
 */
export function classifySymlink(linkPath, rootDir, allowedRoots = [rootDir]) {
  const target = fs.readlinkSync(linkPath);
  const relativePath = path
    .relative(rootDir, linkPath)
    .split(path.sep)
    .join("/");
  const canonicalAllowed = allowedRoots.map((r) => {
    try {
      return fs.realpathSync(r);
    } catch {
      return path.resolve(r);
    }
  });

  let isInsideRoot;
  let warning;
  try {
    const realTarget = fs.realpathSync(linkPath);
    isInsideRoot = isPathWithinRoots(realTarget, canonicalAllowed);
  } catch {
    const parentReal = (() => {
      try {
        return fs.realpathSync(path.dirname(linkPath));
      } catch {
        return path.dirname(linkPath);
      }
    })();
    const resolvedTarget = path.resolve(parentReal, target);
    isInsideRoot = isPathWithinRoots(resolvedTarget, canonicalAllowed);
  }

  if (!isInsideRoot) {
    warning =
      "Symlink target resolves outside allowed root and was excluded from archive";
  }

  return {
    relativePath,
    target,
    isInsideRoot,
    ...(warning ? { warning } : {}),
  };
}

/**
 * Recursively collects regular files (sorted lexicographically) and symlinks inside dirPath.
 */
export function collectDirectoryEntries(dirPath, options = {}) {
  const { allowedRoots = [dirPath], excludeFn = shouldExcludeFromBundle } =
    options;
  const files = [];
  const symlinks = [];

  function walk(currentDir) {
    if (!fs.existsSync(currentDir)) return;
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      const relPosix = path
        .relative(dirPath, fullPath)
        .split(path.sep)
        .join("/");
      if (excludeFn && excludeFn(relPosix, fullPath)) {
        continue;
      }

      const lstat = fs.lstatSync(fullPath);
      if (lstat.isSymbolicLink()) {
        symlinks.push(classifySymlink(fullPath, dirPath, allowedRoots));
        continue;
      }
      if (lstat.isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (lstat.isFile()) {
        files.push({
          relativePath: relPosix,
          absPath: fullPath,
          size: lstat.size,
        });
      }
    }
  }

  walk(dirPath);
  files.sort((a, b) =>
    a.relativePath < b.relativePath
      ? -1
      : a.relativePath > b.relativePath
        ? 1
        : 0,
  );
  symlinks.sort((a, b) =>
    a.relativePath < b.relativePath
      ? -1
      : a.relativePath > b.relativePath
        ? 1
        : 0,
  );
  return { files, symlinks };
}

function stableJson(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableJson(value[k])}`).join(",")}}`;
}

function updateHashFromFile(hash, filePath) {
  const fd = fs.openSync(filePath, "r");
  try {
    const buf = Buffer.allocUnsafe(64 * 1024);
    let bytesRead;
    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(bytesRead === buf.length ? buf : buf.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Computes deterministic SHA-256 over lexicographically sorted relative POSIX paths, file bytes,
 * and canonical metadata JSON (excluding filesystem mtime).
 */
export function computeDeterministicContentSha256(
  dirPath,
  metadataObj = {},
  options = {},
) {
  const { files } =
    options.collected || collectDirectoryEntries(dirPath, options);
  const hash = crypto.createHash("sha256");
  hash.update("META\0");
  hash.update(stableJson(metadataObj));
  hash.update("\0");

  for (const file of files) {
    hash.update("FILE\0");
    hash.update(file.relativePath);
    hash.update("\0");
    updateHashFromFile(hash, file.absPath);
    hash.update("\0");
  }

  return hash.digest("hex");
}

export function prepareBundleMetadata({
  stagingDir,
  metadataObj = {},
  allowedRoots = [stagingDir],
}) {
  const collected = collectDirectoryEntries(stagingDir, { allowedRoots });
  const uncompressedBytes = collected.files.reduce((sum, f) => sum + f.size, 0);
  const contentSha256 = computeDeterministicContentSha256(
    stagingDir,
    metadataObj,
    {
      allowedRoots,
      collected,
    },
  );
  return {
    files: collected.files,
    symlinks: collected.symlinks,
    uncompressedBytes,
    contentSha256,
  };
}

/**
 * Creates a reproducible gzipped tar archive with normalized headers (mtime=0, portable).
 */
export async function createDeterministicTarGz(
  srcDir,
  destTarGzPath,
  filesList = null,
) {
  fs.mkdirSync(path.dirname(destTarGzPath), { recursive: true });
  const files =
    filesList ||
    collectDirectoryEntries(srcDir).files.map((f) => f.relativePath);
  await tar.create(
    {
      gzip: true,
      portable: true,
      mtime: new Date(0),
      noMtime: true,
      cwd: srcDir,
      file: destTarGzPath,
    },
    files,
  );
  return destTarGzPath;
}

/**
 * Packages a staging directory into a deterministic .tar.gz (or .tar.gz.enc when passphrase is set).
 */
export async function packageDirectoryBundle({
  stagingDir,
  outDir,
  baseName,
  metadataObj = {},
  passphrase = null,
  allowedRoots = [stagingDir],
  precomputed = null,
}) {
  const { files, symlinks, uncompressedBytes, contentSha256 } =
    precomputed ||
    prepareBundleMetadata({ stagingDir, metadataObj, allowedRoots });

  const tarGzPath = path.join(outDir, `${baseName}.tar.gz`);
  await createDeterministicTarGz(
    stagingDir,
    tarGzPath,
    files.map((f) => f.relativePath),
  );

  let archivePath = tarGzPath;
  let encrypted = false;
  if (passphrase) {
    const encPath = `${tarGzPath}.enc`;
    await encryptFileAes256Gcm(tarGzPath, encPath, passphrase);
    fs.rmSync(tarGzPath, { force: true });
    archivePath = encPath;
    encrypted = true;
  }

  const archiveBytes = fs.statSync(archivePath).size;
  return {
    contentSha256,
    archivePath,
    archiveBytes,
    uncompressedBytes,
    encrypted,
    symlinks,
  };
}
