import fs from "node:fs";
import path from "node:path";
import { createHttpError } from "../../utils/httpError.js";
import {
  assertCanonicalContainment,
  assertValidConversationId,
} from "../../utils/pathSecurity.js";

/**
 * Throws an AbortError if the provided AbortSignal is aborted.
 */
export function throwIfAborted(signal) {
  if (signal?.aborted) {
    throw Object.assign(new Error("Aborted"), { name: "AbortError" });
  }
}

/**
 * Validates that a skill slug is a safe non-empty single path segment (never '.', '..', or containing separators).
 */
export function assertValidSkillSlug(slug) {
  if (
    typeof slug !== "string" ||
    !slug.trim() ||
    slug === "." ||
    slug === ".." ||
    slug.includes("/") ||
    slug.includes("\\") ||
    slug.includes("\0")
  ) {
    throw createHttpError(
      400,
      "INVALID_PATH",
      `Invalid skill slug: "${String(slug)}"`,
    );
  }
  return slug;
}

/**
 * Resolves and validates an artifact's brain dir and target file path with canonical containment BEFORE any mkdir/write/read.
 */
export function resolveSafeArtifactTarget({
  conversationId,
  appDataDir,
  relativePath,
  paths,
  resolveBrainDirPathFn,
  rootDir,
}) {
  assertValidConversationId(conversationId);
  if (
    typeof relativePath !== "string" ||
    !relativePath.trim() ||
    relativePath.includes("\0")
  ) {
    throw createHttpError(
      400,
      "INVALID_PATH",
      "Artifact relativePath must be a valid non-empty string",
    );
  }
  const brainRoot =
    appDataDir === "antigravity" ? paths.ide.brainDir : paths.cli.brainDir;
  const rawBrainDir = resolveBrainDirPathFn(
    conversationId,
    appDataDir,
    rootDir,
  );
  const safeBrainDir = assertCanonicalContainment(rawBrainDir, [brainRoot], {
    allowNonExistent: true,
  });
  const safeTargetFile = assertCanonicalContainment(
    path.join(safeBrainDir, relativePath),
    [safeBrainDir],
    {
      allowNonExistent: true,
    },
  );
  return { safeBrainDir, safeTargetFile };
}

/**
 * Resolves and validates a skill's target directory inside its allowed skill root.
 */
export function resolveSafeSkillDir(slug, rootDirEntry) {
  assertValidSkillSlug(slug);
  return assertCanonicalContainment(
    path.join(rootDirEntry.dir, slug),
    [rootDirEntry.dir],
    {
      allowNonExistent: true,
    },
  );
}

/**
 * Recursively copies regular files and directories from srcDir to destDir, skipping symlinks.
 */
export function copyDirWithoutSymlinks(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    const lstat = fs.lstatSync(srcPath);
    if (lstat.isSymbolicLink()) continue;
    if (lstat.isDirectory()) {
      copyDirWithoutSymlinks(srcPath, destPath);
    } else if (lstat.isFile()) {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.copyFileSync(srcPath, destPath);
    }
  }
}
