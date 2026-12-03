import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  getAntigravityPaths,
  getBackupSkillRoots,
} from "../../config/paths.js";
import { createConnection, onlineBackupSqlite } from "../../db/connection.js";
import { categorizeFile } from "../artifactService.js";
import { parseSkillFrontmatter } from "../skillService.js";
import {
  parseWorkspaceUris,
  loadProjectsMap,
  resolveProjectName,
} from "../projectService.js";
import { shouldExcludeFromBundle } from "./bundlePackager.js";
import {
  assertCanonicalContainment,
  isPathWithinRoots,
  isValidConversationId,
} from "../../utils/pathSecurity.js";

const INVENTORY_CACHE_TTL_MS = 15 * 1000;
const inventoryCacheMap = new Map();
const inventoryInFlightMap = new Map();

export function clearSyncInventoryCache() {
  inventoryCacheMap.clear();
  inventoryInFlightMap.clear();
}

async function safeFileSize(filePath) {
  try {
    return (await fsp.stat(filePath)).size;
  } catch {
    return 0;
  }
}

async function countDirectoryFilesAndBytes(rootDir) {
  let fileCount = 0;
  let size = 0;

  async function walk(currentDir) {
    let entries;
    try {
      entries = await fsp.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      const relPosix = path
        .relative(rootDir, fullPath)
        .split(path.sep)
        .join("/");
      if (shouldExcludeFromBundle(relPosix, fullPath)) {
        continue;
      }

      let lstat;
      try {
        lstat = await fsp.lstat(fullPath);
      } catch {
        continue;
      }

      if (lstat.isSymbolicLink()) continue;
      if (lstat.isDirectory()) {
        await walk(fullPath);
        continue;
      }
      if (lstat.isFile()) {
        fileCount++;
        size += Number(lstat.size) || 0;
      }
    }
  }

  await walk(rootDir);
  return { fileCount, size };
}

function computeSyncStatus(cacheEntry, modifiedAt) {
  if (!cacheEntry) return "never_backed_up";
  if (!modifiedAt) return "backed_up";
  const modMs = Date.parse(modifiedAt);
  const cacheMs = Date.parse(cacheEntry.updated_at);
  if (!Number.isNaN(modMs) && !Number.isNaN(cacheMs) && modMs > cacheMs) {
    return "modified";
  }
  return "backed_up";
}

async function scanBrainArtifactsForDir(brainRoot, appDataDir, cacheMap) {
  const items = [];
  let convEntries;
  try {
    convEntries = await fsp.readdir(brainRoot, { withFileTypes: true });
  } catch {
    return items;
  }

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

    async function walk(dir) {
      let entries;
      try {
        entries = await fsp.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }

      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        const relPosix = path
          .relative(convBrainDir, fullPath)
          .split(path.sep)
          .join("/");
        if (
          relPosix === ".system_generated" ||
          relPosix.startsWith(".system_generated/")
        )
          continue;
        if (
          entry.name.endsWith(".metadata.json") ||
          entry.name.endsWith(".db-wal") ||
          entry.name.endsWith(".db-shm")
        )
          continue;

        let lstat;
        try {
          lstat = await fsp.lstat(fullPath);
        } catch {
          continue;
        }
        if (lstat.isSymbolicLink()) {
          try {
            const real = await fsp.realpath(fullPath);
            if (!isPathWithinRoots(real, [canonicalRoot])) continue;
          } catch {
            continue;
          }
        }
        if (lstat.isDirectory()) {
          await walk(fullPath);
          continue;
        }
        if (lstat.isFile()) {
          const entityKey = `${appDataDir}:${conversationId}:${relPosix}`;
          const modifiedAt = lstat.mtime.toISOString();
          const cacheEntry = cacheMap.get(`artifact:${entityKey}`);
          items.push({
            entityType: "artifact",
            entityKey,
            conversationId,
            appDataDir,
            relativePath: relPosix,
            name: entry.name,
            category: categorizeFile(
              entry.name,
              relPosix.startsWith("scratch/"),
            ),
            size: lstat.size,
            modifiedAt,
            syncStatus: computeSyncStatus(cacheEntry, modifiedAt),
          });
        }
      }
    }

    await walk(convBrainDir);
  }
  return items;
}

