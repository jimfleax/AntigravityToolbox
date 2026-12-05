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

/**
 * Resolves a path by walking up to its nearest existing ancestor and calling realpathSync.
 * Detects escaping symlinks (including dangling symlinks, cyclic symlinks, and symlinked ancestors).
 * @param {string} resolvedTarget
 * @param {string[]} canonicalRoots
 * @param {Set<string>} [visited]
 * @param {number} [depth]
 * @returns {{ exists: boolean, resolvedPath: string }}
 */
function resolveWithAncestorCheck(
  resolvedTarget,
  canonicalRoots,
  resolvedRoots = canonicalRoots,
  visited = new Set(),
  depth = 0,
) {
  if (depth > MAX_SYMLINK_DEPTH) {
    throw createHttpError(
      403,
      "PATH_TRAVERSAL",
      "Access denied: symlink resolution exceeded maximum depth",
    );
  }

  const checkRoots = Array.from(new Set([...resolvedRoots, ...canonicalRoots]));
  if (!hasPrefixMatch(resolvedTarget, checkRoots)) {
    throw createHttpError(
      403,
      "PATH_TRAVERSAL",
      "Access denied: target path resolves outside allowed directories",
    );
  }

  let current = resolvedTarget;
  const remaining = [];

  while (true) {
    let lstat;
    let lstatErr = null;
    let matchedCheckRoot = null;
    for (const root of checkRoots) {
      const prefix = root.endsWith(path.sep) ? root : root + path.sep;
      if (current === root || current.startsWith(prefix)) {
        matchedCheckRoot = root;
        try {
          lstat = fs.lstatSync(current);
        } catch (err) {
          lstatErr = err;
        }
        break;
      }
    }

    if (!matchedCheckRoot) {
      throw createHttpError(
        403,
        "PATH_TRAVERSAL",
        "Access denied: target path resolves outside allowed directories",
      );
    }

    if (lstatErr) {
      if (lstatErr.code === "ENOENT") {
        const parent = path.dirname(current);
        if (parent === current || !hasPrefixMatch(parent, checkRoots)) {
          const rootIdx = resolvedRoots.indexOf(current);
          const canonicalBase =
            rootIdx !== -1 ? canonicalRoots[rootIdx] : current;
          const combined =
            remaining.length > 0
              ? path.join(canonicalBase, ...remaining)
              : canonicalBase;
          if (!hasPrefixMatch(combined, canonicalRoots)) {
            throw createHttpError(
              403,
              "PATH_TRAVERSAL",
              "Access denied: target path resolves outside allowed directories",
            );
          }
          return { exists: false, resolvedPath: combined };
        }
        remaining.unshift(path.basename(current));
        current = parent;
        continue;
      }
      if (lstatErr.code === "ELOOP") {
        throw createHttpError(
          403,
          "PATH_TRAVERSAL",
          "Access denied: cyclic symlink detected",
        );
      }
      throw createHttpError(
        400,
        "PATH_ACCESS_ERROR",
        `Unable to access path: "${resolvedTarget}"`,
      );
    }

    try {
      const realCurrent = fs.realpathSync(current);
      const combined =
        remaining.length > 0
          ? path.join(realCurrent, ...remaining)
          : realCurrent;
      if (!hasPrefixMatch(combined, canonicalRoots)) {
        throw createHttpError(
          403,
          "PATH_TRAVERSAL",
          "Access denied: target path resolves outside allowed directories",
        );
      }
      return { exists: remaining.length === 0, resolvedPath: combined };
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
        if (visited.has(current)) {
          throw createHttpError(
            403,
            "PATH_TRAVERSAL",
            "Access denied: cyclic dangling symlink detected",
          );
        }
        const nextVisited = new Set(visited);
        nextVisited.add(current);

        // Dangling symlink: inspect link target relative to its containing directory
        let linkDest = null;
        for (const root of checkRoots) {
          const prefix = root.endsWith(path.sep) ? root : root + path.sep;
          if (current === root || current.startsWith(prefix)) {
            linkDest = fs.readlinkSync(current);
            break;
          }
        }
        if (linkDest === null) {
          throw createHttpError(
            403,
            "PATH_TRAVERSAL",
            "Access denied: symlink resolves outside allowed directories",
          );
        }

        const linkBaseDir = path.dirname(current);
        let realLinkBaseDir = linkBaseDir;
        try {
          realLinkBaseDir = fs.realpathSync(linkBaseDir);
        } catch {
          // Use lexical base if parent also unresolvable
        }
        const linkedTarget = path.resolve(realLinkBaseDir, linkDest);
        let canonicalLinked = null;
        for (const canonicalRoot of canonicalRoots) {
          const prefix = canonicalRoot.endsWith(path.sep)
            ? canonicalRoot
            : canonicalRoot + path.sep;
          if (
            linkedTarget === canonicalRoot ||
            linkedTarget.startsWith(prefix)
          ) {
            ({ resolvedPath: canonicalLinked } = resolveWithAncestorCheck(
              linkedTarget,
              canonicalRoots,
              canonicalRoots,
              nextVisited,
              depth + 1,
            ));
            break;
          }
        }
        if (canonicalLinked === null) {
          throw createHttpError(
            403,
            "PATH_TRAVERSAL",
            "Access denied: dangling symlink target escapes allowed directories",
          );
        }
        const combined =
          remaining.length > 0
            ? path.join(canonicalLinked, ...remaining)
            : canonicalLinked;
        if (!hasPrefixMatch(combined, canonicalRoots)) {
          throw createHttpError(
            403,
            "PATH_TRAVERSAL",
            "Access denied: dangling symlink target escapes allowed directories",
          );
        }
        return { exists: false, resolvedPath: combined };
      }
      throw createHttpError(
        400,
        "PATH_ACCESS_ERROR",
        `Unable to resolve path: "${resolvedTarget}"`,
      );
    }
  }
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

  const { exists, resolvedPath } = resolveWithAncestorCheck(
    resolvedTarget,
    canonicalRoots,
    resolvedRoots,
  );

  if (!exists && !allowNonExistent) {
    throw createHttpError(404, notFoundCode, notFoundMessage);
  }

  for (const canonicalRoot of canonicalRoots) {
    const prefix = canonicalRoot.endsWith(path.sep)
      ? canonicalRoot
      : canonicalRoot + path.sep;
    if (resolvedPath === canonicalRoot || resolvedPath.startsWith(prefix)) {
      return resolvedPath;
    }
  }

  throw createHttpError(
    403,
    "PATH_TRAVERSAL",
    "Access denied: target path resolves outside allowed directories",
  );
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
