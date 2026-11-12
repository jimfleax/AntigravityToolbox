import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PATHS } from '../config/paths.js';

/**
 * Loads projects.json mapping from disk.
 * @param {string} [filePath]
 * @returns {Record<string, string>}
 */
export function loadProjectsMap(filePath = PATHS.projectsJson) {
  try {
    if (!fs.existsSync(filePath)) {
      return {};
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed.projects || {};
  } catch (err) {
    console.warn(`[projectService] Failed to read projects.json at "${filePath}":`, err.message);
    return {};
  }
}

/**
 * Normalizes a file:/// URI or directory string into a clean absolute path.
 * @param {string} uri
 * @returns {string}
 */
export function normalizeWorkspaceUri(uri) {
  if (!uri || typeof uri !== 'string') return '';
  const trimmed = uri.trim();
  let diskPath = '';

  if (trimmed.startsWith('file://')) {
    try {
      diskPath = fileURLToPath(trimmed);
    } catch {
      // Fallback manual strip and decode
      diskPath = decodeURIComponent(trimmed.replace(/^file:\/\//, ''));
    }
  } else {
    diskPath = trimmed;
  }

  // Normalize path separators and remove trailing slash (except root)
  const normalized = path.normalize(diskPath);
  if (normalized.length > 1 && (normalized.endsWith('/') || normalized.endsWith('\\'))) {
    return normalized.slice(0, -1);
  }
  return normalized;
}

/**
 * Parses raw workspace_uris into array of normalized paths.
 * @param {any} input
 * @returns {string[]}
 */
export function parseWorkspaceUris(input) {
  if (!input) return [];

  let rawList = [];
  if (Array.isArray(input)) {
    rawList = input;
  } else if (typeof input === 'string') {
    const trimmed = input.trim();
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        rawList = JSON.parse(trimmed);
      } catch {
        rawList = [trimmed];
      }
    } else if (trimmed.length > 0) {
      rawList = [trimmed];
    }
  }

  return rawList
    .map(normalizeWorkspaceUri)
    .filter(Boolean);
}

/**
 * Derives a clean URL-friendly slug from a name or folder.
 * @param {string} name
 * @returns {string}
 */
function slugify(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Resolves workspace URIs to project slug and metadata.
 * @param {any} workspaceUrisInput
 * @param {object} [options]
 * @returns {object}
 */
export function resolveProject(workspaceUrisInput, options = {}) {
  const { projectIdFallback = 'unknown-project', customProjectsMap } = options;
  const projectsMap = customProjectsMap || loadProjectsMap();
  const allPaths = parseWorkspaceUris(workspaceUrisInput);

  if (allPaths.length === 0) {
    return {
      slug: slugify(projectIdFallback) || 'unknown-project',
      name: projectIdFallback,
      primaryPath: null,
      allPaths: [],
      isConfigured: false
    };
  }

  const primaryPath = allPaths[0];

  // 1. Direct match in projects.json
  if (projectsMap[primaryPath]) {
    const slug = projectsMap[primaryPath];
    return {
      slug,
      name: slug,
      primaryPath,
      allPaths,
      isConfigured: true
    };
  }

  // 2. Parent directory match in projects.json
  for (const [configuredPath, slug] of Object.entries(projectsMap)) {
    const relative = path.relative(configuredPath, primaryPath);
    if (!relative.startsWith('..') && !path.isAbsolute(relative)) {
      return {
        slug,
        name: slug,
        primaryPath,
        allPaths,
        isConfigured: true
      };
    }
  }

  // 3. Fallback to folder name
  const folderName = path.basename(primaryPath) || projectIdFallback || 'unknown-project';
  const cleanSlug = slugify(folderName) || 'unknown-project';

  return {
    slug: cleanSlug,
    name: folderName,
    primaryPath,
    allPaths,
    isConfigured: false
  };
}

/**
 * Lists all configured projects from projects.json.
 * @param {string} [filePath]
 * @returns {Array<{ path: string, slug: string, name: string }>}
 */
export function listConfiguredProjects(filePath = PATHS.projectsJson) {
  const map = loadProjectsMap(filePath);
  return Object.entries(map).map(([projPath, slug]) => ({
    path: projPath,
    slug,
    name: slug
  }));
}
