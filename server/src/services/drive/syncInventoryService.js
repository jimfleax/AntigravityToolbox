import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getAntigravityPaths, getBackupSkillRoots } from '../../config/paths.js';
import { createConnection, onlineBackupSqlite } from '../../db/connection.js';
import { categorizeFile } from '../artifactService.js';
import { parseSkillFrontmatter } from '../skillService.js';
import { parseWorkspaceUris, loadProjectsMap, resolveProjectName } from '../projectService.js';
import { collectDirectoryEntries } from './bundlePackager.js';
import {
  assertCanonicalContainment,
  isPathWithinRoots,
  isValidConversationId
} from '../../utils/pathSecurity.js';

function safeFileSize(filePath) {
  try {
    return fs.statSync(filePath).size;
  } catch {
    return 0;
  }
}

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
    if (!isValidConversationId(conversationId)) continue;
    const convBrainDir = path.join(brainRoot, conversationId);
    let canonicalRoot;
    try {
      canonicalRoot = assertCanonicalContainment(convBrainDir, [brainRoot]);
    } catch {
      continue;
    }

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

export async function getSyncInventory({ rootDir, hubDb, ownerId, query = {}, db: providedDb = null } = {}) {
  const paths = getAntigravityPaths(rootDir);
  const projectsMap = loadProjectsMap(paths.projectsJson);
  const cacheMap = new Map();

  if (hubDb && ownerId) {
    const syncConfig = hubDb.get('SELECT encryption_enabled FROM sync_configs WHERE owner_id = ?', ownerId);
    const encryptedFlag = syncConfig?.encryption_enabled ? 1 : 0;
    const cacheRows = hubDb.all(
      'SELECT entity_type, entity_key, content_sha256, updated_at FROM backup_bundle_cache WHERE owner_id = ? AND encrypted = ?',
      ownerId,
      encryptedFlag
    );
    for (const row of cacheRows) {
      cacheMap.set(`${row.entity_type}:${row.entity_key}`, row);
    }
  }

  // 1. Chats from conversation_summaries (via online WAL-safe snapshot) + IDE .pb fallback
  const chats = [];
  const seenChatKeys = new Set();
  let db = providedDb;
  let tempSnapshotDir = null;
  let ownDb = false;

  try {
    if (!db && fs.existsSync(paths.cli.summariesDb)) {
      tempSnapshotDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-inv-db-'));
      const snapshotDbPath = path.join(tempSnapshotDir, 'conversation_summaries.db');
      await onlineBackupSqlite({
        srcPath: paths.cli.summariesDb,
        destPath: snapshotDbPath
      });
      db = createConnection({ path: snapshotDbPath, readonly: true });
      ownDb = true;
    }

    if (db) {
      const rows = db.all('SELECT * FROM conversation_summaries ORDER BY last_modified_time DESC');
      for (const row of rows) {
        const appDataDir = row.app_data_dir || 'antigravity-cli';
        const entityKey = `${appDataDir}:${row.conversation_id}`;
        seenChatKeys.add(entityKey);
        const workspaces = parseWorkspaceUris(row.workspace_uris);
        const projectName = workspaces.length > 0 ? resolveProjectName(workspaces[0], row.project_id, projectsMap) : '';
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
  } finally {
    if (ownDb && db) {
      try {
        db.close();
      } catch {}
    }
    if (tempSnapshotDir) {
      fs.rmSync(tempSnapshotDir, { recursive: true, force: true });
    }
  }

  if (fs.existsSync(paths.ide.conversationsDir)) {
    for (const entry of fs.readdirSync(paths.ide.conversationsDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.pb')) continue;
      const conversationId = entry.name.slice(0, -3);
      if (!isValidConversationId(conversationId)) continue;
      const pbPath = path.join(paths.ide.conversationsDir, entry.name);
      try {
        assertCanonicalContainment(pbPath, [paths.ide.conversationsDir]);
      } catch {
        continue;
      }
      const entityKey = `antigravity:${conversationId}`;
      if (seenChatKeys.has(entityKey)) continue;
      const stat = fs.statSync(pbPath);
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

  const chatTitleMap = new Map();
  const chatProjectMap = new Map();
  const subagentCounts = new Map();
  for (const chat of chats) {
    const key = `${chat.appDataDir}:${chat.conversationId}`;
    chatTitleMap.set(key, chat.title || chat.conversationId);
    if (chat.projectName) {
      chatProjectMap.set(key, chat.projectName);
    }
    if (chat.parentConversationId) {
      subagentCounts.set(chat.parentConversationId, (subagentCounts.get(chat.parentConversationId) || 0) + 1);
    }
  }

  const artifactBytesByChat = new Map();
  for (const art of artifacts) {
    const chatKey = `${art.appDataDir}:${art.conversationId}`;
    art.conversationTitle = chatTitleMap.get(chatKey) || art.conversationId;
    art.projectName = chatProjectMap.get(chatKey) || '';
    artifactBytesByChat.set(chatKey, (artifactBytesByChat.get(chatKey) || 0) + (Number(art.size) || 0));
  }

  for (const chat of chats) {
    const dirPaths = chat.appDataDir === 'antigravity' ? paths.ide : paths.cli;
    const pbBytes = safeFileSize(path.join(dirPaths.conversationsDir, `${chat.conversationId}.pb`));
    const annBytes = dirPaths.annotationsDir ? safeFileSize(path.join(dirPaths.annotationsDir, `${chat.conversationId}.pbtxt`)) : 0;
    const impBytes = dirPaths.implicitDir ? safeFileSize(path.join(dirPaths.implicitDir, `${chat.conversationId}.pb`)) : 0;
    const artBytes = artifactBytesByChat.get(chat.entityKey) || 0;
    chat.subagentCount = subagentCounts.get(chat.conversationId) || 0;
    chat.estimatedBytes = pbBytes + annBytes + impBytes + artBytes;
  }

  // 3. Skills (all 4 user roots, excluding builtin/skills/)
  const skills = [];
  for (const rootInfo of getBackupSkillRoots({ rootDir })) {
    if (!fs.existsSync(rootInfo.dir)) continue;
    const entries = fs.readdirSync(rootInfo.dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      const skillDir = path.join(rootInfo.dir, entry.name);
      let canonicalSkillDir;
      try {
        canonicalSkillDir = assertCanonicalContainment(skillDir, [rootInfo.dir]);
        if (!fs.statSync(canonicalSkillDir).isDirectory()) continue;
      } catch {
        continue;
      }
      const slug = entry.name;
      const entityKey = `${rootInfo.sourceRoot}:${slug}`;
      const isSymlink = entry.isSymbolicLink();
      let symlinkTarget = null;
      if (isSymlink) {
        try {
          symlinkTarget = fs.readlinkSync(skillDir);
        } catch {
          symlinkTarget = null;
        }
      }
      const skillMdPath = path.join(canonicalSkillDir, 'SKILL.md');
      let name = slug;
      let description = '';
      let modifiedAt = fs.statSync(canonicalSkillDir).mtime.toISOString();
      try {
        const canonicalSkillMd = assertCanonicalContainment(skillMdPath, [canonicalSkillDir]);
        const lstatMd = fs.lstatSync(canonicalSkillMd);
        if (lstatMd.isFile()) {
          modifiedAt = lstatMd.mtime.toISOString();
          const parsed = parseSkillFrontmatter(fs.readFileSync(canonicalSkillMd, 'utf8'));
          name = parsed.name || slug;
          description = parsed.description || '';
        }
      } catch {
        // SKILL.md missing, escaping symlink, or not a regular file
      }
      let fileCount = 0;
      let size = 0;
      try {
        const collected = collectDirectoryEntries(canonicalSkillDir, {
          allowedRoots: [canonicalSkillDir, rootInfo.dir]
        });
        fileCount = collected.files.length;
        size = collected.files.reduce((sum, f) => sum + (Number(f.size) || 0), 0);
      } catch {
        // ignore stat errors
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
        isSymlink,
        symlinkTarget,
        fileCount,
        size,
        syncStatus: computeSyncStatus(cacheEntry, modifiedAt)
      });
    }
  }

  // Optional query filters
  const q = typeof query.q === 'string' ? query.q.trim().toLowerCase() : '';
  const projectFilter = typeof query.project === 'string' ? query.project.trim().toLowerCase() : '';
  const sourceFilter = typeof query.source === 'string' ? query.source.trim().toLowerCase() : '';
  const categoryFilter = typeof query.category === 'string' ? query.category.trim().toLowerCase() : '';

  const filteredChats = chats.filter((c) => {
    if (q && !c.title.toLowerCase().includes(q) && !c.conversationId.toLowerCase().includes(q)) return false;
    if (projectFilter && c.projectName.toLowerCase() !== projectFilter) return false;
    if (sourceFilter && c.source !== sourceFilter) return false;
    return true;
  });

  const filteredArtifacts = artifacts.filter((a) => {
    if (q && !a.name.toLowerCase().includes(q) && !a.relativePath.toLowerCase().includes(q)) return false;
    if (categoryFilter && String(a.category || '').toLowerCase() !== categoryFilter) return false;
    return true;
  });

  const filteredSkills = skills.filter((s) => {
    if (q && !s.name.toLowerCase().includes(q) && !s.slug.toLowerCase().includes(q) && !s.description.toLowerCase().includes(q)) return false;
    if (sourceFilter && s.sourceRoot.toLowerCase() !== sourceFilter) return false;
    return true;
  });

  const estimatedTotalBytes =
    filteredChats.reduce((s, c) => s + Number(c.estimatedBytes || 0), 0) +
    filteredArtifacts.reduce((s, a) => s + Number(a.size || 0), 0) +
    filteredSkills.reduce((s, sk) => s + Number(sk.size || 0), 0);

  const summary = {
    chats: filteredChats.length,
    artifacts: filteredArtifacts.length,
    skills: filteredSkills.length,
    estimatedTotalBytes
  };

  if (query.summaryOnly === '1' || query.summaryOnly === 'true') {
    return {
      chats: [],
      artifacts: [],
      skills: [],
      summary
    };
  }

  return {
    chats: filteredChats,
    artifacts: filteredArtifacts,
    skills: filteredSkills,
    summary
  };
}
