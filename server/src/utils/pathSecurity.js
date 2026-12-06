import fs from "node:fs";
import path from "node:path";
import { createHttpError } from "./httpError.js";

export const CONVERSATION_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const MAX_SYMLINK_DEPTH = 40;

/**
 * Validates conversation ID format to prevent path traversal and malformed lookups.
 * @param {unknown} id
 * @returns {boolean}
 */
export function isValidConversationId(id) {
  return typeof id === "string" && CONVERSATION_ID_REGEX.test(id);
}

/**
 * Asserts that conversationId matches CONVERSATION_ID_REGEX, throwing 400 INVALID_CONVERSATION_ID otherwise.
 * @param {unknown} id
 * @returns {string}
 */
export function assertValidConversationId(id) {
  if (!isValidConversationId(id)) {
    throw createHttpError(
      400,
      "INVALID_CONVERSATION_ID",
      "Invalid conversation ID format",
    );
  }
  return id;
}

/**
 * Checks whether targetPath is lexically equal to or inside rootDir using a separator-bounded prefix check.
 * @param {string} targetPath
 * @param {string} rootDir
 * @returns {boolean}
 */
export function isWithinResolvedRoot(targetPath, rootDir) {
  if (
    !targetPath ||
    typeof targetPath !== "string" ||
    !rootDir ||
    typeof rootDir !== "string"
  ) {
    return false;
  }
  const resolvedTarget = path.resolve(targetPath);
  const resolvedRoot = path.resolve(rootDir);
  const prefix = resolvedRoot.endsWith(path.sep)
    ? resolvedRoot
    : resolvedRoot + path.sep;
  return resolvedTarget === resolvedRoot || resolvedTarget.startsWith(prefix);
}

/**
 * Checks whether targetPath is lexically equal to or inside at least one root.
 * @param {string} targetPath
 * @param {string[]} roots
 * @returns {boolean}
 */
export function isPathWithinRoots(targetPath, roots = []) {
  if (
    !targetPath ||
    typeof targetPath !== "string" ||
    !Array.isArray(roots) ||
    roots.length === 0
  ) {
    return false;
  }
  return roots.some((root) => isWithinResolvedRoot(targetPath, root));
}

function hasPrefixMatch(target, roots) {
  for (const root of roots) {
    const prefix = root.endsWith(path.sep) ? root : root + path.sep;
    if (target === root || target.startsWith(prefix)) {
      return true;
    }
  }
  return false;
}

/**
 * Canonicalizes a path by resolving the nearest existing ancestor via realpathSync
 * and re-attaching any trailing non-existent segments.
 * @param {string} targetPath
 * @returns {string}
 */
function canonicalizePathWithAncestors(targetPath) {
  let current = path.resolve(targetPath);
  const remaining = [];

  while (true) {
    try {
      const realCurrent = fs.realpathSync(current);
      return remaining.length > 0
        ? path.join(realCurrent, ...remaining)
        : realCurrent;
    } catch (err) {
      if (err && err.code === "ENOENT") {
        const parent = path.dirname(current);
        if (parent === current) {
          return remaining.length > 0
            ? path.join(current, ...remaining)
            : current;
        }
        remaining.unshift(path.basename(current));
        current = parent;
        continue;
      }
      return path.resolve(targetPath);
    }
  }
}

function assertWithinCanonicalRoots(candidatePath, canonicalRoots) {
  if (!hasPrefixMatch(candidatePath, canonicalRoots)) {
    throw createHttpError(
      403,
      "PATH_TRAVERSAL",
      "Access denied: target path resolves outside allowed directories",
    );
  }
  return candidatePath;
}

function isSafeSegment(seg) {
  return (
    typeof seg === "string" &&
    seg.length > 0 &&
    seg !== "." &&
    seg !== ".." &&
    !seg.includes("/") &&
    !seg.includes("\\") &&
    !seg.includes("\0")
  );
}

/**
 * Finds the most specific matching root pair for targetPath among resolvedRoots and canonicalRoots.
 * @param {string} targetPath
 * @param {string[]} resolvedRoots
 * @param {string[]} canonicalRoots
 * @returns {{ canonicalRoot: string, segments: string[] } | null}
 */
