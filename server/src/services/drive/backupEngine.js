import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  getAntigravityPaths,
  getBackupSkillRoots,
  resolveAnnotationsPath,
  resolveBrainDirPath,
  resolveConversationDbPath,
  resolveImplicitPath,
} from "../../config/paths.js";
import { createConnection, onlineBackupSqlite } from "../../db/connection.js";
import { categorizeFile } from "../artifactService.js";
import { loadProjectsMap, parseWorkspaceUris } from "../projectService.js";
import { parseSkillFrontmatter } from "../skillService.js";
import {
  assertCanonicalContainment,
  assertValidConversationId,
} from "../../utils/pathSecurity.js";
import { createHttpError } from "../../utils/httpError.js";
import {
  OAuthNotConfiguredError,
  TokenRevokedError,
} from "../../utils/oauth/google.js";

function truncateUtf8(str, maxBytes) {
  const buf = Buffer.from(String(str || ""), "utf8");
  if (buf.length <= maxBytes) return buf.toString("utf8");
  let end = maxBytes;
  while (end > 0 && (buf[end] & 0xc0) === 0x80) {
    end -= 1;
  }
  return buf.subarray(0, end).toString("utf8");
}
import {
  classifySymlink,
  packageDirectoryBundle,
  prepareBundleMetadata,
  shouldExcludeFromBundle,
} from "./bundlePackager.js";
import { getSyncInventory } from "./syncInventoryService.js";

function throwIfAborted(signal) {
  if (signal?.aborted) {
    throw Object.assign(new Error("Aborted"), { name: "AbortError" });
  }
}

async function readStreamToString(stream) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

function buildChatSubagentClosure(chats, initialChatInputs, includeSubagents) {
  const byEntityKey = new Map();
  const byConvId = new Map();
  const childrenByParent = new Map();

  for (const c of chats) {
    byEntityKey.set(c.entityKey, c);
    if (!byConvId.has(c.conversationId)) {
      byConvId.set(c.conversationId, []);
    }
    byConvId.get(c.conversationId).push(c);

    if (c.parentConversationId) {
      if (!childrenByParent.has(c.parentConversationId)) {
        childrenByParent.set(c.parentConversationId, []);
      }
      childrenByParent.get(c.parentConversationId).push(c);
    }
  }

  const visitedKeys = new Set();
  const selected = [];
  const queue = [];

  const enqueueChat = (chat) => {
    if (!chat || visitedKeys.has(chat.entityKey)) return;
    visitedKeys.add(chat.entityKey);
    selected.push(chat);
    queue.push(chat);
  };

  for (const input of initialChatInputs) {
    if (!input || typeof input !== "string") continue;
    if (byEntityKey.has(input)) {
      enqueueChat(byEntityKey.get(input));
    } else if (byConvId.has(input)) {
      for (const chat of byConvId.get(input)) {
        enqueueChat(chat);
      }
    }
  }

  while (queue.length > 0) {
    const current = queue.shift();
    if (!includeSubagents) continue;
    for (const child of childrenByParent.get(current.conversationId) || []) {
      enqueueChat(child);
    }
  }

  return selected;
}

function copyBrainTreeSafely(brainDir, destBrainDir, brainRoot) {
  const symlinks = [];
  const canonicalBrainDir = assertCanonicalContainment(brainDir, [brainRoot], {
    allowNonExistent: true,
  });
  if (!fs.existsSync(canonicalBrainDir)) return symlinks;
  fs.mkdirSync(destBrainDir, { recursive: true });
  const allowedRoots = [canonicalBrainDir];

  function walk(currentDir) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      const relPosix = path
        .relative(canonicalBrainDir, fullPath)
        .split(path.sep)
        .join("/");
      if (shouldExcludeFromBundle(relPosix)) continue;

      const lstat = fs.lstatSync(fullPath);
      if (lstat.isSymbolicLink()) {
        symlinks.push(
          classifySymlink(fullPath, canonicalBrainDir, allowedRoots),
        );
        continue;
      }
      if (lstat.isDirectory()) {
        fs.mkdirSync(path.join(destBrainDir, relPosix), { recursive: true });
        walk(fullPath);
        continue;
      }
      if (lstat.isFile()) {
        const destFile = path.join(destBrainDir, relPosix);
        fs.mkdirSync(path.dirname(destFile), { recursive: true });
        fs.copyFileSync(fullPath, destFile);
      }
    }
  }

  walk(canonicalBrainDir);
  return symlinks;
}

