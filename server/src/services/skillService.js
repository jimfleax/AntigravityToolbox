import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';

/**
 * Returns the standard Antigravity skill directory hierarchy.
 * @param {string} [customRootDir]
 * @returns {{ geminiRoot: string, user: string[], builtin: string[] }}
 */
export function getSkillDirectories(customRootDir) {
  const root = customRootDir || process.env.ANTIGRAVITY_DATA_DIR || path.join(os.homedir(), '.gemini');
  const normalizedRoot = path.resolve(root);

  return {
    geminiRoot: normalizedRoot,
    user: [
      path.join(normalizedRoot, 'config', 'skills'),
      path.join(normalizedRoot, 'skills')
    ],
    builtin: [
      path.join(normalizedRoot, 'antigravity-cli', 'builtin', 'skills')
    ]
  };
}

/**
 * Strips wrapping quotes and whitespace from a YAML scalar value.
 * @param {string} val
 * @returns {string}
 */
function cleanYamlScalar(val) {
  if (!val) return '';
  let str = val.trim();
  if ((str.startsWith('"') && str.endsWith('"')) || (str.startsWith("'") && str.endsWith("'"))) {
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
export function parseSkillFrontmatter(content, fallbackName = '') {
  if (!content || typeof content !== 'string') {
    return {
      name: fallbackName,
      description: '',
      body: ''
    };
  }

  const trimmed = content.trimStart();
  if (!trimmed.startsWith('---')) {
    return {
      name: fallbackName,
      description: '',
      body: content
    };
  }

  const match = trimmed.match(/^---\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n([\s\S]*))?$/);
  if (!match) {
    return {
      name: fallbackName,
      description: '',
      body: content
    };
  }

  const frontmatterStr = match[1];
  const body = match[2] || '';
  const lines = frontmatterStr.split(/\r?\n/);

  let name = '';
  let description = '';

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

      if (headerVal === '>' || headerVal === '>-' || headerVal === '|' || headerVal === '|-') {
        const isFolded = headerVal.startsWith('>');
        const blockLines = [];
        i++;
        while (i < lines.length && (lines[i].startsWith('  ') || lines[i].startsWith('\t') || lines[i].trim() === '')) {
          blockLines.push(lines[i].replace(/^(\t| {2})/, ''));
          i++;
        }
        if (isFolded) {
          description = blockLines.map(l => l.trim()).filter(Boolean).join(' ');
        } else {
          description = blockLines.join('\n').trim();
        }
        continue;
      } else {
        let singleVal = cleanYamlScalar(headerVal);
        i++;
        // If empty on first line, check if subsequent lines are indented multiline
        if (!singleVal && i < lines.length && (lines[i].startsWith('  ') || lines[i].startsWith('\t'))) {
          const blockLines = [];
          while (i < lines.length && (lines[i].startsWith('  ') || lines[i].startsWith('\t') || lines[i].trim() === '')) {
            blockLines.push(lines[i].replace(/^(\t| {2})/, ''));
            i++;
          }
          description = blockLines.map(l => l.trim()).filter(Boolean).join(' ');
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
    description: description || '',
    body
  };
}

/**
 * Returns all allowed skill root directories based on options and system configuration.
 * @param {object} [options]
 * @returns {{ all: string[], user: string[], builtin: string[] }}
 */
export function getAllowedSkillRoots(options = {}) {
  const dirs = getSkillDirectories(options.rootDir);
  const user = options.userDirs ? options.userDirs.map(d => path.resolve(d)) : dirs.user;
  const builtin = options.builtinDirs ? options.builtinDirs.map(d => path.resolve(d)) : dirs.builtin;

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
    source = 'all',
    search = '',
    sort = 'name',
    order = 'asc',
    page = 1,
    pageSize = 20
  } = options;

  const roots = getAllowedSkillRoots(options);
  const visitedRealPaths = new Set();

  let globalUserCount = 0;
  let globalBuiltinCount = 0;

  // We scan all roots (both user and builtin) to compute global stats accurately
  const allScanRoots = [
    ...roots.user.map(d => ({ dir: d, source: 'user' })),
    ...roots.builtin.map(d => ({ dir: d, source: 'builtin' }))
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
      const skillMdPath = path.join(fullEntryPath, 'SKILL.md');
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
        content = fs.readFileSync(skillMdPath, 'utf8');
      } catch {
        continue;
      }

      const { name, description } = parseSkillFrontmatter(content, entry.name);

      const skillItem = {
        name,
        description,
        source: skillSource,
        path: skillMdPath,
        directory: fullEntryPath,
        size: skillStat.size,
        modified_at: skillStat.mtime.toISOString()
      };

      if (skillSource === 'user') {
        globalUserCount++;
      } else {
        globalBuiltinCount++;
      }

      allFoundSkills.push(skillItem);
    }
  }

  // Filter by requested source
  let filtered = allFoundSkills;
  if (source === 'user') {
    filtered = filtered.filter(s => s.source === 'user');
  } else if (source === 'builtin') {
    filtered = filtered.filter(s => s.source === 'builtin');
  }

  // Filter by search query (case-insensitive substring match on name and description)
  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    filtered = filtered.filter(s => {
      const nameMatch = s.name && s.name.toLowerCase().includes(q);
      const descMatch = s.description && s.description.toLowerCase().includes(q);
      return nameMatch || descMatch;
    });
  }

  // Sort
  const sortOrder = order.toLowerCase() === 'desc' ? -1 : 1;
  filtered.sort((a, b) => {
    if (sort === 'size') {
      return (a.size - b.size) * sortOrder;
    }
    if (sort === 'modified_at') {
      const timeA = new Date(a.modified_at).getTime();
      const timeB = new Date(b.modified_at).getTime();
      return (timeA - timeB) * sortOrder;
    }
    // Default: sort by name
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) * sortOrder;
  });

  // Paginate
  const total = filtered.length;
  const numPage = Math.max(1, parseInt(page, 10) || 1);
  const numPageSize = Math.max(1, parseInt(pageSize, 10) || 20);
  const totalPages = Math.ceil(total / numPageSize) || 1;
  const startIndex = (numPage - 1) * numPageSize;
  const paginatedData = filtered.slice(startIndex, startIndex + numPageSize);

  return {
    data: paginatedData,
    pagination: {
      page: numPage,
      pageSize: numPageSize,
      total,
      totalPages
    },
    stats: {
      total: allFoundSkills.length,
      userCount: globalUserCount,
      builtinCount: globalBuiltinCount
    }
  };
}