function findBestMatchingRoot(targetPath, resolvedRoots, canonicalRoots) {
  let bestMatch = null;
  let bestLen = -1;

  for (let i = 0; i < resolvedRoots.length; i += 1) {
    const candidates = [resolvedRoots[i], canonicalRoots[i]];
    for (const root of candidates) {
      if (!root) continue;
      const prefix = root.endsWith(path.sep) ? root : root + path.sep;
      if (targetPath === root || targetPath.startsWith(prefix)) {
        if (root.length > bestLen) {
          bestLen = root.length;
          const rel = path.relative(root, targetPath);
          const segments = rel ? rel.split(path.sep).filter(Boolean) : [];
          bestMatch = { canonicalRoot: canonicalRoots[i], segments };
        }
      }
    }
  }

  if (bestMatch) {
    for (const seg of bestMatch.segments) {
      if (!isSafeSegment(seg)) {
        throw createHttpError(
          403,
          "FORBIDDEN_PATH",
          "Access denied: unsafe path segment",
        );
      }
    }
  }

  return bestMatch;
}

/**
 * Resolves a dangling symlink entry safely relative to its canonical parent directory.
 * @param {string} candidate
 * @param {string} parentCanonicalDir
 * @param {string[]} resolvedRoots
 * @param {string[]} canonicalRoots
 * @param {Set<string>} visited
 * @param {number} depth
 * @param {string} errorTargetLabel
 * @returns {{ exists: false, resolvedPath: string }}
 */
function inspectDanglingSymlink(
  candidate,
  parentCanonicalDir,
  resolvedRoots,
  canonicalRoots,
  visited,
  depth,
  errorTargetLabel,
) {
  if (visited.has(candidate)) {
    throw createHttpError(
      403,
      "PATH_TRAVERSAL",
      "Access denied: cyclic dangling symlink detected",
    );
  }
  const nextVisited = new Set(visited);
  nextVisited.add(candidate);

  const linkDest = fs.readlinkSync(candidate);
  const linkedTarget = path.resolve(parentCanonicalDir, linkDest);
  const rootMatch = findBestMatchingRoot(
    linkedTarget,
    resolvedRoots,
    canonicalRoots,
  );
  if (!rootMatch) {
    throw createHttpError(
      403,
      "PATH_TRAVERSAL",
      "Access denied: dangling symlink target escapes allowed directories",
    );
  }

  const { resolvedPath: canonicalLinked } = resolveDownwardFromRoots(
    linkedTarget,
    resolvedRoots,
    canonicalRoots,
    nextVisited,
    depth + 1,
    errorTargetLabel,
  );
  return { exists: false, resolvedPath: canonicalLinked };
}

/**
 * Inspects a single untainted candidate path (canonical root or readdir-matched child)
 * and resolves symlinks (including dangling and cyclic symlinks) within canonicalRoots.
 * @param {string} candidate
 * @param {string} parentCanonicalDir
 * @param {string[]} resolvedRoots
 * @param {string[]} canonicalRoots
 * @param {Set<string>} visited
 * @param {number} depth
 * @param {string} errorTargetLabel
 * @returns {{ exists: boolean, resolvedPath: string }}
 */
function resolveCanonicalCandidate(
  candidate,
  parentCanonicalDir,
  resolvedRoots,
  canonicalRoots,
  visited,
  depth,
  errorTargetLabel,
) {
  let lstat;
  try {
    lstat = fs.lstatSync(candidate);
  } catch (err) {
    if (err && err.code === "ENOENT") {
      return { exists: false, resolvedPath: candidate };
    }
    if (err && err.code === "ELOOP") {
      throw createHttpError(
        403,
        "PATH_TRAVERSAL",
        "Access denied: cyclic symlink detected",
      );
    }
    throw createHttpError(
      400,
      "PATH_ACCESS_ERROR",
      `Unable to access path: "${errorTargetLabel}"`,
    );
  }

  if (lstat.isSymbolicLink() && visited.has(candidate)) {
    throw createHttpError(
      403,
      "PATH_TRAVERSAL",
      "Access denied: cyclic dangling symlink detected",
    );
  }

  try {
    const realCandidate = fs.realpathSync(candidate);
    if (!hasPrefixMatch(realCandidate, canonicalRoots)) {
      throw createHttpError(
        403,
        "PATH_TRAVERSAL",
        "Access denied: target path resolves outside allowed directories",
      );
    }
    return { exists: true, resolvedPath: realCandidate };
  } catch (err) {
    if (err && err.code === "PATH_TRAVERSAL") {
      throw err;
    }
    if (err && err.code === "ELOOP") {
      throw createHttpError(
        403,
        "PATH_TRAVERSAL",
        "Access denied: cyclic symlink detected",
      );
    }
    if (err && err.code === "ENOENT" && lstat.isSymbolicLink()) {
      return inspectDanglingSymlink(
        candidate,
        parentCanonicalDir,
        resolvedRoots,
        canonicalRoots,
        visited,
        depth,
        errorTargetLabel,
      );
    }
    throw createHttpError(
      400,
      "PATH_ACCESS_ERROR",
      `Unable to resolve path: "${errorTargetLabel}"`,
    );
  }
}