async function stageChatBundle({
  chat,
  db,
  paths,
  projectsMap,
  stageDir,
  rootDir,
}) {
  fs.mkdirSync(stageDir, { recursive: true });
  const { conversationId, appDataDir } = chat;
  assertValidConversationId(conversationId);

  let summaryRow = null;
  if (db) {
    summaryRow = db.get(
      "SELECT * FROM conversation_summaries WHERE conversation_id = ?",
      conversationId,
    );
  }

  const rawSummary = summaryRow?.raw_summary ?? null;
  const scalarSummary = summaryRow
    ? { ...summaryRow }
    : { conversation_id: conversationId, app_data_dir: appDataDir };
  delete scalarSummary.raw_summary;

  const metaObj = {
    bundleFormatVersion: 1,
    conversationId,
    appDataDir,
    summary: scalarSummary,
    hasRawSummary: Boolean(rawSummary),
  };
  fs.writeFileSync(
    path.join(stageDir, "meta.json"),
    JSON.stringify(metaObj, null, 2),
  );

  if (rawSummary) {
    const buf = Buffer.isBuffer(rawSummary)
      ? rawSummary
      : Buffer.from(rawSummary);
    fs.writeFileSync(path.join(stageDir, "raw_summary.bin"), buf);
  }

  if (db) {
    const hasTable = (tableName) =>
      Boolean(
        db.get(
          "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?",
          tableName,
        ),
      );

    if (hasTable("conversations_fts")) {
      const ftsRows = db.all(
        "SELECT * FROM conversations_fts WHERE conversation_id = ? ORDER BY chunk_index ASC",
        conversationId,
      );
      const serializedFts = ftsRows.map((row) => {
        const userBuf = row.user_step_byte_offsets
          ? Buffer.from(row.user_step_byte_offsets)
          : null;
        const agentBuf = row.agent_step_byte_offsets
          ? Buffer.from(row.agent_step_byte_offsets)
          : null;
        return {
          ...row,
          user_step_byte_offsets: userBuf ? userBuf.toString("base64") : null,
          user_step_byte_offsets_len: userBuf ? userBuf.length : 0,
          agent_step_byte_offsets: agentBuf
            ? agentBuf.toString("base64")
            : null,
          agent_step_byte_offsets_len: agentBuf ? agentBuf.length : 0,
        };
      });
      fs.writeFileSync(
        path.join(stageDir, "fts_chunks.json"),
        JSON.stringify(serializedFts, null, 2),
      );
    } else {
      fs.writeFileSync(path.join(stageDir, "fts_chunks.json"), "[]");
    }

    if (hasTable("conversation_parents")) {
      const parentRow = db.get(
        "SELECT conversation_id, parent_id FROM conversation_parents WHERE conversation_id = ?",
        conversationId,
      );
      if (parentRow) {
        fs.writeFileSync(
          path.join(stageDir, "parent_link.json"),
          JSON.stringify(parentRow, null, 2),
        );
      }
    }
  }

  const convDir =
    appDataDir === "antigravity"
      ? paths.ide.conversationsDir
      : paths.cli.conversationsDir;
  const chatDbPath = resolveConversationDbPath(
    conversationId,
    appDataDir,
    rootDir,
  );
  const safeChatDbPath = assertCanonicalContainment(chatDbPath, [convDir], {
    allowNonExistent: true,
  });
  if (fs.existsSync(safeChatDbPath)) {
    await onlineBackupSqlite({
      srcPath: safeChatDbPath,
      destPath: path.join(stageDir, "trajectory.db"),
    });
  }

  const chatPbPath = path.join(convDir, `${conversationId}.pb`);
  const safeChatPbPath = assertCanonicalContainment(chatPbPath, [convDir], {
    allowNonExistent: true,
  });
  if (fs.existsSync(safeChatPbPath) && fs.lstatSync(safeChatPbPath).isFile()) {
    fs.copyFileSync(safeChatPbPath, path.join(stageDir, "trajectory.pb"));
  }

  const annotationsPath = resolveAnnotationsPath(
    conversationId,
    appDataDir,
    rootDir,
  );
  const safeAnnotationsPath = assertCanonicalContainment(
    annotationsPath,
    [path.dirname(annotationsPath)],
    {
      allowNonExistent: true,
    },
  );
  if (
    fs.existsSync(safeAnnotationsPath) &&
    fs.lstatSync(safeAnnotationsPath).isFile()
  ) {
    fs.copyFileSync(
      safeAnnotationsPath,
      path.join(stageDir, "annotations.pbtxt"),
    );
  }

  const implicitPath = resolveImplicitPath(conversationId, appDataDir, rootDir);
  const safeImplicitPath = assertCanonicalContainment(
    implicitPath,
    [path.dirname(implicitPath)],
    {
      allowNonExistent: true,
    },
  );
  if (
    fs.existsSync(safeImplicitPath) &&
    fs.lstatSync(safeImplicitPath).isFile()
  ) {
    fs.copyFileSync(safeImplicitPath, path.join(stageDir, "implicit.pb"));
  }

  const brainDir = resolveBrainDirPath(conversationId, appDataDir, rootDir);
  const brainRoot =
    appDataDir === "antigravity" ? paths.ide.brainDir : paths.cli.brainDir;
  const symlinks = copyBrainTreeSafely(
    brainDir,
    path.join(stageDir, "brain"),
    brainRoot,
  );
  fs.writeFileSync(
    path.join(stageDir, "symlinks.json"),
    JSON.stringify(symlinks, null, 2),
  );

  const workspaceUris = parseWorkspaceUris(
    summaryRow?.workspace_uris || chat.workspaceUris,
  );
  const matchedProjects = {};
  for (const wsPath of workspaceUris) {
    if (projectsMap[wsPath]) {
      matchedProjects[wsPath] = projectsMap[wsPath];
    }
  }
  fs.writeFileSync(
    path.join(stageDir, "project_refs.json"),
    JSON.stringify({ projects: matchedProjects }, null, 2),
  );

  return {
    metaObj,
    matchedProjects,
    workspaceUris: summaryRow?.workspace_uris
      ? (() => {
          try {
            return JSON.parse(summaryRow.workspace_uris);
          } catch {
            return [];
          }
        })()
      : chat.workspaceUris || [],
  };
}