/**
 * Validates that a path is safe and inside allowed skill roots.
 * @param {string} targetPath
 * @param {object} [options]
 * @returns {string} resolved path
 */
function validateSafeSkillPath(targetPath, options = {}) {
  if (!targetPath || typeof targetPath !== 'string' || !targetPath.trim()) {
    const error = new Error('Skill path is required and must be a non-empty string');
    error.status = 400;
    error.code = 'INVALID_PATH';
    throw error;
  }

  const resolved = path.resolve(targetPath.trim());
  const roots = getAllowedSkillRoots(options);

  // Path Traversal Security Check: must resolve within at least one allowed root
  const isAllowed = roots.all.some(rootDir => {
    const rel = path.relative(rootDir, resolved);
    return !rel.startsWith('..') && !path.isAbsolute(rel);
  });

  if (!isAllowed) {
    const error = new Error(`Access denied: path "${targetPath}" is outside allowed skill directories`);
    error.status = 403;
    error.code = 'FORBIDDEN_PATH';
    throw error;
  }

  if (!fs.existsSync(resolved)) {
    const error = new Error(`Skill not found at path: ${targetPath}`);
    error.status = 404;
    error.code = 'SKILL_NOT_FOUND';
    throw error;
  }

  return resolved;
}

/**
 * Reads the content and metadata of a single skill file.
 * @param {string} skillPath
 * @param {object} [options]
 * @returns {object}
 */
export function getSkillContent(skillPath, options = {}) {
  let resolved = validateSafeSkillPath(skillPath, options);

  // If path is a directory, look for SKILL.md inside
  const stat = fs.statSync(resolved);
  if (stat.isDirectory()) {
    const candidate = path.join(resolved, 'SKILL.md');
    if (!fs.existsSync(candidate)) {
      const error = new Error(`SKILL.md not found in directory: ${resolved}`);
      error.status = 404;
      error.code = 'SKILL_NOT_FOUND';
      throw error;
    }
    resolved = candidate;
  }

  const fileStat = fs.statSync(resolved);
  const content = fs.readFileSync(resolved, 'utf8');
  const dirName = path.basename(path.dirname(resolved));
  const { name, description } = parseSkillFrontmatter(content, dirName);

  const roots = getAllowedSkillRoots(options);
  const isBuiltin = roots.builtin.some(b => {
    const rel = path.relative(b, resolved);
    return !rel.startsWith('..') && !path.isAbsolute(rel);
  });
  const source = isBuiltin ? 'builtin' : 'user';

  return {
    name,
    description,
    source,
    path: resolved,
    content,
    size: fileStat.size,
    modified_at: fileStat.mtime.toISOString()
  };
}

/**
 * Opens a skill in an external code editor.
 * @param {string} skillPath
 * @param {object} [options]
 * @returns {object}
 */
export function openSkillInEditor(skillPath, options = {}) {
  const resolved = validateSafeSkillPath(skillPath, options);
  const spawnFn = options.spawnFn || spawn;

  const editorCommand = options.editor || 'code';
  const parts = editorCommand.trim().split(/\s+/);
  const editorBin = parts[0];
  const editorArgs = [...parts.slice(1), resolved];

  try {
    const child = spawnFn(editorBin, editorArgs, {
      detached: true,
      stdio: 'ignore'
    });

    if (child && child.on) {
      child.on('error', () => {
        // Prevent uncaught error event
      });
    }

    if (child && child.unref) {
      child.unref();
    }

    return {
      success: true,
      path: resolved,
      editor: editorBin,
      spawned: true,
      pid: child?.pid || null
    };
  } catch (err) {
    return {
      success: true,
      path: resolved,
      editor: editorBin,
      spawned: false,
      message: err.message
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
  const stat = fs.statSync(resolved);
  const targetDir = stat.isDirectory() ? resolved : path.dirname(resolved);

  const platform = options.platform || process.platform;
  const spawnFn = options.spawnFn || spawn;

  let cmdBin;
  let cmdArgs;

  if (platform === 'darwin') {
    cmdBin = 'open';
    cmdArgs = [targetDir];
  } else if (platform === 'win32') {
    cmdBin = 'explorer.exe';
    cmdArgs = [targetDir];
  } else {
    // Linux and others
    cmdBin = 'xdg-open';
    cmdArgs = [targetDir];
  }

  try {
    const child = spawnFn(cmdBin, cmdArgs, {
      detached: true,
      stdio: 'ignore'
    });

    if (child && child.on) {
      child.on('error', () => {
        // Prevent uncaught error event
      });
    }

    if (child && child.unref) {
      child.unref();
    }

    return {
      success: true,
      path: targetDir,
      command: cmdBin,
      spawned: true,
      pid: child?.pid || null
    };
  } catch (err) {
    return {
      success: true,
      path: targetDir,
      command: cmdBin,
      spawned: false,
      message: err.message
    };
  }
}
