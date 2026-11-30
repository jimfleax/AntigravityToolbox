import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { pipeline } from "node:stream/promises";
import * as tar from "tar";
import { decryptFileAes256Gcm } from "../../utils/crypto.js";
import { createHttpError } from "../../utils/httpError.js";
import { assertCanonicalContainment } from "../../utils/pathSecurity.js";
import { computeDeterministicContentSha256 } from "../drive/bundlePackager.js";
import { throwIfAborted } from "./restoreFsUtils.js";

const DEFAULT_MAX_UNCOMPRESSED_BYTES = 256 * 1024 * 1024;

function validateTarEntryPath(entryPath) {
  if (
    typeof entryPath !== "string" ||
    entryPath.length === 0 ||
    entryPath.includes("\0")
  ) {
    return false;
  }
  if (
    entryPath.startsWith("/") ||
    entryPath.startsWith("\\") ||
    /^[A-Za-z]:/.test(entryPath)
  ) {
    return false;
  }
  const segments = entryPath.split(/[\\/]/);
  if (segments.some((seg) => seg === "..")) {
    return false;
  }
  return true;
}

async function auditTarGzArchive(tarGzPath, maxUncompressedBytes) {
  let headerTotalBytes = 0;

  // 1. Pre-extraction header & entry-type audit (defeats tar v8 #stripAbsolutePath silent normalization)
  await tar.list({
    file: tarGzPath,
    strict: true,
    onentry: (entry) => {
      const entryPath = entry.path;
      if (!validateTarEntryPath(entryPath)) {
        throw createHttpError(
          400,
          "ZIP_SLIP_REJECTED",
          `Rejected unsafe archive entry path: "${entryPath}"`,
        );
      }
      if (entry.type !== "File" && entry.type !== "Directory") {
        throw createHttpError(
          400,
          "ZIP_SLIP_REJECTED",
          `Rejected non-regular archive entry "${entryPath}" of type "${entry.type}"`,
        );
      }
      headerTotalBytes += Number(entry.size || 0);
      if (headerTotalBytes > maxUncompressedBytes) {
        throw createHttpError(
          400,
          "ZIP_BOMB_REJECTED",
          `Archive uncompressed size exceeds safety limit (${maxUncompressedBytes} bytes)`,
        );
      }
    },
  });

  // 2. Streaming gunzip byte-count guard (defeats spoofed tar header sizes)
  let actualUncompressedBytes = 0;
  const gunzip = zlib.createGunzip();
  const readStream = fs.createReadStream(tarGzPath);
  await new Promise((resolve, reject) => {
    let settled = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      readStream.destroy();
      gunzip.destroy();
      reject(err);
    };

    readStream.on("error", fail);
    gunzip.on("error", fail);
    gunzip.on("data", (chunk) => {
      actualUncompressedBytes += chunk.length;
      if (actualUncompressedBytes > maxUncompressedBytes) {
        fail(
          createHttpError(
            400,
            "ZIP_BOMB_REJECTED",
            `Decompressed archive stream exceeded safety limit (${maxUncompressedBytes} bytes)`,
          ),
        );
      }
    });
    gunzip.on("end", () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    });

    readStream.pipe(gunzip);
  });
}

function readBundleMetadataObj(extractDir, entityType) {
  const fileName =
    entityType === "artifact"
      ? "artifact_meta.json"
      : entityType === "skill"
        ? "skill_meta.json"
        : "meta.json";
  const metaPath = assertCanonicalContainment(path.join(extractDir, fileName), [
    extractDir,
  ]);
  return JSON.parse(fs.readFileSync(metaPath, "utf8"));
}

function verifyExtractedTreeContainment(extractDir) {
  const walk = (dir) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      assertCanonicalContainment(fullPath, [extractDir]);
      const lstat = fs.lstatSync(fullPath);
      if (lstat.isSymbolicLink()) {
        throw createHttpError(
          400,
          "ZIP_SLIP_REJECTED",
          `Unexpected symlink in extracted bundle: "${entry.name}"`,
        );
      }
      if (lstat.isDirectory()) {
        walk(fullPath);
      }
    }
  };
  walk(extractDir);
}

/**
 * Stage 2: Downloads a Drive bundle, verifies size/decryption/tar-safety/content-SHA-256, and extracts to staging.
 */
export async function downloadAndVerifyBundle({
  ownerId,
  item,
  driveAdapter,
  workDir,
  passphrase = null,
  maxUncompressedBytes = null,
  signal,
}) {
  throwIfAborted(signal);
  fs.mkdirSync(workDir, { recursive: true });

  const downloadedPath = path.join(
    workDir,
    item.encrypted ? "bundle.tar.gz.enc" : "bundle.tar.gz",
  );
  const stream = await driveAdapter.downloadStream(ownerId, item.driveFileId);
  await pipeline(stream, fs.createWriteStream(downloadedPath));
  throwIfAborted(signal);

  const downloadedSize = fs.statSync(downloadedPath).size;
  if (
    item.archiveBytes !== undefined &&
    item.archiveBytes !== null &&
    downloadedSize !== Number(item.archiveBytes)
  ) {
    throw createHttpError(
      400,
      "CHECKSUM_MISMATCH",
      `Downloaded bundle size mismatch for ${item.entityKey}: expected ${item.archiveBytes}, got ${downloadedSize}`,
    );
  }

  let tarGzPath = downloadedPath;
  if (item.encrypted) {
    if (!passphrase) {
      throw createHttpError(
        400,
        "PASSPHRASE_REQUIRED",
        "Passphrase is required to decrypt bundle",
      );
    }
    const decryptedPath = path.join(workDir, "bundle.tar.gz");
    try {
      await decryptFileAes256Gcm(downloadedPath, decryptedPath, passphrase);
    } catch (err) {
      if (err?.code === "CRYPTO_DECRYPT_ERROR") {
        throw createHttpError(
          400,
          "DECRYPTION_FAILED",
          `Failed to decrypt bundle for ${item.entityKey}: invalid passphrase or tampered ciphertext`,
        );
      }
      throw err;
    }
    tarGzPath = decryptedPath;
  }

  const effectiveCap =
    maxUncompressedBytes !== null
      ? Number(maxUncompressedBytes)
      : Math.max(
          (Number(item.uncompressedBytes) || 0) * 2 + 1024 * 1024,
          DEFAULT_MAX_UNCOMPRESSED_BYTES,
        );

  await auditTarGzArchive(tarGzPath, effectiveCap);
  throwIfAborted(signal);

  const extractDir = path.join(workDir, "extracted");
  fs.mkdirSync(extractDir, { recursive: true });
  await tar.extract({
    file: tarGzPath,
    cwd: extractDir,
    preservePaths: false,
    strict: true,
  });

  verifyExtractedTreeContainment(extractDir);

  const metaObj = readBundleMetadataObj(extractDir, item.entityType);
  const actualSha256 = computeDeterministicContentSha256(extractDir, metaObj);
  if (
    !item.contentSha256 ||
    typeof item.contentSha256 !== "string" ||
    actualSha256 !== item.contentSha256
  ) {
    throw createHttpError(
      400,
      "CHECKSUM_MISMATCH",
      `Content SHA-256 mismatch for ${item.entityKey}: expected ${item.contentSha256 || "<missing>"}, got ${actualSha256}`,
    );
  }

  return {
    extractDir,
    metaObj,
    contentSha256: actualSha256,
  };
}