function stageArtifactBundle({ artifact, stageDir, rootDir }) {
  fs.mkdirSync(stageDir, { recursive: true });
  const brainDir = resolveBrainDirPath(
    artifact.conversationId,
    artifact.appDataDir,
    rootDir,
  );
  const safeFile = assertCanonicalContainment(
    path.join(brainDir, artifact.relativePath),
    [brainDir],
    {
      lexicalErrorCode: "FORBIDDEN_PATH",
      notFoundCode: "ARTIFACT_NOT_FOUND",
    },
  );

  const destFile = path.join(stageDir, "files", artifact.relativePath);
  fs.mkdirSync(path.dirname(destFile), { recursive: true });
  fs.copyFileSync(safeFile, destFile);

  const companionMeta = `${safeFile}.metadata.json`;
  let hasCompanionMetadata = false;
  if (fs.existsSync(companionMeta)) {
    const safeMeta = assertCanonicalContainment(companionMeta, [brainDir]);
    fs.copyFileSync(safeMeta, `${destFile}.metadata.json`);
    hasCompanionMetadata = true;
  }

  const metaObj = {
    bundleFormatVersion: 1,
    entityType: "artifact",
    entityKey: artifact.entityKey,
    conversationId: artifact.conversationId,
    appDataDir: artifact.appDataDir,
    relativePath: artifact.relativePath,
    category:
      artifact.category ||
      categorizeFile(
        artifact.name,
        artifact.relativePath.startsWith("scratch/"),
      ),
    name: artifact.name,
    size: artifact.size,
    modifiedAt: artifact.modifiedAt,
    hasCompanionMetadata,
  };
  fs.writeFileSync(
    path.join(stageDir, "artifact_meta.json"),
    JSON.stringify(metaObj, null, 2),
  );
  return { metaObj };
}

function stageSkillBundle({ skill, stageDir, rootDir }) {
  fs.mkdirSync(stageDir, { recursive: true });
  const roots = getBackupSkillRoots({ rootDir });
  const rootEntry = roots.find((r) => r.sourceRoot === skill.sourceRoot);
  if (!rootEntry) {
    throw createHttpError(
      404,
      "SKILL_NOT_FOUND",
      `Skill root not found: ${skill.sourceRoot}`,
    );
  }
  if (
    !skill.slug ||
    typeof skill.slug !== "string" ||
    skill.slug.includes("/") ||
    skill.slug.includes("\\") ||
    skill.slug.includes("\0") ||
    skill.slug === "." ||
    skill.slug === ".."
  ) {
    throw createHttpError(400, "INVALID_PATH", "Invalid skill slug");
  }
  const skillDir = path.join(rootEntry.dir, skill.slug);
  const canonicalSkillDir = assertCanonicalContainment(
    skillDir,
    [rootEntry.dir],
    {
      lexicalErrorCode: "FORBIDDEN_PATH",
      notFoundCode: "SKILL_NOT_FOUND",
    },
  );
  if (!fs.statSync(canonicalSkillDir).isDirectory()) {
    throw createHttpError(
      404,
      "SKILL_NOT_FOUND",
      `Skill directory not found: ${skill.slug}`,
    );
  }

  const filesDest = path.join(stageDir, "files");
  fs.mkdirSync(filesDest, { recursive: true });

  const symlinks = [];
  const allowedRoots = [canonicalSkillDir, rootEntry.dir];

  function walk(currentDir) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      const relPosix = path
        .relative(canonicalSkillDir, fullPath)
        .split(path.sep)
        .join("/");
      if (shouldExcludeFromBundle(relPosix)) continue;
      const lstat = fs.lstatSync(fullPath);
      if (lstat.isSymbolicLink()) {
        symlinks.push(
          classifySymlink(fullPath, canonicalSkillDir, allowedRoots),
        );
        continue;
      }
      if (lstat.isDirectory()) {
        fs.mkdirSync(path.join(filesDest, relPosix), { recursive: true });
        walk(fullPath);
        continue;
      }
      if (lstat.isFile()) {
        const destFile = path.join(filesDest, relPosix);
        fs.mkdirSync(path.dirname(destFile), { recursive: true });
        fs.copyFileSync(fullPath, destFile);
      }
    }
  }

  walk(canonicalSkillDir);

  let name = skill.name || skill.slug;
  let description = skill.description || "";
  const skillMdPath = path.join(canonicalSkillDir, "SKILL.md");
  try {
    const canonicalSkillMd = assertCanonicalContainment(skillMdPath, [
      canonicalSkillDir,
    ]);
    const lstatMd = fs.lstatSync(canonicalSkillMd);
    if (lstatMd.isFile()) {
      const parsed = parseSkillFrontmatter(
        fs.readFileSync(canonicalSkillMd, "utf8"),
      );
      name = parsed.name || name;
      description = parsed.description || description;
    }
  } catch {
    // Ignore missing, directory, or escaping symlink SKILL.md
  }

  const metaObj = {
    bundleFormatVersion: 1,
    entityType: "skill",
    entityKey: skill.entityKey,
    slug: skill.slug,
    sourceRoot: skill.sourceRoot,
    name,
    description,
    symlinks,
  };
  fs.writeFileSync(
    path.join(stageDir, "skill_meta.json"),
    JSON.stringify(metaObj, null, 2),
  );
  return { metaObj };
}