/**
 * Resolves a path downward from canonicalized allowedRoots using fs.readdirSync + exact entry
 * matching so all fs.lstatSync / fs.readlinkSync / fs.realpathSync calls operate on
 * canonical-root-derived directory entries rather than user-supplied path strings.
 * @param {string} resolvedTarget
 * @param {string[]} resolvedRoots
 * @param {string[]} canonicalRoots
 * @param {Set<string>} [visited]
 * @param {number} [depth]
 * @param {string} [errorTargetLabel]
 * @returns {{ exists: boolean, resolvedPath: string }}
 */
function resolveDownwardFromRoots(
  resolvedTarget,
  resolvedRoots,
  canonicalRoots,
  visited = new Set(),
  depth = 0,
  errorTargetLabel = resolvedTarget,
) {
  if (depth > MAX_SYMLINK_DEPTH) {
    throw createHttpError(
      403,
      "PATH_TRAVERSAL",
      "Access denied: symlink resolution exceeded maximum depth",
    );
  }

  const rootMatch = findBestMatchingRoot(
    resolvedTarget,
    resolvedRoots,
    canonicalRoots,
  );
  if (!rootMatch) {
    throw createHttpError(
      403,
      "PATH_TRAVERSAL",
      "Access denied: target path resolves outside allowed directories",
    );
  }

  const { canonicalRoot, segments } = rootMatch;
  if (segments.length === 0) {
    const resolvedRoot = resolveCanonicalCandidate(
      canonicalRoot,
      path.dirname(canonicalRoot),
      resolvedRoots,
      canonicalRoots,
      visited,
      depth,
      errorTargetLabel,
    );
    assertWithinCanonicalRoots(resolvedRoot.resolvedPath, canonicalRoots);
    return resolvedRoot;
  }

  let cursor = canonicalRoot;

  for (let i = 0; i < segments.length; i += 1) {
    let entries;
    try {
      entries = fs.readdirSync(cursor);
    } catch (err) {
      if (err && err.code === "ENOENT") {
        // Distinguish non-existent directory from a dangling symlink at cursor
        const baseResult = resolveCanonicalCandidate(
          cursor,
          path.dirname(cursor),
          resolvedRoots,
          canonicalRoots,
          visited,
          depth,
          errorTargetLabel,
        );
        const combined = path.join(baseResult.resolvedPath, ...segments.slice(i));
        return {
          exists: false,
          resolvedPath: assertWithinCanonicalRoots(combined, canonicalRoots),
        };
      }
      if (err && err.code === "ELOOP") {
        throw createHttpError(
          403,
          "PATH_TRAVERSAL",
          "Access denied: cyclic symlink detected",
        );
      }
      throw createHttpError(
        400,
        "PATH_ACCESS_ERROR",
        `Unable to access path: "${errorTargetLabel}"`,
      );
    }

    const seg = segments[i];
    const matched = entries.find((entry) => entry === seg);
    if (!matched) {
      const combined = path.join(cursor, ...segments.slice(i));
      return {
        exists: false,
        resolvedPath: assertWithinCanonicalRoots(combined, canonicalRoots),
      };
    }

    const candidate = path.join(cursor, matched);
    const resolved = resolveCanonicalCandidate(
      candidate,
      cursor,
      resolvedRoots,
      canonicalRoots,
      visited,
      depth,
      errorTargetLabel,
    );
    if (!resolved.exists) {
      const remaining = segments.slice(i + 1);
      const combined =
        remaining.length > 0
          ? path.join(resolved.resolvedPath, ...remaining)
          : resolved.resolvedPath;
      return {
        exists: false,
        resolvedPath: assertWithinCanonicalRoots(combined, canonicalRoots),
      };
    }
    cursor = resolved.resolvedPath;
  }

  return {
    exists: true,
    resolvedPath: assertWithinCanonicalRoots(cursor, canonicalRoots),
  };
}

