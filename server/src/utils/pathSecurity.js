import fs from "node:fs";
import path from "node:path";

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
    throw createPathError(
      400,
      "INVALID_CONVERSATION_ID",
      "Invalid conversation ID format",
    );
  }
  return id;
}

/**
 * Creates a structured HTTP error with status and code.
 * @param {number} status
 * @param {string} code
 * @param {string} message
 * @returns {Error}
 */
function createPathError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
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
  const resolvedTarget = path.resolve(targetPath);
  return roots.some((root) => {
    if (!root || typeof root !== "string") return false;
    const resolvedRoot = path.resolve(root);
    const rel = path.relative(resolvedRoot, resolvedTarget);
    return (
      rel === "" ||
      (rel !== ".." &&
        !rel.startsWith(".." + path.sep) &&
        !path.isAbsolute(rel))
    );
  });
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
  visited = new Set(),
  depth = 0,
) {
  if (depth > MAX_SYMLINK_DEPTH) {
    throw createPathError(
      403,
      "PATH_TRAVERSAL",
      "Access denied: symlink resolution exceeded maximum depth",
    );
  }

  let current = resolvedTarget;
  const remaining = [];

  while (true) {
    let lstat;
    try {
      lstat = fs.lstatSync(current);
    } catch (err) {
      if (err && err.code === "ENOENT") {
        const parent = path.dirname(current);
        if (parent === current) {
          return { exists: false, resolvedPath: resolvedTarget };
        }
        remaining.unshift(path.basename(current));
        current = parent;
        continue;
      }
      if (err && err.code === "ELOOP") {
        throw createPathError(
          403,
          "PATH_TRAVERSAL",
          "Access denied: cyclic symlink detected",
        );
      }
      throw createPathError(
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
      if (!isPathWithinRoots(combined, canonicalRoots)) {
        throw createPathError(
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
        throw createPathError(
          403,
          "PATH_TRAVERSAL",
          "Access denied: cyclic symlink detected",
        );
      }
      if (err && err.code === "ENOENT" && lstat.isSymbolicLink()) {
        if (visited.has(current)) {
          throw createPathError(
            403,
            "PATH_TRAVERSAL",
            "Access denied: cyclic dangling symlink detected",
          );
        }
        const nextVisited = new Set(visited);
        nextVisited.add(current);

        // Dangling symlink: inspect link target relative to its containing directory
        const linkDest = fs.readlinkSync(current);
        const linkBaseDir = path.dirname(current);
        let realLinkBaseDir = linkBaseDir;
        try {
          realLinkBaseDir = fs.realpathSync(linkBaseDir);
        } catch {
          // Use lexical base if parent also unresolvable
        }
        const linkedTarget = path.resolve(realLinkBaseDir, linkDest);
        const { resolvedPath: canonicalLinked } = resolveWithAncestorCheck(
          linkedTarget,
          canonicalRoots,
          nextVisited,
          depth + 1,
        );
        const combined =
          remaining.length > 0
            ? path.join(canonicalLinked, ...remaining)
            : canonicalLinked;
        if (!isPathWithinRoots(combined, canonicalRoots)) {
          throw createPathError(
            403,
            "PATH_TRAVERSAL",
            "Access denied: dangling symlink target escapes allowed directories",
          );
        }
        return { exists: false, resolvedPath: combined };
      }
      throw createPathError(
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
 * @param {string|null} [options.lexicalErrorCode='FORBIDDEN_PATH']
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
    throw createPathError(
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

  const resolvedRoots = (allowedRoots || [])
    .filter(Boolean)
    .map((r) => path.resolve(r));
  const canonicalRoots = resolvedRoots.map((r) =>
    canonicalizePathWithAncestors(r),
  );

  const resolvedTarget = path.resolve(targetPath.trim());

  if (
    lexicalErrorCode &&
    !isPathWithinRoots(resolvedTarget, resolvedRoots) &&
    !isPathWithinRoots(resolvedTarget, canonicalRoots)
  ) {
    throw createPathError(403, lexicalErrorCode, lexicalErrorMessage);
  }

  const { exists, resolvedPath } = resolveWithAncestorCheck(
    resolvedTarget,
    canonicalRoots,
  );

  if (!exists && !allowNonExistent) {
    throw createPathError(404, notFoundCode, notFoundMessage);
  }

  return resolvedPath;
}