export async function executeBackupJob({
  ownerId,
  selectionMode = "all",
  chatIds = [],
  artifactIds = [],
  skillKeys = [],
  includeSubagents = true,
  passphrase = null,
  canary = null,
  encryptionEnabled = false,
  rootDir,
  hubDb,
  driveAdapter,
  signal,
  updateProgress,
}) {
  throwIfAborted(signal);

  const paths = getAntigravityPaths(rootDir);
  const projectsMap = loadProjectsMap(paths.projectsJson);
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-backup-stage-"));
  let db = null;

  try {
    if (fs.existsSync(paths.cli.summariesDb)) {
      const snapshotDbPath = path.join(
        workDir,
        "conversation_summaries.snapshot.db",
      );
      await onlineBackupSqlite({
        srcPath: paths.cli.summariesDb,
        destPath: snapshotDbPath,
      });
      db = createConnection({ path: snapshotDbPath, readonly: true });
    }

    const inventory = await getSyncInventory({ rootDir, hubDb, ownerId, db });

    const artifactByKey = new Map(
      inventory.artifacts.map((a) => [a.entityKey, a]),
    );
    const skillByKey = new Map(inventory.skills.map((s) => [s.entityKey, s]));

    let selectedChats = [];
    let selectedArtifacts = [];
    let selectedSkills = [];

    if (selectionMode === "all") {
      selectedChats = inventory.chats;
      selectedArtifacts = inventory.artifacts;
      selectedSkills = inventory.skills;
    } else {
      selectedChats = buildChatSubagentClosure(
        inventory.chats,
        chatIds,
        includeSubagents,
      );
      for (const aKey of new Set(artifactIds)) {
        const found = artifactByKey.get(aKey);
        if (found) selectedArtifacts.push(found);
      }
      for (const sKey of new Set(skillKeys)) {
        const found = skillByKey.get(sKey);
        if (found) selectedSkills.push(found);
      }
    }

    const totalItems =
      selectedChats.length + selectedArtifacts.length + selectedSkills.length;
    const snapshotId = `snap_${new Date()
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d+Z$/, "Z")}_${crypto.randomBytes(3).toString("hex")}`;
    const createdAt = new Date().toISOString();

    updateProgress?.({
      phase: "preparing",
      total: totalItems,
      completed: 0,
      uploadedBundles: 0,
      reusedBundles: 0,
    });

    const rootFolderId = await driveAdapter.ensureRootFolder(ownerId);
    const snapshotsFolderId = await driveAdapter.getOrCreateSubfolder(
      ownerId,
      rootFolderId,
      "snapshots",
    );
    const bundlesFolderId = await driveAdapter.getOrCreateSubfolder(
      ownerId,
      rootFolderId,
      "bundles",
    );
    const chatsFolderId = await driveAdapter.getOrCreateSubfolder(
      ownerId,
      bundlesFolderId,
      "chats",
    );
    const artifactsFolderId = await driveAdapter.getOrCreateSubfolder(
      ownerId,
      bundlesFolderId,
      "artifacts",
    );
    const skillsFolderId = await driveAdapter.getOrCreateSubfolder(
      ownerId,
      bundlesFolderId,
      "skills",
    );

    const manifestProjects = {};
    const manifestItems = [];
    let uploadedBundles = 0;
    let reusedBundles = 0;
    let totalArchiveBytes = 0;
    let bytesTransferred = 0;
    let completed = 0;

    const encryptedFlag = encryptionEnabled ? 1 : 0;

    const processItem = async (
      entityType,
      item,
      stageFn,
      parentBaseFolderId,
      subfolderSlug,
    ) => {
      throwIfAborted(signal);
      updateProgress?.({
        phase: "packaging",
        currentItem: item.entityKey,
        completed,
        total: totalItems,
      });

      const itemStageDir = path.join(workDir, `stage-${completed}`);
      const itemOutDir = path.join(workDir, `out-${completed}`);
      fs.mkdirSync(itemOutDir, { recursive: true });

      const staged = await stageFn(itemStageDir);
      if (staged.matchedProjects) {
        Object.assign(manifestProjects, staged.matchedProjects);
      }

      const precomputed = prepareBundleMetadata({
        stagingDir: itemStageDir,
        metadataObj: staged.metaObj,
      });

      throwIfAborted(signal);

      const cached = hubDb.get(
        `SELECT content_sha256, drive_file_id, bundle_bytes FROM backup_bundle_cache
         WHERE owner_id = ? AND entity_type = ? AND entity_key = ? AND encrypted = ?`,
        ownerId,
        entityType,
        item.entityKey,
        encryptedFlag,
      );

      let driveFileId = null;
      let archiveBytes = 0;

      if (cached && cached.content_sha256 === precomputed.contentSha256) {
        const existsRemotely = await driveAdapter.verifyFileExists(
          ownerId,
          cached.drive_file_id,
        );
        if (existsRemotely) {
          driveFileId = cached.drive_file_id;
          archiveBytes = Number(
            cached.bundle_bytes || precomputed.uncompressedBytes,
          );
          reusedBundles += 1;
        } else {
          hubDb.run(
            `DELETE FROM backup_bundle_cache
             WHERE owner_id = ? AND entity_type = ? AND entity_key = ? AND encrypted = ?`,
            ownerId,
            entityType,
            item.entityKey,
            encryptedFlag,
          );
        }
      }

      if (!driveFileId) {
        const pkg = await packageDirectoryBundle({
          stagingDir: itemStageDir,
          outDir: itemOutDir,
          baseName: "bundle",
          metadataObj: staged.metaObj,
          passphrase: encryptionEnabled ? passphrase : null,
          precomputed,
        });

        throwIfAborted(signal);
        updateProgress?.({ phase: "uploading", currentItem: item.entityKey });
        const targetSubfolderId = await driveAdapter.getOrCreateSubfolder(
          ownerId,
          parentBaseFolderId,
          subfolderSlug,
        );
        const ext = encryptionEnabled ? ".tar.gz.enc" : ".tar.gz";
        const uploadRes = await driveAdapter.uploadBundle(ownerId, {
          filePath: pkg.archivePath,
          fileName: `${precomputed.contentSha256}${ext}`,
          mimeType: encryptionEnabled
            ? "application/octet-stream"
            : "application/gzip",
          parentFolderId: targetSubfolderId,
          appProperties: {
            hubManaged: "true",
            kind: "bundle",
            entityType,
            sha256: precomputed.contentSha256,
          },
          onProgress: (ev) => {
            updateProgress?.({
              bytesTransferred: bytesTransferred + (ev?.bytesTransferred || 0),
            });
          },
          signal,
        });

        driveFileId = uploadRes.driveFileId;
        archiveBytes = uploadRes.size || pkg.archiveBytes;
        uploadedBundles += 1;
        bytesTransferred += archiveBytes;

        hubDb.run(
          `INSERT INTO backup_bundle_cache (
            owner_id, entity_type, entity_key, content_sha256, encrypted, drive_file_id, bundle_bytes, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(owner_id, entity_type, entity_key, encrypted) DO UPDATE SET
            content_sha256 = excluded.content_sha256,
            drive_file_id = excluded.drive_file_id,
            bundle_bytes = excluded.bundle_bytes,
            updated_at = excluded.updated_at`,
          ownerId,
          entityType,
          item.entityKey,
          precomputed.contentSha256,
          encryptedFlag,
          driveFileId,
          archiveBytes,
          new Date().toISOString(),
        );
      }

      totalArchiveBytes += archiveBytes;
      completed += 1;
      updateProgress?.({
        completed,
        total: totalItems,
        uploadedBundles,
        reusedBundles,
        bytesTransferred,
        totalBytes: totalArchiveBytes,
      });

      if (entityType === "chat") {
        manifestItems.push({
          entityType: "chat",
          entityKey: item.entityKey,
          conversationId: item.conversationId,
          appDataDir: item.appDataDir,
          title: item.title,
          parentConversationId: item.parentConversationId || "",
          nestingDepth: Number(item.nestingDepth || 0),
          stepCount: Number(item.stepCount || 0),
          lastModifiedTime: item.lastModifiedTime || "",
          workspaceUris: staged.workspaceUris || [],
          contentSha256: precomputed.contentSha256,
          archiveBytes,
          uncompressedBytes: precomputed.uncompressedBytes,
          encrypted: encryptionEnabled,
          driveFileId,
        });
      } else if (entityType === "artifact") {
        manifestItems.push({
          entityType: "artifact",
          entityKey: item.entityKey,
          conversationId: item.conversationId,
          appDataDir: item.appDataDir,
          relativePath: item.relativePath,
          name: item.name,
          category: item.category,
          modifiedAt: item.modifiedAt,
          contentSha256: precomputed.contentSha256,
          archiveBytes,
          uncompressedBytes: precomputed.uncompressedBytes,
          encrypted: encryptionEnabled,
          driveFileId,
        });
      } else {
        manifestItems.push({
          entityType: "skill",
          entityKey: item.entityKey,
          slug: item.slug,
          sourceRoot: item.sourceRoot,
          name: item.name,
          description: item.description,
          modifiedAt: item.modifiedAt,
          contentSha256: precomputed.contentSha256,
          archiveBytes,
          uncompressedBytes: precomputed.uncompressedBytes,
          encrypted: encryptionEnabled,
          driveFileId,
        });
      }
    };

    for (const chat of selectedChats) {
      await processItem(
        "chat",
        chat,
        (stageDir) =>
          stageChatBundle({ chat, db, paths, projectsMap, stageDir, rootDir }),
        chatsFolderId,
        chat.conversationId,
      );
    }

    for (const artifact of selectedArtifacts) {
      const artifactKeyHash = crypto
        .createHash("sha256")
        .update(artifact.entityKey)
        .digest("hex")
        .slice(0, 12);
      await processItem(
        "artifact",
        artifact,
        (stageDir) => stageArtifactBundle({ artifact, stageDir, rootDir }),
        artifactsFolderId,
        `${artifact.conversationId}__${artifactKeyHash}`,
      );
    }

    for (const skill of selectedSkills) {
      await processItem(
        "skill",
        skill,
        (stageDir) => stageSkillBundle({ skill, stageDir, rootDir }),
        skillsFolderId,
        `${skill.sourceRoot}__${skill.slug}`,
      );
    }

    throwIfAborted(signal);

    const categories = [];
    if (selectedChats.length > 0) categories.push("chats");
    if (selectedArtifacts.length > 0) categories.push("artifacts");
    if (selectedSkills.length > 0) categories.push("skills");

    const manifest = {
      manifestVersion: 1,
      snapshotId,
      createdAt,
      machine: {
        hostname: os.hostname(),
        platform: process.platform,
        geminiRoot: paths.geminiRoot,
      },
      selection: {
        mode: selectionMode,
        includeSubagents,
        categories,
      },
      encryption: {
        enabled: encryptionEnabled,
        algorithm: "aes-256-gcm-scrypt-v1",
        canary: encryptionEnabled ? canary : null,
      },
      schemaCompatibility: {
        searchSchemaVersion: 3,
        supportedAppDataDirs: ["antigravity-cli", "antigravity"],
      },
      projects: manifestProjects,
      items: manifestItems,
      totals: {
        chats: selectedChats.length,
        artifacts: selectedArtifacts.length,
        skills: selectedSkills.length,
        uploadedBundles,
        reusedBundles,
        totalArchiveBytes,
      },
    };

    const isoSafe = createdAt.replace(/:/g, "-");
    const manifestFilePath = path.join(
      workDir,
      `${isoSafe}_${snapshotId}.manifest.json`,
    );
    fs.writeFileSync(manifestFilePath, JSON.stringify(manifest, null, 2));

    const manifestUpload = await driveAdapter.uploadBundle(ownerId, {
      filePath: manifestFilePath,
      fileName: `${isoSafe}_${snapshotId}.manifest.json`,
      mimeType: "application/json",
      parentFolderId: snapshotsFolderId,
      appProperties: {
        hubManaged: "true",
        kind: "manifest",
        snapshotId,
        schemaVersion: "1",
        machineHostname: truncateUtf8(os.hostname(), 64),
        selectionMode: String(selectionMode),
        encrypted: encryptedFlag ? "true" : "false",
        chatCount: String(selectedChats.length),
        artifactCount: String(selectedArtifacts.length),
        skillCount: String(selectedSkills.length),
        totalBytes: String(totalArchiveBytes),
      },
      signal,
    });

    const completedAt = new Date().toISOString();
    hubDb.run(
      `INSERT INTO backup_snapshots (
        snapshot_id, owner_id, drive_manifest_file_id, selection_mode, encrypted,
        chat_count, artifact_count, skill_count, uploaded_bundles, reused_bundles,
        total_bytes, status, created_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?)`,
      snapshotId,
      ownerId,
      manifestUpload.driveFileId,
      selectionMode,
      encryptedFlag,
      selectedChats.length,
      selectedArtifacts.length,
      selectedSkills.length,
      uploadedBundles,
      reusedBundles,
      totalArchiveBytes,
      createdAt,
      completedAt,
    );

    return {
      snapshotId,
      driveManifestFileId: manifestUpload.driveFileId,
      manifest,
    };
  } finally {
    if (db) {
      try {
        db.close();
      } catch {}
    }
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

export async function listSnapshots({ hubDb, driveAdapter, ownerId }) {
  const localRows = hubDb.all(
    "SELECT * FROM backup_snapshots WHERE owner_id = ? ORDER BY created_at DESC",
    ownerId,
  );
  const localById = new Map(localRows.map((r) => [r.snapshot_id, r]));

  let remoteFiles = [];
  let networkOnline = true;
  try {
    remoteFiles = await driveAdapter.listManifests(ownerId);
  } catch (err) {
    if (
      err instanceof TokenRevokedError ||
      err instanceof OAuthNotConfiguredError ||
      err?.code === "INTEGRATION_NOT_CONNECTED" ||
      err?.code === "OAUTH_NOT_CONFIGURED" ||
      err?.code === "CRYPTO_DECRYPT_ERROR" ||
      err?.name === "TokenRevokedError"
    ) {
      throw err;
    }
    networkOnline = false;
  }

  const snapshots = [];
  const seenIds = new Set();

  for (const rf of remoteFiles) {
    const sid = rf.appProperties?.snapshotId || rf.id;
    seenIds.add(sid);
    const local = localById.get(sid);
    const props = rf.appProperties || {};
    snapshots.push({
      snapshotId: sid,
      driveManifestFileId: rf.id,
      name: rf.name,
      machineName: props.machineHostname || os.hostname(),
      createdAt: local?.created_at || rf.modifiedTime,
      completedAt: local?.completed_at || rf.modifiedTime,
      selectionMode: local?.selection_mode || props.selectionMode || "unknown",
      encrypted: local ? Boolean(local.encrypted) : props.encrypted === "true",
      chatCount:
        local?.chat_count ??
        (props.chatCount !== undefined ? Number(props.chatCount) : null),
      artifactCount:
        local?.artifact_count ??
        (props.artifactCount !== undefined
          ? Number(props.artifactCount)
          : null),
      skillCount:
        local?.skill_count ??
        (props.skillCount !== undefined ? Number(props.skillCount) : null),
      uploadedBundles: local?.uploaded_bundles ?? null,
      reusedBundles: local?.reused_bundles ?? null,
      totalBytes:
        local?.total_bytes ??
        (props.totalBytes !== undefined
          ? Number(props.totalBytes)
          : Number(rf.size || 0)),
      status: local?.status || "remote",
    });
  }

  if (!networkOnline) {
    for (const r of localRows) {
      if (seenIds.has(r.snapshot_id)) continue;
      snapshots.push({
        snapshotId: r.snapshot_id,
        driveManifestFileId: r.drive_manifest_file_id,
        createdAt: r.created_at,
        completedAt: r.completed_at,
        selectionMode: r.selection_mode,
        encrypted: Boolean(r.encrypted),
        chatCount: r.chat_count,
        artifactCount: r.artifact_count,
        skillCount: r.skill_count,
        uploadedBundles: r.uploaded_bundles,
        reusedBundles: r.reused_bundles,
        totalBytes: r.total_bytes,
        status: r.status,
      });
    }
  }

  return { snapshots, networkOnline };
}

export async function getSnapshotManifest({
  driveAdapter,
  ownerId,
  snapshotId,
}) {
  const remoteFiles = await driveAdapter.listManifests(ownerId);
  const match = remoteFiles.find(
    (f) => f.appProperties?.snapshotId === snapshotId || f.id === snapshotId,
  );
  if (!match) {
    throw createHttpError(
      404,
      "SNAPSHOT_NOT_FOUND",
      `Snapshot "${snapshotId}" not found`,
    );
  }
  const stream = await driveAdapter.downloadStream(ownerId, match.id);
  const jsonText = await readStreamToString(stream);
  return {
    driveManifestFileId: match.id,
    manifest: JSON.parse(jsonText),
  };
}

export async function verifySnapshot({ driveAdapter, ownerId, snapshotId }) {
  const { manifest } = await getSnapshotManifest({
    driveAdapter,
    ownerId,
    snapshotId,
  });
  const uniqueById = new Map();
  for (const item of manifest.items || []) {
    if (item.driveFileId && !uniqueById.has(item.driveFileId)) {
      uniqueById.set(item.driveFileId, item);
    }
  }

  const metaByFileId = new Map();
  if (
    uniqueById.size > 10 &&
    typeof driveAdapter.listManagedFiles === "function"
  ) {
    const managedFiles = await driveAdapter.listManagedFiles(ownerId, {
      kind: "bundle",
    });
    for (const file of managedFiles || []) {
      if (file?.id) {
        metaByFileId.set(file.id, file);
      }
    }
  }

  const remainingIds = [];
  for (const driveFileId of uniqueById.keys()) {
    if (!metaByFileId.has(driveFileId)) {
      remainingIds.push(driveFileId);
    }
  }

  const VERIFY_CONCURRENCY = 10;
  for (let i = 0; i < remainingIds.length; i += VERIFY_CONCURRENCY) {
    const chunk = remainingIds.slice(i, i + VERIFY_CONCURRENCY);
    const metas = await Promise.all(
      chunk.map((id) => driveAdapter.getFileMetadata(ownerId, id)),
    );
    for (let j = 0; j < chunk.length; j += 1) {
      metaByFileId.set(chunk[j], metas[j]);
    }
  }

  const missing = [];
  const mismatched = [];
  let validFiles = 0;

  for (const [driveFileId, item] of uniqueById.entries()) {
    const meta = metaByFileId.get(driveFileId);
    if (!meta || meta.trashed) {
      missing.push({ driveFileId, entityKey: item.entityKey });
      continue;
    }
    const remoteSize = Number(meta.size);
    if (
      item.archiveBytes !== undefined &&
      remoteSize !== Number(item.archiveBytes)
    ) {
      mismatched.push({
        driveFileId,
        entityKey: item.entityKey,
        expectedBytes: Number(item.archiveBytes),
        actualBytes: remoteSize,
      });
      continue;
    }
    validFiles += 1;
  }

  return {
    snapshotId,
    verified: missing.length === 0 && mismatched.length === 0,
    totalItems: (manifest.items || []).length,
    checkedFiles: uniqueById.size,
    validFiles,
    missing,
    mismatched,
  };
}

export async function deleteSnapshot({
  hubDb,
  driveAdapter,
  ownerId,
  snapshotId,
}) {
  const remoteFiles = await driveAdapter.listManifests(ownerId);
  const targetFile = remoteFiles.find(
    (f) => f.appProperties?.snapshotId === snapshotId || f.id === snapshotId,
  );
  if (!targetFile) {
    throw createHttpError(
      404,
      "SNAPSHOT_NOT_FOUND",
      `Snapshot "${snapshotId}" not found`,
    );
  }

  const targetStream = await driveAdapter.downloadStream(
    ownerId,
    targetFile.id,
  );
  const targetManifest = JSON.parse(await readStreamToString(targetStream));

  const remainingRefCounts = new Map();
  for (const rf of remoteFiles) {
    if (rf.id === targetFile.id) continue;
    const s = await driveAdapter.downloadStream(ownerId, rf.id);
    const m = JSON.parse(await readStreamToString(s));
    for (const item of m.items || []) {
      if (item.driveFileId) {
        remainingRefCounts.set(
          item.driveFileId,
          (remainingRefCounts.get(item.driveFileId) || 0) + 1,
        );
      }
    }
  }

  const targetFileIds = new Set(
    (targetManifest.items || []).map((i) => i.driveFileId).filter(Boolean),
  );
  const bundlesToDelete = [];
  let preservedSharedBundleCount = 0;

  for (const fid of targetFileIds) {
    if ((remainingRefCounts.get(fid) || 0) === 0) {
      bundlesToDelete.push(fid);
    } else {
      preservedSharedBundleCount += 1;
    }
  }

  await driveAdapter.deleteFiles(ownerId, [targetFile.id, ...bundlesToDelete]);

  const resolvedSnapshotId = targetManifest?.snapshotId || snapshotId;
  hubDb.transaction(() => {
    hubDb.run(
      "DELETE FROM backup_snapshots WHERE (snapshot_id = ? OR snapshot_id = ?) AND owner_id = ?",
      resolvedSnapshotId,
      snapshotId,
      ownerId,
    );
    for (const fid of bundlesToDelete) {
      hubDb.run(
        "DELETE FROM backup_bundle_cache WHERE owner_id = ? AND drive_file_id = ?",
        ownerId,
        fid,
      );
    }
  });

  return {
    snapshotId,
    deletedManifestId: targetFile.id,
    deletedBundleCount: bundlesToDelete.length,
    preservedSharedBundleCount,
  };
}
