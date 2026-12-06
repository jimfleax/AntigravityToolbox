import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import {
  assertCanonicalContainment,
  isPathWithinRoots,
  resolveExistingEntryInDir,
} from "../utils/pathSecurity.js";
import { createHttpError } from "../utils/httpError.js";
import { spawnDetachedProcess } from "../utils/commandSecurity.js";
import { getAntigravityPaths, getBackupSkillRoots } from "../config/paths.js";

export const ALLOWED_EDITORS = new Set([
  "code",
  "code-insiders",
  "cursor",
  "codium",
  "vscodium",
  "subl",
  "sublime_text",
  "atom",
  "webstorm",
  "idea",
  "zed",
  "windsurf",
  "antigravity",
  "agy",
  "vim",
  "nvim",
  "nano",
  "gedit",
  "kate",
  "notepad",
  "notepad++",
]);

/**
 * Validates editor executable against the strict ALLOWED_EDITORS allowlist.
 * @param {unknown} editorInput
 * @returns {string}
 */
export function validateEditorBinary(editorInput) {
  if (editorInput === undefined || editorInput === null || editorInput === "") {
    return "code";
  }
  if (typeof editorInput !== "string") {
    const error = new Error("Invalid editor: must be a string");
    error.status = 400;
    error.code = "INVALID_EDITOR";
    throw error;
  }

  const trimmed = editorInput.trim();
  if (!trimmed) {
    return "code";
  }

  if (
    /\s/.test(trimmed) ||
    trimmed.includes("/") ||
    trimmed.includes("\\") ||
    trimmed.startsWith("-") ||
    /[;&|`$<>()'"\n\r\0]/.test(trimmed)
  ) {
    const error = new Error(`Invalid editor executable: "${editorInput}"`);
    error.status = 400;
    error.code = "INVALID_EDITOR";
    throw error;
  }

  const normalized = trimmed.toLowerCase();
  if (!ALLOWED_EDITORS.has(normalized)) {
    const error = new Error(
      `Editor "${editorInput}" is not in the allowed editors list`,
    );
    error.status = 400;
    error.code = "INVALID_EDITOR";
    throw error;
  }

  return normalized;
}

/**
 * Returns the standard Antigravity skill directory hierarchy.
 * @param {string} [customRootDir]
 * @param {object} [options]
 * @returns {{ geminiRoot: string, user: string[], builtin: string[] }}
 */
export function getSkillDirectories(customRootDir, options = {}) {
  const paths = getAntigravityPaths(customRootDir, options);

  return {
    geminiRoot: paths.geminiRoot,
    user: [paths.configDir ? path.join(paths.configDir, "skills") : path.join(paths.geminiRoot, "config", "skills"), paths.skillsDir],
    builtin: [path.join(paths.cli.root, "builtin", "skills")],
  };
}

/**
 * Strips wrapping quotes and whitespace from a YAML scalar value.
 * @param {string} val
 * @returns {string}
 */
function cleanYamlScalar(val) {
  if (!val) return "";
  let str = val.trim();
  if (
    (str.startsWith('"') && str.endsWith('"')) ||
    (str.startsWith("'") && str.endsWith("'"))
  ) {
    str = str.slice(1, -1);
  }
  return str.trim();
}

/**
 * Parses YAML frontmatter from a SKILL.md file.
 * Handles single line, quotes, and multiline descriptions (>-, >, |, |-).
 * @param {string} content
 * @param {string} [fallbackName='']
 * @returns {{ name: string, description: string, body: string }}
 */
export function parseSkillFrontmatter(content, fallbackName = "") {
  if (!content || typeof content !== "string") {
    return {
      name: fallbackName,
      description: "",
      body: "",
    };
  }

  const trimmed = content.trimStart();
  if (!trimmed.startsWith("---")) {
    return {
      name: fallbackName,
      description: "",
      body: content,
    };
  }

  const match = trimmed.match(
    /^---\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n([\s\S]*))?$/,
  );
  if (!match) {
    return {
      name: fallbackName,
      description: "",
      body: content,
    };
  }

  const frontmatterStr = match[1];
  const body = match[2] || "";
  const lines = frontmatterStr.split(/\r?\n/);

  let name = "";
  let description = "";

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // Check name
    const nameMatch = line.match(/^\s*name\s*:\s*(.*)$/);
    if (nameMatch) {
      name = cleanYamlScalar(nameMatch[1]);
      i++;
      continue;
    }

    // Check description
    const descMatch = line.match(/^\s*description\s*:\s*(.*)$/);
    if (descMatch) {
      const headerVal = descMatch[1].trim();

      if (
        headerVal === ">" ||
        headerVal === ">-" ||
        headerVal === "|" ||
        headerVal === "|-"
      ) {
        const isFolded = headerVal.startsWith(">");
        const blockLines = [];
        i++;
        while (
          i < lines.length &&
          (lines[i].startsWith("  ") ||
            lines[i].startsWith("\t") ||
            lines[i].trim() === "")
        ) {
          blockLines.push(lines[i].replace(/^(\t| {2})/, ""));
          i++;
        }
        if (isFolded) {
          description = blockLines
            .map((l) => l.trim())
            .filter(Boolean)
            .join(" ");
        } else {
          description = blockLines.join("\n").trim();
        }
        continue;
      } else {
        let singleVal = cleanYamlScalar(headerVal);
        i++;
        // If empty on first line, check if subsequent lines are indented multiline
        if (
          !singleVal &&
          i < lines.length &&
          (lines[i].startsWith("  ") || lines[i].startsWith("\t"))
        ) {
          const blockLines = [];
          while (
            i < lines.length &&
            (lines[i].startsWith("  ") ||
              lines[i].startsWith("\t") ||
              lines[i].trim() === "")
          ) {
            blockLines.push(lines[i].replace(/^(\t| {2})/, ""));
            i++;
          }
          description = blockLines
            .map((l) => l.trim())
            .filter(Boolean)
            .join(" ");
        } else {
          description = singleVal;
        }
        continue;
      }
    }

    i++;
  }

  return {
    name: name || fallbackName,
    description: description || "",
    body,
  };
}

/**
 * Returns all allowed skill root directories based on options and system configuration.
 * @param {object} [options]
 * @returns {{ all: string[], user: string[], builtin: string[] }}
 */
export function getAllowedSkillRoots(options = {}) {
  const dirs = getSkillDirectories(options.rootDir);
  const user = options.userDirs
    ? options.userDirs.map((d) => path.resolve(d))
    : dirs.user;
  const builtin = options.builtinDirs
    ? options.builtinDirs.map((d) => path.resolve(d))
    : dirs.builtin;

  const all = [...new Set([...user, ...builtin])];
  return { all, user, builtin };
}

/**
 * Scans directories and aggregates all skills.
 * Follows symlinks safely and avoids circular traversal.
 * @param {object} [options]
 * @returns {object}
 */
export function listAllSkills(options = {}) {
  const {
    source = "all",
    search = "",
    sort = "name",
    order = "asc",
    page = 1,
    pageSize = 20,
  } = options;

  const roots = getAllowedSkillRoots(options);
  const visitedRealPaths = new Set();
  const dirToSourceRoot = new Map(
    getBackupSkillRoots({ rootDir: options.rootDir }).map(
      ({ sourceRoot, dir }) => [path.resolve(dir), sourceRoot],
    ),
  );

  let globalUserCount = 0;
  let globalBuiltinCount = 0;

  // We scan all roots (both user and builtin) to compute global stats accurately
  const allScanRoots = [
    ...roots.user.map((d) => ({ dir: d, source: "user" })),
    ...roots.builtin.map((d) => ({ dir: d, source: "builtin" })),
  ];

  const allFoundSkills = [];

  for (const { dir, source: skillSource } of allScanRoots) {
    if (!fs.existsSync(dir)) continue;

    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      const fullEntryPath = path.join(dir, entry.name);

      let stat;
      try {
        stat = fs.statSync(fullEntryPath); // follows symlinks
      } catch {
        // Broken symlink or unreadable file, skip safely
        continue;
      }

      if (!stat.isDirectory()) continue;

      let canonicalPath;
      try {
        canonicalPath = fs.realpathSync(fullEntryPath);
      } catch {
        canonicalPath = fullEntryPath;
      }

      if (visitedRealPaths.has(canonicalPath)) continue;
      visitedRealPaths.add(canonicalPath);

      // Look for SKILL.md inside the directory
      const skillMdPath = path.join(fullEntryPath, "SKILL.md");
      let skillStat;
      try {
        skillStat = fs.statSync(skillMdPath);
      } catch {
        // No SKILL.md found
        continue;
      }

      if (!skillStat.isFile()) continue;

      let content;
      try {
        content = fs.readFileSync(skillMdPath, "utf8");
      } catch {
        continue;
      }

      const { name, description } = parseSkillFrontmatter(content, entry.name);

      const skillItem = {
        name,
        slug: entry.name,
        description,
        source: skillSource,
        sourceRoot:
          skillSource === "user"
            ? dirToSourceRoot.get(path.resolve(dir)) || "skills"
            : null,
        path: skillMdPath,
        directory: fullEntryPath,
        size: skillStat.size,
        modified_at: skillStat.mtime.toISOString(),
      };

      if (skillSource === "user") {
        globalUserCount++;
      } else {
        globalBuiltinCount++;
      }

      allFoundSkills.push(skillItem);
    }
  }

  return filterAndPaginateSkills(
    { allFoundSkills, globalUserCount, globalBuiltinCount },
    { source, search, sort, order, page, pageSize },
  );
}

let skillScanCache = null;
let lastSkillScanTime = 0;
let inFlightSkillScan = null;
const SKILL_CACHE_TTL_MS = 5000;

export function clearSkillCache() {
  skillScanCache = null;
  lastSkillScanTime = 0;
  inFlightSkillScan = null;
}

/**
 * Asynchronous, non-blocking skill catalog scan with TTL + single-flight dedupe.
 */
export async function listAllSkillsAsync(options = {}) {
  const {
    source = "all",
    search = "",
    sort = "name",
    order = "asc",
    page = 1,
    pageSize = 20,
    rootDir,
    userDirs,
    builtinDirs,
  } = options;

  const canUseCache = !rootDir && !userDirs && !builtinDirs;
  const now = Date.now();
  let scanResult;

  if (
    canUseCache &&
    skillScanCache &&
    now - lastSkillScanTime < SKILL_CACHE_TTL_MS
  ) {
    scanResult = skillScanCache;
  } else if (canUseCache && inFlightSkillScan) {
    scanResult = await inFlightSkillScan;
  } else {
    const runScan = async () => {
      const roots = getAllowedSkillRoots(options);
      const visitedRealPaths = new Set();
      const dirToSourceRoot = new Map(
        getBackupSkillRoots({ rootDir }).map(({ sourceRoot, dir }) => [
          path.resolve(dir),
          sourceRoot,
        ]),
      );

      let globalUserCount = 0;
      let globalBuiltinCount = 0;
      const allScanRoots = [
        ...roots.user.map((d) => ({ dir: d, source: "user" })),
        ...roots.builtin.map((d) => ({ dir: d, source: "builtin" })),
      ];

      const allFoundSkills = [];
      for (const { dir, source: skillSource } of allScanRoots) {
        let entries;
        try {
          entries = await fs.promises.readdir(dir, { withFileTypes: true });
        } catch {
          continue;
        }

        const dirResults = await Promise.all(
          entries.map(async (entry) => {
            const fullEntryPath = path.join(dir, entry.name);
            let stat;
            try {
              stat = await fs.promises.stat(fullEntryPath);
            } catch {
              return null;
            }
            if (!stat.isDirectory()) return null;

            let canonicalPath;
            try {
              canonicalPath = await fs.promises.realpath(fullEntryPath);
            } catch {
              canonicalPath = fullEntryPath;
            }

            const skillMdPath = path.join(fullEntryPath, "SKILL.md");
            let skillStat;
            try {
              skillStat = await fs.promises.stat(skillMdPath);
            } catch {
              return null;
            }
            if (!skillStat.isFile()) return null;

            let content;
            try {
              content = await fs.promises.readFile(skillMdPath, "utf8");
            } catch {
              return null;
            }

            const { name, description } = parseSkillFrontmatter(
              content,
              entry.name,
            );
            return {
              canonicalPath,
              skillItem: {
                name,
                slug: entry.name,
                description,
                source: skillSource,
                sourceRoot:
                  skillSource === "user"
                    ? dirToSourceRoot.get(path.resolve(dir)) || "skills"
                    : null,
                path: skillMdPath,
                directory: fullEntryPath,
                size: skillStat.size,
                modified_at: skillStat.mtime.toISOString(),
              },
            };
          }),
        );

        for (const item of dirResults) {
          if (!item || visitedRealPaths.has(item.canonicalPath)) continue;
          visitedRealPaths.add(item.canonicalPath);
          if (item.skillItem.source === "user") globalUserCount++;
          else globalBuiltinCount++;
          allFoundSkills.push(item.skillItem);
        }
      }

      const result = { allFoundSkills, globalUserCount, globalBuiltinCount };
      if (canUseCache) {
        skillScanCache = result;
        lastSkillScanTime = Date.now();
      }
      return result;
    };

    if (canUseCache) {
      inFlightSkillScan = runScan().finally(() => {
        inFlightSkillScan = null;
      });
      scanResult = await inFlightSkillScan;
    } else {
      scanResult = await runScan();
    }
  }

  return filterAndPaginateSkills(scanResult, {
    source,
    search,
    sort,
    order,
    page,
    pageSize,
  });
}

function filterAndPaginateSkills(
  { allFoundSkills, globalUserCount, globalBuiltinCount },
  {
    source = "all",
    search = "",
    sort = "name",
    order = "asc",
    page = 1,
    pageSize = 20,
  },
) {
  let filtered = allFoundSkills;
  if (source === "user") {
    filtered = filtered.filter((s) => s.source === "user");
  } else if (source === "builtin") {
    filtered = filtered.filter((s) => s.source === "builtin");
  }

  if (typeof search === "string" && search.trim()) {
    const q = search.trim().toLowerCase();
    filtered = filtered.filter((s) => {
      const nameMatch = s.name && s.name.toLowerCase().includes(q);
      const descMatch =
        s.description && s.description.toLowerCase().includes(q);
      return nameMatch || descMatch;
    });
  }

  const sortOrder =
    typeof order === "string" && order.toLowerCase() === "desc" ? -1 : 1;
  filtered = [...filtered].sort((a, b) => {
    if (sort === "size") {
      return (a.size - b.size) * sortOrder;
    }
    if (sort === "modified_at") {
      const timeA = new Date(a.modified_at).getTime();
      const timeB = new Date(b.modified_at).getTime();
      return (timeA - timeB) * sortOrder;
    }
    return (
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) *
      sortOrder
    );
  });

  const total = filtered.length;
  const numPage = Math.max(1, parseInt(page, 10) || 1);
  const numPageSize = Math.max(1, parseInt(pageSize, 10) || 20);
  const totalPages = Math.ceil(total / numPageSize) || 1;
  const startIndex = (numPage - 1) * numPageSize;
  const paginatedData = filtered.slice(startIndex, startIndex + numPageSize);
  const hasMore = numPage * numPageSize < total;

  return {
    data: paginatedData,
    pagination: {
      page: numPage,
      pageSize: numPageSize,
      total,
      totalPages,
      hasMore,
      nextPage: hasMore ? numPage + 1 : null,
    },
    stats: {
      total: allFoundSkills.length,
      userCount: globalUserCount,
      builtinCount: globalBuiltinCount,
    },
  };
}

function resolveExistingCanonicalRoots(dirs = []) {
  return (dirs || [])
    .filter(Boolean)
    .map((r) => path.resolve(r))
    .filter((r) => fs.existsSync(r))
    .map((r) => fs.realpathSync(r));
}

function getCanonicalSkillRoots(options = {}) {
  return resolveExistingCanonicalRoots(getAllowedSkillRoots(options).all);
}

/**
 * Walks a verified canonical path downward from its matched canonical skill root
 * segment-by-segment using resolveExistingEntryInDir so the returned path is
 * assembled strictly from an untainted canonical root and fs.readdirSync entries.
 * @param {string} verifiedPath
 * @param {string[]} canonicalRoots
 * @param {string} targetLabel
 * @returns {string}
 */
function resolveFromCanonicalSkillRoots(
  verifiedPath,
  canonicalRoots,
  targetLabel,
) {
  let matchedRoot = null;
  let bestLen = -1;

  for (const root of canonicalRoots) {
    const prefix = root.endsWith(path.sep) ? root : root + path.sep;
    if (verifiedPath === root || verifiedPath.startsWith(prefix)) {
      if (root.length > bestLen) {
        bestLen = root.length;
        matchedRoot = root;
      }
    }
  }

  if (!matchedRoot) {
    throw createHttpError(
      403,
      "PATH_TRAVERSAL",
      `Access denied: path "${targetLabel}" is outside allowed skill directories`,
    );
  }

  const rel = path.relative(matchedRoot, verifiedPath);
  const segments = rel ? rel.split(path.sep).filter(Boolean) : [];
  let cursor = matchedRoot;

  for (const seg of segments) {
    const nextCursor = resolveExistingEntryInDir(cursor, seg);
    if (!nextCursor) {
      throw createHttpError(
        404,
        "SKILL_NOT_FOUND",
        `Skill not found at path: ${targetLabel}`,
      );
    }
    cursor = nextCursor;
  }

  return cursor;
}

/**
 * Validates that a path is safe and canonically contained inside allowed skill roots.
 * @param {string} targetPath
 * @param {object} [options]
 * @returns {string} canonical resolved path
 */
export function validateSafeSkillPath(targetPath, options = {}) {
  const roots = getAllowedSkillRoots(options);

  const verifiedPath = assertCanonicalContainment(targetPath, roots.all, {
    lexicalErrorCode: "FORBIDDEN_PATH",
    lexicalErrorMessage: `Access denied: path "${targetPath}" is outside allowed skill directories`,
    notFoundCode: "SKILL_NOT_FOUND",
    notFoundMessage: `Skill not found at path: ${targetPath}`,
  });

  return resolveFromCanonicalSkillRoots(
    verifiedPath,
    getCanonicalSkillRoots(options),
    targetPath,
  );
}

/**
 * Reads the content and metadata of a single skill file.
 * @param {string} skillPath
 * @param {object} [options]
 * @returns {object}
 */
export function getSkillContent(skillPath, options = {}) {
  let resolved = validateSafeSkillPath(skillPath, options);
  const canonicalRoots = getCanonicalSkillRoots(options);

  let initialStat = null;
  for (const root of canonicalRoots) {
    const prefix = root.endsWith(path.sep) ? root : root + path.sep;
    if (resolved === root || resolved.startsWith(prefix)) {
      initialStat = fs.statSync(resolved);
      break;
    }
  }
  if (!initialStat) {
    throw createHttpError(
      403,
      "PATH_TRAVERSAL",
      `Access denied: path "${skillPath}" is outside allowed skill directories`,
    );
  }

  // If path is a directory, resolve SKILL.md via directory-entry matching
  if (initialStat.isDirectory()) {
    const skillMdResolved = resolveExistingEntryInDir(resolved, "SKILL.md");
    if (!skillMdResolved) {
      throw createHttpError(
        404,
        "SKILL_NOT_FOUND",
        `Skill not found at path: ${skillPath}`,
      );
    }
    resolved = skillMdResolved;
  }

  for (const root of canonicalRoots) {
    const prefix = root.endsWith(path.sep) ? root : root + path.sep;
    if (resolved === root || resolved.startsWith(prefix)) {
      const fileStat = fs.statSync(resolved);
      if (!fileStat.isFile()) {
        throw createHttpError(
          400,
          "NOT_A_FILE",
          `Skill path is not a readable file: ${resolved}`,
        );
      }
      const content = fs.readFileSync(resolved, "utf8");
      const dirName = path.basename(path.dirname(resolved));
      const { name, description } = parseSkillFrontmatter(content, dirName);

      const canonicalBuiltinRoots = resolveExistingCanonicalRoots(
        getAllowedSkillRoots(options).builtin,
      );
      const isBuiltin = isPathWithinRoots(resolved, canonicalBuiltinRoots);
      const source = isBuiltin ? "builtin" : "user";

      return {
        name,
        description,
        source,
        path: resolved,
        content,
        size: fileStat.size,
        modified_at: fileStat.mtime.toISOString(),
      };
    }
  }

  throw createHttpError(
    403,
    "PATH_TRAVERSAL",
    `Access denied: path "${skillPath}" is outside allowed skill directories`,
  );
}

/**
 * Opens a skill in an external code editor.
 * @param {string} skillPath
 * @param {object} [options]
 * @returns {object}
 */
export function openSkillInEditor(skillPath, options = {}) {
  const editorBin = validateEditorBinary(options.editor);
  const resolved = validateSafeSkillPath(skillPath, options);
  const spawnFn = options.spawnFn || spawn;

  try {
    const child = spawnDetachedProcess(spawnFn, editorBin, [resolved]);
    return {
      success: true,
      path: resolved,
      editor: editorBin,
      spawned: true,
      pid: child?.pid || null,
    };
  } catch (err) {
    return {
      success: false,
      path: resolved,
      editor: editorBin,
      spawned: false,
      message: err.message,
    };
  }
}

/**
 * Reveals a skill directory in the native file explorer.
 * @param {string} skillPath
 * @param {object} [options]
 * @returns {object}
 */
export function revealSkillInFolder(skillPath, options = {}) {
  const resolved = validateSafeSkillPath(skillPath, options);
  const canonicalRoots = getCanonicalSkillRoots(options);

  let targetDir = null;
  for (const root of canonicalRoots) {
    const prefix = root.endsWith(path.sep) ? root : root + path.sep;
    if (resolved === root || resolved.startsWith(prefix)) {
      const stat = fs.statSync(resolved);
      targetDir = stat.isDirectory() ? resolved : path.dirname(resolved);
      break;
    }
  }
  if (!targetDir) {
    throw createHttpError(
      403,
      "PATH_TRAVERSAL",
      `Access denied: path "${skillPath}" is outside allowed skill directories`,
    );
  }

  const platform = options.platform || process.platform;
  const spawnFn = options.spawnFn || spawn;

  let cmdBin;
  let cmdArgs;

  if (platform === "darwin") {
    cmdBin = "open";
    cmdArgs = [targetDir];
  } else if (platform === "win32") {
    cmdBin = "explorer.exe";
    cmdArgs = [targetDir];
  } else {
    // Linux and others
    cmdBin = "xdg-open";
    cmdArgs = [targetDir];
  }

  try {
    const child = spawnDetachedProcess(spawnFn, cmdBin, cmdArgs);
    return {
      success: true,
      path: targetDir,
      command: cmdBin,
      spawned: true,
      pid: child?.pid || null,
    };
  } catch (err) {
    return {
      success: false,
      path: targetDir,
      command: cmdBin,
      spawned: false,
      message: err.message,
    };
  }
}