export async function getSyncInventory({
  rootDir,
  hubDb,
  ownerId,
  query = {},
  db: providedDb = null,
} = {}) {
  const paths = getAntigravityPaths(rootDir);
  const canUseCache =
    !providedDb && query.refresh !== "1" && query.refresh !== "true";
  const inventoryCacheKey = `${paths.geminiRoot}:${ownerId || "anon"}`;

  let rawInventory = null;
  if (canUseCache) {
    const cached = inventoryCacheMap.get(inventoryCacheKey);
    if (cached && Date.now() - cached.timestamp < INVENTORY_CACHE_TTL_MS) {
      rawInventory = cached.data;
    }
  }

  if (!rawInventory) {
    const runScan = async () => {
      const projectsMap = loadProjectsMap(paths.projectsJson);
      const cacheMap = new Map();

      if (hubDb && ownerId) {
        const syncConfig = hubDb.get(
          "SELECT encryption_enabled FROM sync_configs WHERE owner_id = ?",
          ownerId,
        );
        const encryptedFlag = syncConfig?.encryption_enabled ? 1 : 0;
        const cacheRows = hubDb.all(
          "SELECT entity_type, entity_key, content_sha256, updated_at FROM backup_bundle_cache WHERE owner_id = ? AND encrypted = ?",
          ownerId,
          encryptedFlag,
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
          tempSnapshotDir = fs.mkdtempSync(
            path.join(os.tmpdir(), "agy-inv-db-"),
          );
          const snapshotDbPath = path.join(
            tempSnapshotDir,
            "conversation_summaries.db",
          );
          await onlineBackupSqlite({
            srcPath: paths.cli.summariesDb,
            destPath: snapshotDbPath,
          });
          db = createConnection({ path: snapshotDbPath, readonly: true });
          ownDb = true;
        }

        if (db) {
          const rows = db.all(
            "SELECT * FROM conversation_summaries ORDER BY last_modified_time DESC",
          );
          for (const row of rows) {
            const appDataDir = row.app_data_dir || "antigravity-cli";
            const entityKey = `${appDataDir}:${row.conversation_id}`;
            seenChatKeys.add(entityKey);
            const workspaces = parseWorkspaceUris(row.workspace_uris);
            const projectName =
              workspaces.length > 0
                ? resolveProjectName(workspaces[0], row.project_id, projectsMap)
                : "";
            const cacheEntry = cacheMap.get(`chat:${entityKey}`);
            chats.push({
              entityType: "chat",
              entityKey,
              conversationId: row.conversation_id,
              appDataDir,
              title: row.title || row.conversation_id,
              parentConversationId: row.parent_conversation_id || "",
              nestingDepth: Number(row.nesting_depth || 0),
              stepCount: Number(row.step_count || 0),
              lastModifiedTime: row.last_modified_time || "",
              workspaceUris: workspaces,
              projectName,
              source: appDataDir === "antigravity" ? "ide" : "cli",
              syncStatus: computeSyncStatus(cacheEntry, row.last_modified_time),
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
          await fsp.rm(tempSnapshotDir, { recursive: true, force: true });
        }
      }

      let ideEntries;
      try {
        ideEntries = await fsp.readdir(paths.ide.conversationsDir, {
          withFileTypes: true,
        });
      } catch {
        ideEntries = [];
      }
      for (const entry of ideEntries) {
        if (
          !entry.isFile() ||
          (!entry.name.endsWith(".pb") && !entry.name.endsWith(".db"))
        ) {
          continue;
        }
        const conversationId = entry.name.slice(0, -3);
        if (!isValidConversationId(conversationId)) continue;
        const trajPath = path.join(paths.ide.conversationsDir, entry.name);
        try {
          assertCanonicalContainment(trajPath, [paths.ide.conversationsDir]);
        } catch {
          continue;
        }
        const entityKey = `antigravity:${conversationId}`;
        if (seenChatKeys.has(entityKey)) continue;
        seenChatKeys.add(entityKey);
        let stat;
        try {
          stat = await fsp.stat(trajPath);
        } catch {
          continue;
        }
        const modifiedAt = stat.mtime.toISOString();
        const cacheEntry = cacheMap.get(`chat:${entityKey}`);
        chats.push({
          entityType: "chat",
          entityKey,
          conversationId,
          appDataDir: "antigravity",
          title: conversationId,
          parentConversationId: "",
          nestingDepth: 0,
          stepCount: 0,
          lastModifiedTime: modifiedAt,
          workspaceUris: [],
          projectName: "",
          source: "ide",
          syncStatus: computeSyncStatus(cacheEntry, modifiedAt),
        });
      }

      // 2. Artifacts
      const [cliArtifacts, ideArtifacts] = await Promise.all([
        scanBrainArtifactsForDir(
          paths.cli.brainDir,
          "antigravity-cli",
          cacheMap,
        ),
        scanBrainArtifactsForDir(paths.ide.brainDir, "antigravity", cacheMap),
      ]);
      const artifacts = [...cliArtifacts, ...ideArtifacts];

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
          subagentCounts.set(
            chat.parentConversationId,
            (subagentCounts.get(chat.parentConversationId) || 0) + 1,
          );
        }
      }

      const artifactBytesByChat = new Map();
      for (const art of artifacts) {
        const chatKey = `${art.appDataDir}:${art.conversationId}`;
        art.conversationTitle = chatTitleMap.get(chatKey) || art.conversationId;
        art.projectName = chatProjectMap.get(chatKey) || "";
        artifactBytesByChat.set(
          chatKey,
          (artifactBytesByChat.get(chatKey) || 0) + (Number(art.size) || 0),
        );
      }

      await Promise.all(
        chats.map(async (chat) => {
          const dirPaths =
            chat.appDataDir === "antigravity" ? paths.ide : paths.cli;
          const [pbBytes, annBytes, impBytes] = await Promise.all([
            safeFileSize(
              path.join(dirPaths.conversationsDir, `${chat.conversationId}.pb`),
            ),
            dirPaths.annotationsDir
              ? safeFileSize(
                  path.join(
                    dirPaths.annotationsDir,
                    `${chat.conversationId}.pbtxt`,
                  ),
                )
              : Promise.resolve(0),
            dirPaths.implicitDir
              ? safeFileSize(
                  path.join(dirPaths.implicitDir, `${chat.conversationId}.pb`),
                )
              : Promise.resolve(0),
          ]);
          const artBytes = artifactBytesByChat.get(chat.entityKey) || 0;
          chat.subagentCount = subagentCounts.get(chat.conversationId) || 0;
          chat.estimatedBytes = pbBytes + annBytes + impBytes + artBytes;
        }),
      );

      // 3. Skills (all 4 user roots, excluding builtin/skills/)
      const skills = [];
      for (const rootInfo of getBackupSkillRoots({ rootDir })) {
        let entries;
        try {
          entries = await fsp.readdir(rootInfo.dir, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const entry of entries) {
          if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
          const skillDir = path.join(rootInfo.dir, entry.name);
          let canonicalSkillDir;
          let skillDirStat;
          try {
            canonicalSkillDir = assertCanonicalContainment(skillDir, [
              rootInfo.dir,
            ]);
            skillDirStat = await fsp.stat(canonicalSkillDir);
            if (!skillDirStat.isDirectory()) continue;
          } catch {
            continue;
          }
          const slug = entry.name;
          const entityKey = `${rootInfo.sourceRoot}:${slug}`;
          const isSymlink = entry.isSymbolicLink();
          let symlinkTarget = null;
          if (isSymlink) {
            try {
              symlinkTarget = await fsp.readlink(skillDir);
            } catch {
              symlinkTarget = null;
            }
          }
          const skillMdPath = path.join(canonicalSkillDir, "SKILL.md");
          let name = slug;
          let description = "";
          let modifiedAt = skillDirStat.mtime.toISOString();
          try {
            const canonicalSkillMd = assertCanonicalContainment(skillMdPath, [
              canonicalSkillDir,
            ]);
            const lstatMd = await fsp.lstat(canonicalSkillMd);
            if (lstatMd.isFile()) {
              modifiedAt = lstatMd.mtime.toISOString();
              const parsed = parseSkillFrontmatter(
                await fsp.readFile(canonicalSkillMd, "utf8"),
              );
              name = parsed.name || slug;
              description = parsed.description || "";
            }
          } catch {
            // SKILL.md missing, escaping symlink, or not a regular file
          }
          let fileCount = 0;
          let size = 0;
          try {
            const stats = await countDirectoryFilesAndBytes(canonicalSkillDir);
            fileCount = stats.fileCount;
            size = stats.size;
          } catch {
            // ignore stat errors
          }
          const cacheEntry = cacheMap.get(`skill:${entityKey}`);
          skills.push({
            entityType: "skill",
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
            syncStatus: computeSyncStatus(cacheEntry, modifiedAt),
          });
        }
      }

      const scanned = { chats, artifacts, skills };
      if (canUseCache) {
        inventoryCacheMap.set(inventoryCacheKey, {
          timestamp: Date.now(),
          data: scanned,
        });
      }
      return scanned;
    };

    if (canUseCache) {
      let inFlight = inventoryInFlightMap.get(inventoryCacheKey);
      if (!inFlight) {
        inFlight = runScan().finally(() => {
          if (inventoryInFlightMap.get(inventoryCacheKey) === inFlight) {
            inventoryInFlightMap.delete(inventoryCacheKey);
          }
        });
        inventoryInFlightMap.set(inventoryCacheKey, inFlight);
      }
      rawInventory = await inFlight;
    } else {
      rawInventory = await runScan();
    }
  }

  const { chats, artifacts, skills } = rawInventory;

  // Optional query filters
  const q = typeof query.q === "string" ? query.q.trim().toLowerCase() : "";
  const projectFilter =
    typeof query.project === "string" ? query.project.trim().toLowerCase() : "";
  const sourceFilter =
    typeof query.source === "string" ? query.source.trim().toLowerCase() : "";
  const categoryFilter =
    typeof query.category === "string"
      ? query.category.trim().toLowerCase()
      : "";

  const filteredChats = chats.filter((c) => {
    if (
      q &&
      !c.title.toLowerCase().includes(q) &&
      !c.conversationId.toLowerCase().includes(q)
    )
      return false;
    if (projectFilter && c.projectName.toLowerCase() !== projectFilter)
      return false;
    if (sourceFilter && c.source !== sourceFilter) return false;
    return true;
  });

  const filteredArtifacts = artifacts.filter((a) => {
    if (
      q &&
      !a.name.toLowerCase().includes(q) &&
      !a.relativePath.toLowerCase().includes(q)
    )
      return false;
    if (
      categoryFilter &&
      String(a.category || "").toLowerCase() !== categoryFilter
    )
      return false;
    return true;
  });

  const filteredSkills = skills.filter((s) => {
    if (
      q &&
      !s.name.toLowerCase().includes(q) &&
      !s.slug.toLowerCase().includes(q) &&
      !s.description.toLowerCase().includes(q)
    )
      return false;
    if (sourceFilter && s.sourceRoot.toLowerCase() !== sourceFilter)
      return false;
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
    estimatedTotalBytes,
  };

  if (query.summaryOnly === "1" || query.summaryOnly === "true") {
    return {
      chats: [],
      artifacts: [],
      skills: [],
      summary,
    };
  }

  return {
    chats: filteredChats,
    artifacts: filteredArtifacts,
    skills: filteredSkills,
    summary,
  };
}
