import fs from 'node:fs';
import path from 'node:path';
import { getAntigravityPaths, getBackupSkillRoots } from '../../config/paths.js';
import { getSafeDb, categorizeFile } from '../artifactService.js';
import { parseSkillFrontmatter } from '../skillService.js';
import { parseWorkspaceUris, loadProjectsMap, resolveProjectName } from '../projectService.js';
import { isPathWithinRoots } from '../../utils/pathSecurity.js';

function computeSyncStatus(cacheEntry, modifiedAt) {
  if (!cacheEntry) return 'never_backed_up';
  if (!modifiedAt) return 'backed_up';
  const modMs = Date.parse(modifiedAt);
  const cacheMs = Date.parse(cacheEntry.updated_at);
  if (!Number.isNaN(modMs) && !Number.isNaN(cacheMs) && modMs > cacheMs) {
    return 'modified';
  }
  return 'backed_up';
}

function scanBrainArtifactsForDir(brainRoot, appDataDir, cacheMap) {
  const items = [];
  if (!fs.existsSync(brainRoot)) return items;

  const convEntries = fs.readdirSync(brainRoot, { withFileTypes: true });
  for (const convEntry of convEntries) {
    if (!convEntry.isDirectory()) continue;
    const conversationId = convEntry.name;
    const convBrainDir = path.join(brainRoot, conversationId);
    const canonicalRoot = (() => {
      try {
        return fs.realpathSync(convBrainDir);
      } catch {
        return path.resolve(convBrainDir);
      }
    })();

    function walk(dir) {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        const relPosix = path.relative(convBrainDir, fullPath).split(path.sep).join('/');
        if (relPosix === '.system_generated' || relPosix.startsWith('.system_generated/')) continue;
        if (entry.name.endsWith('.metadata.json') || entry.name.endsWith('.db-wal') || entry.name.endsWith('.db-shm')) continue;

        const lstat = fs.lstatSync(fullPath);
        if (lstat.isSymbolicLink()) {
          try {
            const real = fs.realpathSync(fullPath);
            if (!isPathWithinRoots(real, [canonicalRoot])) continue;
          } catch {
            continue;
          }
        }
        if (lstat.isDirectory()) {
          walk(fullPath);
          continue;
        }
        if (lstat.isFile()) {
          const entityKey = `${appDataDir}:${conversationId}:${relPosix}`;
          const modifiedAt = lstat.mtime.toISOString();
          const cacheEntry = cacheMap.get(`artifact:${entityKey}`);
          items.push({
            entityType: 'artifact',
            entityKey,
            conversationId,
            appDataDir,
            relativePath: relPosix,
            name: entry.name,
            category: categorizeFile(entry.name, relPosix.startsWith('scratch/')),
            size: lstat.size,
            modifiedAt,
            syncStatus: computeSyncStatus(cacheEntry, modifiedAt)
          });
        }
      }
    }

    walk(convBrainDir);
  }
  return items;
}

