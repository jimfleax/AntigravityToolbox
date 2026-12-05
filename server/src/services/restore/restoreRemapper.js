import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createHttpError } from "../../utils/httpError.js";
import {
  loadProjectsMap,
  normalizeWorkspaceUri,
  parseWorkspaceUris,
} from "../projectService.js";

function stripTrailingSlash(p) {
  if (typeof p !== "string") return "";
  const trimmed = p.trim();
  if (trimmed.length > 1 && (trimmed.endsWith("/") || trimmed.endsWith("\\"))) {
    return trimmed.slice(0, -1);
  }
  return trimmed;
}

function hasParentTraversal(p) {
  return p.split(/[\\/]/).some((seg) => seg === "..");
}

/**
 * Validates user-supplied pathRemaps array, rejecting relative targets, null bytes, and '..' segments.
 * @param {unknown} pathRemaps
 * @returns {Array<{ fromPrefix: string, toPrefix: string }>}
 */
export function validatePathRemaps(pathRemaps) {
  if (pathRemaps === undefined) {
    return [];
  }
  if (!Array.isArray(pathRemaps) || pathRemaps.length > 500) {
    throw createHttpError(
      400,
      "VALIDATION_ERROR",
      "pathRemaps must be an array of at most 500 remap rules",
    );
  }

  const normalized = [];
  for (let i = 0; i < pathRemaps.length; i += 1) {
    const entry = pathRemaps[i];
    if (!entry || typeof entry !== "object") {
      throw createHttpError(
        400,
        "VALIDATION_ERROR",
        `pathRemaps[${i}] must be an object`,
      );
    }
    const { fromPrefix, toPrefix } = entry;
    if (
      typeof fromPrefix !== "string" ||
      typeof toPrefix !== "string" ||
      !fromPrefix.trim() ||
      !toPrefix.trim() ||
      fromPrefix.includes("\0") ||
      toPrefix.includes("\0")
    ) {
      throw createHttpError(
        400,
        "VALIDATION_ERROR",
        `pathRemaps[${i}] must have non-empty fromPrefix and toPrefix`,
      );
    }
    if (hasParentTraversal(fromPrefix) || hasParentTraversal(toPrefix)) {
      throw createHttpError(
        400,
        "VALIDATION_ERROR",
        `pathRemaps[${i}] must not contain '..' segments`,
      );
    }
    const cleanTo = stripTrailingSlash(toPrefix);
    if (!path.isAbsolute(cleanTo) && !path.posix.isAbsolute(cleanTo)) {
      throw createHttpError(
        400,
        "VALIDATION_ERROR",
        `pathRemaps[${i}].toPrefix must be an absolute path`,
      );
    }
    normalized.push({
      fromPrefix: stripTrailingSlash(fromPrefix),
      toPrefix: cleanTo,
    });
  }
  return normalized;
}

/**
 * Applies longest-prefix segment-boundary remapping to a single filesystem path.
 * @param {string} targetPath
 * @param {Array<{ fromPrefix: string, toPrefix: string }>} pathRemaps
 * @returns {string}
 */
export function remapPath(targetPath, pathRemaps = []) {
  if (
    !targetPath ||
    typeof targetPath !== "string" ||
    !Array.isArray(pathRemaps) ||
    pathRemaps.length === 0
  ) {
    return targetPath;
  }
  const sorted = [...pathRemaps].sort(
    (a, b) => b.fromPrefix.length - a.fromPrefix.length,
  );
  for (const { fromPrefix, toPrefix } of sorted) {
    if (!fromPrefix) continue;
    if (targetPath === fromPrefix) {
      return toPrefix;
    }
    const fromSep = fromPrefix.includes("\\") ? "\\" : "/";
    const boundary =
      fromPrefix === "/" || fromPrefix === "\\"
        ? fromPrefix
        : `${fromPrefix}${fromSep}`;
    if (targetPath.startsWith(boundary)) {
      const rest = targetPath.slice(fromPrefix.length);
      const isWinTarget =
        /^[A-Za-z]:(?:[\\/]|$)|^\\\\/.test(toPrefix) ||
        toPrefix.includes("\\");
      const normalizedRest = isWinTarget
        ? rest.replaceAll("/", "\\")
        : toPrefix.startsWith("/")
          ? rest.replaceAll("\\", "/")
          : rest;
      return `${toPrefix}${normalizedRest}`;
    }
  }
  return targetPath;
}

/**
 * Remaps workspace_uris JSON string or array, preserving file:// URI encoding.
 * @param {string | string[]} rawUris
 * @param {Array<{ fromPrefix: string, toPrefix: string }>} pathRemaps
 * @returns {{ workspaceUrisJson: string, workspacePaths: string[] }}
 */