/**
 * Enforces lexical and canonical (realpathSync) containment of targetPath inside allowedRoots.
 * Rejects symlink escapes (including dangling symlinks and symlinked ancestors) with 403 PATH_TRAVERSAL.
 *
 * @param {string} targetPath
 * @param {string[]} allowedRoots
 * @param {object} [options]
 * @param {boolean} [options.allowNonExistent=false]
 * @param {string} [options.lexicalErrorCode='FORBIDDEN_PATH']
 * @param {string} [options.lexicalErrorMessage]
 * @param {string} [options.notFoundCode='NOT_FOUND']
 * @param {string} [options.notFoundMessage]
 * @returns {string} Canonical resolved path
 */
export function assertCanonicalContainment(
  targetPath,
  allowedRoots = [],
  options = {},
) {
  if (
    !targetPath ||
    typeof targetPath !== "string" ||
    !targetPath.trim() ||
    targetPath.includes("\0")
  ) {
    throw createHttpError(
      400,
      "INVALID_PATH",
      "Path is required and must be a valid non-empty string",
    );
  }

  const {
    allowNonExistent = false,
    lexicalErrorCode = "FORBIDDEN_PATH",
    lexicalErrorMessage = `Access denied: path "${targetPath}" is outside allowed directories`,
    notFoundCode = "NOT_FOUND",
    notFoundMessage = `Path not found: "${targetPath}"`,
  } = options;
  const effectiveLexicalCode = lexicalErrorCode || "FORBIDDEN_PATH";

  const resolvedRoots = (allowedRoots || [])
    .filter(Boolean)
    .map((r) => path.resolve(r));
  const canonicalRoots = resolvedRoots.map((r) =>
    canonicalizePathWithAncestors(r),
  );

  if (canonicalRoots.length === 0) {
    throw createHttpError(403, effectiveLexicalCode, lexicalErrorMessage);
  }

  const resolvedTarget = path.resolve(targetPath.trim());

  if (
    !hasPrefixMatch(resolvedTarget, resolvedRoots) &&
    !hasPrefixMatch(resolvedTarget, canonicalRoots)
  ) {
    throw createHttpError(403, effectiveLexicalCode, lexicalErrorMessage);
  }

  const { exists, resolvedPath } = resolveDownwardFromRoots(
    resolvedTarget,
    resolvedRoots,
    canonicalRoots,
  );

  if (!exists && !allowNonExistent) {
    throw createHttpError(404, notFoundCode, notFoundMessage);
  }

  return assertWithinCanonicalRoots(resolvedPath, canonicalRoots);
}

/**
 * Resolves a single-segment entry inside baseDir via fs.readdirSync enumeration
 * and canonical containment verification.
 *
 * @param {string} baseDir
 * @param {string} entryName
 * @returns {string|null} Canonical path if entry exists and is contained; null if directory or entry is absent.
 */
export function resolveExistingEntryInDir(baseDir, entryName) {
  if (
    !baseDir ||
    typeof baseDir !== "string" ||
    !baseDir.trim() ||
    baseDir.includes("\0")
  ) {
    throw createHttpError(
      400,
      "INVALID_PATH",
      "Base directory must be a valid non-empty string",
    );
  }
  if (
    !entryName ||
    typeof entryName !== "string" ||
    entryName.includes("\0")
  ) {
    throw createHttpError(
      400,
      "INVALID_PATH",
      "Entry name must be a valid non-empty string",
    );
  }
  if (
    entryName === "." ||
    entryName === ".." ||
    entryName.includes("/") ||
    entryName.includes("\\")
  ) {
    throw createHttpError(
      403,
      "FORBIDDEN_PATH",
      "Access denied: entry name must be a single safe path segment",
    );
  }

  const resolvedBase = path.resolve(baseDir);
  let entries;
  try {
    entries = fs.readdirSync(resolvedBase);
  } catch (err) {
    if (err && (err.code === "ENOENT" || err.code === "ENOTDIR")) {
      return null;
    }
    throw createHttpError(
      400,
      "PATH_ACCESS_ERROR",
      `Unable to read directory: "${resolvedBase}"`,
    );
  }

  const matched = entries.find((entry) => entry === entryName);
  if (!matched) {
    return null;
  }

  const candidatePath = path.join(resolvedBase, matched);
  try {
    return assertCanonicalContainment(candidatePath, [resolvedBase], {
      notFoundCode: "NOT_FOUND",
    });
  } catch (err) {
    if (err && err.code === "NOT_FOUND") {
      return null;
    }
    throw err;
  }
}