export function getSyncInventory({ rootDir, hubDb, ownerId, query = {} } = {}) {
  const paths = getAntigravityPaths(rootDir);
  const projectsMap = loadProjectsMap(paths.projectsJson);
  const cacheMap = new Map();

  if (hubDb && ownerId) {
    const cacheRows = hubDb.all(
      'SELECT entity_type, entity_key, content_sha256, updated_at FROM backup_bundle_cache WHERE owner_id = ?',
      ownerId
    );
    for (const row of cacheRows) {
      cacheMap.set(`${row.entity_type}:${row.entity_key}`, row);
    }
  }

  // 1. Chats from conversation_summaries + IDE .pb fallback
  const chats = [];
  const seenChatKeys = new Set();
  const db = getSafeDb(null, rootDir);
  if (db) {
    const rows = db.all('SELECT * FROM conversation_summaries ORDER BY last_modified_time DESC');
    for (const row of rows) {
      const appDataDir = row.app_data_dir || 'antigravity-cli';
      const entityKey = `${appDataDir}:${row.conversation_id}`;
      seenChatKeys.add(entityKey);
      const workspaces = parseWorkspaceUris(row.workspace_uris);
      const projectName = workspaces.length > 0 ? resolveProjectName(workspaces[0], projectsMap) : '';
      const cacheEntry = cacheMap.get(`chat:${entityKey}`);
      chats.push({
        entityType: 'chat',
        entityKey,
        conversationId: row.conversation_id,
        appDataDir,
        title: row.title || row.conversation_id,
        parentConversationId: row.parent_conversation_id || '',
        nestingDepth: Number(row.nesting_depth || 0),
        stepCount: Number(row.step_count || 0),
        lastModifiedTime: row.last_modified_time || '',
        workspaceUris: workspaces,
        projectName,
        source: appDataDir === 'antigravity' ? 'ide' : 'cli',
        syncStatus: computeSyncStatus(cacheEntry, row.last_modified_time)
      });
    }
  }

  if (fs.existsSync(paths.ide.conversationsDir)) {
    for (const entry of fs.readdirSync(paths.ide.conversationsDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.pb')) continue;
      const conversationId = entry.name.slice(0, -3);
      const entityKey = `antigravity:${conversationId}`;
      if (seenChatKeys.has(entityKey)) continue;
      const stat = fs.statSync(path.join(paths.ide.conversationsDir, entry.name));
      const modifiedAt = stat.mtime.toISOString();
      const cacheEntry = cacheMap.get(`chat:${entityKey}`);
      chats.push({
        entityType: 'chat',
        entityKey,
        conversationId,
        appDataDir: 'antigravity',
        title: conversationId,
        parentConversationId: '',
        nestingDepth: 0,
        stepCount: 0,
        lastModifiedTime: modifiedAt,
        workspaceUris: [],
        projectName: '',
        source: 'ide',
        syncStatus: computeSyncStatus(cacheEntry, modifiedAt)
      });
    }
  }

  // 2. Artifacts
  const artifacts = [
    ...scanBrainArtifactsForDir(paths.cli.brainDir, 'antigravity-cli', cacheMap),
    ...scanBrainArtifactsForDir(paths.ide.brainDir, 'antigravity', cacheMap)
  ];

  // 3. Skills (all 4 user roots, excluding builtin/skills/)
  const skills = [];
  for (const rootInfo of getBackupSkillRoots({ rootDir })) {
    if (!fs.existsSync(rootInfo.dir)) continue;
    const entries = fs.readdirSync(rootInfo.dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      const skillDir = path.join(rootInfo.dir, entry.name);
      try {
        if (!fs.statSync(skillDir).isDirectory()) continue;
      } catch {
        continue;
      }
      const slug = entry.name;
      const entityKey = `${rootInfo.sourceRoot}:${slug}`;
      const skillMdPath = path.join(skillDir, 'SKILL.md');
      let name = slug;
      let description = '';
      let modifiedAt = fs.statSync(skillDir).mtime.toISOString();
      if (fs.existsSync(skillMdPath)) {
        const stat = fs.statSync(skillMdPath);
        modifiedAt = stat.mtime.toISOString();
        const parsed = parseSkillFrontmatter(fs.readFileSync(skillMdPath, 'utf8'));
        name = parsed.name || slug;
        description = parsed.description || '';
      }
      const cacheEntry = cacheMap.get(`skill:${entityKey}`);
      skills.push({
        entityType: 'skill',
        entityKey,
        slug,
        sourceRoot: rootInfo.sourceRoot,
        name,
        description,
        modifiedAt,
        syncStatus: computeSyncStatus(cacheEntry, modifiedAt)
      });
    }
  }

  // Optional query filters
  const q = typeof query.q === 'string' ? query.q.trim().toLowerCase() : '';
  const projectFilter = typeof query.project === 'string' ? query.project.trim().toLowerCase() : '';
  const sourceFilter = typeof query.source === 'string' ? query.source.trim().toLowerCase() : '';

  const filteredChats = chats.filter((c) => {
    if (q && !c.title.toLowerCase().includes(q) && !c.conversationId.toLowerCase().includes(q)) return false;
    if (projectFilter && c.projectName.toLowerCase() !== projectFilter) return false;
    if (sourceFilter && c.source !== sourceFilter) return false;
    return true;
  });

  const filteredArtifacts = artifacts.filter((a) => {
    if (q && !a.name.toLowerCase().includes(q) && !a.relativePath.toLowerCase().includes(q)) return false;
    return true;
  });

  const filteredSkills = skills.filter((s) => {
    if (q && !s.name.toLowerCase().includes(q) && !s.slug.toLowerCase().includes(q) && !s.description.toLowerCase().includes(q)) return false;
    if (sourceFilter && s.sourceRoot.toLowerCase() !== sourceFilter) return false;
    return true;
  });

  return {
    chats: filteredChats,
    artifacts: filteredArtifacts,
    skills: filteredSkills,
    summary: {
      chats: filteredChats.length,
      artifacts: filteredArtifacts.length,
      skills: filteredSkills.length
    }
  };
}