export function remapWorkspaceUris(rawUris, pathRemaps = []) {
  let list = [];
  if (Array.isArray(rawUris)) {
    list = rawUris;
  } else if (typeof rawUris === "string" && rawUris.trim()) {
    try {
      const parsed = JSON.parse(rawUris);
      list = Array.isArray(parsed) ? parsed : [rawUris];
    } catch {
      list = [rawUris];
    }
  }

  const remappedUris = [];
  const workspacePaths = [];

  for (const item of list) {
    if (typeof item !== "string" || !item.trim()) continue;
    const isFileUri = item.trim().startsWith("file://");
    const diskPath = normalizeWorkspaceUri(item);
    if (!diskPath) continue;
    const remappedDisk = remapPath(diskPath, pathRemaps);
    workspacePaths.push(remappedDisk);
    if (isFileUri) {
      try {
        remappedUris.push(pathToFileURL(remappedDisk).href);
      } catch {
        remappedUris.push(`file://${remappedDisk}`);
      }
    } else {
      remappedUris.push(remappedDisk);
    }
  }

  return {
    workspaceUrisJson: JSON.stringify(remappedUris),
    workspacePaths,
  };
}

/**
 * Detects missing workspace/project paths on the current machine and suggests local prefix remaps.
 */
export function detectUnmappedPrefixes({
  items = [],
  manifestProjects = {},
  localProjectsMap = {},
  homeDir = os.homedir(),
  cwd = process.cwd(),
} = {}) {
  const candidatePaths = new Set(Object.keys(manifestProjects || {}));
  for (const item of items) {
    if (item?.entityType !== "chat") continue;
    for (const p of parseWorkspaceUris(item.workspaceUris)) {
      candidatePaths.add(p);
    }
  }

  const missingPaths = [];
  for (const p of candidatePaths) {
    if (p && !fs.existsSync(p)) {
      missingPaths.push(p);
    }
  }

  const getParentDir = (p) =>
    p.includes("\\") || /^[A-Za-z]:/.test(p)
      ? path.win32.dirname(p)
      : path.posix.dirname(p);

  const prefixSet = new Set();
  for (const mp of missingPaths) {
    const parent = getParentDir(mp);
    if (parent && parent !== ".") {
      prefixSet.add(parent);
    }
  }

  const localByBasename = new Map();
  for (const localPath of Object.keys(localProjectsMap || {})) {
    const base = path.basename(localPath);
    if (!localByBasename.has(base)) {
      localByBasename.set(base, localPath);
    }
  }

  const suggestedRemaps = [];
  const seenRemapKeys = new Set();
  const searchRoots = [homeDir, path.join(homeDir, "Projects"), cwd].filter(
    Boolean,
  );

  for (const mp of missingPaths) {
    const base =
      mp.includes("\\") || /^[A-Za-z]:/.test(mp)
        ? path.win32.basename(mp)
        : path.posix.basename(mp);
    const fromPrefix = getParentDir(mp);
    let toPrefix = null;
    if (localByBasename.has(base)) {
      toPrefix = path.dirname(localByBasename.get(base));
    } else {
      for (const sr of searchRoots) {
        const candidate = path.join(sr, base);
        if (fs.existsSync(candidate)) {
          toPrefix = sr;
          break;
        }
      }
    }
    if (toPrefix && fromPrefix !== toPrefix) {
      const key = `${fromPrefix}=>${toPrefix}`;
      if (!seenRemapKeys.has(key)) {
        seenRemapKeys.add(key);
        suggestedRemaps.push({
          fromPrefix,
          toPrefix,
          matchedProject: base,
        });
      }
    }
  }

  return {
    unmappedPrefixes: Array.from(prefixSet).sort(),
    suggestedRemaps,
  };
}

/**
 * Atomically merges incoming projects into ~/.gemini/projects.json without overwriting existing keys.
 */
export function mergeProjectsJsonAdditive({
  projectsJsonPath,
  incomingProjects = {},
  pathRemaps = [],
}) {
  const existing = loadProjectsMap(projectsJsonPath);
  const merged = { ...existing };
  let addedCount = 0;

  for (const [rawPath, slug] of Object.entries(incomingProjects || {})) {
    if (!rawPath || typeof slug !== "string") continue;
    const remapped = remapPath(rawPath, pathRemaps);
    if (!Object.prototype.hasOwnProperty.call(merged, remapped)) {
      merged[remapped] = slug;
      addedCount += 1;
    }
  }

  fs.mkdirSync(path.dirname(projectsJsonPath), { recursive: true });
  const tmpPath = `${projectsJsonPath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify({ projects: merged }, null, 2));
  fs.renameSync(tmpPath, projectsJsonPath);

  return {
    addedCount,
    totalCount: Object.keys(merged).length,
  };
}
