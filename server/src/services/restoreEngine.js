import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import {
  getAntigravityPaths,
  getBackupSkillRoots,
  resolveAnnotationsPath,
  resolveBrainDirPath,
  resolveConversationDbPath,
  resolveImplicitPath,
} from "../config/paths.js";
import {
  closeSummariesConnections,
  getSummariesDb,
  getWritableDb,
  removeWalSidecars,
  verifySqliteIntegrity,
} from "../db/connection.js";
import { readRollbackRetentionFromDb } from "../db/hubConnection.js";
import { verifyPassphraseCanary } from "../utils/crypto.js";
import { createHttpError } from "../utils/httpError.js";
import { redactSecrets } from "../utils/oauth/google.js";
import {
  assertCanonicalContainment,
  assertValidConversationId,
  resolveExistingEntryInDir,
} from "../utils/pathSecurity.js";
import { clearArtifactCache } from "./artifactService.js";
import { getSnapshotManifest } from "./drive/backupEngine.js";
import { getHeldInodes, isLockFileHeld } from "./presenceLockService.js";
import { loadProjectsMap } from "./projectService.js";
import { downloadAndVerifyBundle } from "./restore/restoreArchive.js";
import {
  copyDirWithoutSymlinks,
  resolveSafeArtifactTarget,
  resolveSafeSkillDir,
  throwIfAborted,
} from "./restore/restoreFsUtils.js";
import {
  detectUnmappedPrefixes,
  mergeProjectsJsonAdditive,
  validatePathRemaps,
} from "./restore/restoreRemapper.js";
import {
  captureRollbackSnapshot,
  pruneStaleRollbackDirs,
  replayRollbackSnapshot,
} from "./restore/restoreRollback.js";
import {
  applyRestoredChatsTransaction,
  ensureSummariesSchema,
  readLocalSummariesMap,
  verifyPostRestoreDb,
} from "./restore/restoreSqlite.js";
import { clearStorageCache } from "./systemService.js";

const MAX_ENTITY_KEYS = 10_000;
const VALID_CONFLICT_POLICIES = new Set(["skip", "overwrite_newer", "force"]);
const VALID_ITEM_OVERRIDES = new Set([
  "skip",
  "overwrite",
  "overwrite_newer",
  "force",
]);

function assertDriveConnected(hubDb, ownerId) {
  const userRow = hubDb.get(
    "SELECT drive_refresh_token_enc FROM users WHERE owner_id = ?",
    ownerId,
  );
  if (!userRow?.drive_refresh_token_enc) {
    throw createHttpError(
      400,
      "INTEGRATION_NOT_CONNECTED",
      "Google Drive is not connected",
    );
  }
}

export function validateRestorePreviewInput(body = {}) {
  const {
    snapshotId,
    selectionMode,
    entityKeys,
    conflictPolicy = "skip",
    passphrase,
  } = body || {};
  if (typeof snapshotId !== "string" || !snapshotId.trim()) {
    throw createHttpError(400, "VALIDATION_ERROR", "snapshotId is required");
  }
  if (selectionMode !== "all" && selectionMode !== "selected") {
    throw createHttpError(
      400,
      "VALIDATION_ERROR",
      "selectionMode must be 'all' or 'selected'",
    );
  }
  if (!VALID_CONFLICT_POLICIES.has(conflictPolicy)) {
    throw createHttpError(
      400,
      "VALIDATION_ERROR",
      "conflictPolicy must be 'skip', 'overwrite_newer', or 'force'",
    );
  }

  let normalizedKeys = [];
  if (entityKeys !== undefined) {
    if (
      !Array.isArray(entityKeys) ||
      entityKeys.length > MAX_ENTITY_KEYS ||
      !entityKeys.every((k) => typeof k === "string")
    ) {
      throw createHttpError(
        400,
        "VALIDATION_ERROR",
        `entityKeys must be an array of at most ${MAX_ENTITY_KEYS} strings`,
      );
    }
    normalizedKeys = entityKeys;
  }
  if (selectionMode === "selected" && normalizedKeys.length === 0) {
    throw createHttpError(
      400,
      "VALIDATION_ERROR",
      "entityKeys must be non-empty when selectionMode is 'selected'",
    );
  }
  if (passphrase !== undefined && typeof passphrase !== "string") {
    throw createHttpError(
      400,
      "VALIDATION_ERROR",
      "passphrase must be a string",
    );
  }

  return {
    snapshotId: snapshotId.trim(),
    selectionMode,
    entityKeys: normalizedKeys,
    conflictPolicy,
    passphrase: passphrase || null,
  };
}

export function validateRestoreExecuteInput(body = {}) {
  const { planId, conflictPolicy, pathRemaps, itemOverrides, passphrase } =
    body || {};
  if (typeof planId !== "string" || !planId.trim()) {
    throw createHttpError(400, "VALIDATION_ERROR", "planId is required");
  }
  if (!VALID_CONFLICT_POLICIES.has(conflictPolicy)) {
    throw createHttpError(
      400,
      "VALIDATION_ERROR",
      "conflictPolicy must be 'skip', 'overwrite_newer', or 'force'",
    );
  }
  const normalizedRemaps = validatePathRemaps(pathRemaps);

  const normalizedOverrides = {};
  if (itemOverrides !== undefined) {
    if (
      !itemOverrides ||
      typeof itemOverrides !== "object" ||
      Array.isArray(itemOverrides)
    ) {
      throw createHttpError(
        400,
        "VALIDATION_ERROR",
        "itemOverrides must be a key-value map",
      );
    }
    for (const [k, v] of Object.entries(itemOverrides)) {
      if (!VALID_ITEM_OVERRIDES.has(v)) {
        throw createHttpError(
          400,
          "VALIDATION_ERROR",
          `Invalid itemOverrides value "${v}" for "${k}"; expected 'skip', 'overwrite', 'overwrite_newer', or 'force'`,
        );
      }
      normalizedOverrides[k] = v;
    }
  }
  if (passphrase !== undefined && typeof passphrase !== "string") {
    throw createHttpError(
      400,
      "VALIDATION_ERROR",
      "passphrase must be a string",
    );
  }

  return {
    planId: planId.trim(),
    conflictPolicy,
    pathRemaps: normalizedRemaps,
    itemOverrides: normalizedOverrides,
    passphrase: passphrase || null,
  };
}

function getLockPid(
  conversationId,
  rootDir,
  { heldInodes, procLocksPath } = {},
) {
  const safeCid = assertValidConversationId(conversationId);
  const paths = getAntigravityPaths(rootDir);
  const safeLockPath = resolveExistingEntryInDir(
    paths.cli.presenceDir,
    `${safeCid}.lock`,
  );
  if (!safeLockPath) {
    return { locked: false, pid: null };
  }
  const resolvedInodes =
    heldInodes !== undefined ? heldInodes : getHeldInodes(procLocksPath);
  const locked = isLockFileHeld(safeLockPath, {
    heldInodes: resolvedInodes,
    procLocksPath,
    allowedRoots: [paths.cli.presenceDir],
  });
  if (!locked) {
    return { locked: false, pid: null };
  }
  let pid = null;
  try {
    const canonicalPresence = fs.realpathSync(paths.cli.presenceDir);
    const presencePrefix = canonicalPresence.endsWith(path.sep)
      ? canonicalPresence
      : canonicalPresence + path.sep;
    if (
      safeLockPath === canonicalPresence ||
      safeLockPath.startsWith(presencePrefix)
    ) {
      const stat = fs.statSync(safeLockPath);
      if (resolvedInodes?.pids instanceof Map) {
        pid = resolvedInodes.pids.get(stat.ino) ?? null;
      }
    }
  } catch {}
  return { locked: true, pid };
}

function localItemExists(item, localSummaries, paths, rootDir) {
  if (item.entityType === "chat") {
    const cid = assertValidConversationId(item.conversationId);
    const appDataDir = item.appDataDir || "antigravity-cli";
    const convDir =
      appDataDir === "antigravity"
        ? paths.ide.conversationsDir
        : paths.cli.conversationsDir;
    const hasRow = localSummaries.has(cid);
    const hasDb = fs.existsSync(
      resolveConversationDbPath(cid, appDataDir, rootDir),
    );
    const hasPb = fs.existsSync(path.join(convDir, `${cid}.pb`));
    const hasBrain = fs.existsSync(
      resolveBrainDirPath(cid, appDataDir, rootDir),
    );
    return {
      exists: hasRow || hasDb || hasPb || hasBrain,
      localRow: localSummaries.get(cid) || null,
      hasDiskDb: hasDb,
      hasBrainDir: hasBrain,
    };
  }
  if (item.entityType === "artifact") {
    const { safeTargetFile } = resolveSafeArtifactTarget({
      conversationId: item.conversationId,
      appDataDir: item.appDataDir,
      relativePath: item.relativePath,
      paths,
      resolveBrainDirPathFn: resolveBrainDirPath,
      rootDir,
    });
    const exists = fs.existsSync(safeTargetFile);
    return { exists, localRow: null, hasDiskDb: false, hasBrainDir: exists };
  }
  if (item.entityType === "skill") {
    const roots = getBackupSkillRoots({ rootDir });
    const rootEntry = roots.find((r) => r.sourceRoot === item.sourceRoot);
    const exists = Boolean(
      rootEntry && fs.existsSync(resolveSafeSkillDir(item.slug, rootEntry)),
    );
    return { exists, localRow: null, hasDiskDb: false, hasBrainDir: false };
  }
  return {
    exists: false,
    localRow: null,
    hasDiskDb: false,
    hasBrainDir: false,
  };
}

export async function previewRestore({
  ownerId,
  snapshotId,
  selectionMode,
  entityKeys = [],
  conflictPolicy = "skip",
  passphrase = null,
  hubDb,
  driveAdapter,
  rootDir,
  restorePlanStore,
  heldInodes,
  procLocksPath,
}) {
  assertDriveConnected(hubDb, ownerId);
  const paths = getAntigravityPaths(rootDir);
  const { driveManifestFileId, manifest } = await getSnapshotManifest({
    driveAdapter,
    ownerId,
    snapshotId,
  });

  if (
    manifest?.manifestVersion !== 1 ||
    Number(manifest?.schemaCompatibility?.searchSchemaVersion ?? 3) > 3
  ) {
    throw createHttpError(
      400,
      "UNSUPPORTED_SCHEMA",
      "Snapshot manifest schema version is not supported",
    );
  }

  const encryptionEnabled = Boolean(manifest.encryption?.enabled);
  const canary = manifest.encryption?.canary || null;
  if (encryptionEnabled) {
    if (!passphrase) {
      throw createHttpError(
        400,
        "PASSPHRASE_REQUIRED",
        "Passphrase is required to preview encrypted snapshot",
      );
    }
    if (canary && !verifyPassphraseCanary(canary, passphrase)) {
      throw createHttpError(
        400,
        "INVALID_PASSPHRASE",
        "Incorrect encryption passphrase for snapshot",
      );
    }
  }

  const allItems = Array.isArray(manifest.items) ? manifest.items : [];
  let selectedItems = allItems;
  if (selectionMode === "selected") {
    const wanted = new Set(entityKeys);
    selectedItems = allItems.filter(
      (item) =>
        wanted.has(item.entityKey) ||
        (item.conversationId && wanted.has(item.conversationId)),
    );
  }

  const localSummaries = readLocalSummariesMap(paths.cli.summariesDb);
  const resolvedInodes =
    heldInodes !== undefined ? heldInodes : getHeldInodes(procLocksPath);
  const selectedChatIds = new Set(
    selectedItems
      .filter((i) => i.entityType === "chat")
      .map((i) => i.conversationId),
  );

  const classification = {
    new: [],
    conflicts: [],
    blocked: [],
    orphanedSubagents: [],
  };

  for (const item of selectedItems) {
    if (item.entityType === "chat") {
      const lockInfo = getLockPid(item.conversationId, rootDir, {
        heldInodes: resolvedInodes,
        procLocksPath,
      });
      if (lockInfo.locked) {
        classification.blocked.push({
          ...item,
          code: "BLOCKED_ACTIVE_LOCK",
          pid: lockInfo.pid,
        });
        continue;
      }
      if (
        item.parentConversationId &&
        !selectedChatIds.has(item.parentConversationId) &&
        !localSummaries.has(item.parentConversationId)
      ) {
        classification.orphanedSubagents.push(item);
      }
    }

    const localState = localItemExists(item, localSummaries, paths, rootDir);
    if (localState.exists) {
      classification.conflicts.push({
        ...item,
        local: localState.localRow
          ? {
              stepCount: Number(localState.localRow.step_count || 0),
              lastModifiedTime: localState.localRow.last_modified_time || "",
              hasDiskDb: localState.hasDiskDb,
              hasBrainDir: localState.hasBrainDir,
            }
          : {
              stepCount: 0,
              lastModifiedTime: "",
              hasDiskDb: localState.hasDiskDb,
              hasBrainDir: localState.hasBrainDir,
            },
      });
    } else {
      classification.new.push(item);
    }
  }

  const warnings = [];
  if (classification.orphanedSubagents.length > 0) {
    warnings.push({
      code: "ORPHANED_SUBAGENT_PARENT",
      message: `${classification.orphanedSubagents.length} selected subagent chat(s) reference a parent chat not present locally or in the restore selection`,
      items: classification.orphanedSubagents.map((i) => i.entityKey),
    });
  }

  const localProjectsMap = loadProjectsMap(paths.projectsJson);
  const { unmappedPrefixes, suggestedRemaps } = detectUnmappedPrefixes({
    items: selectedItems,
    manifestProjects: manifest.projects || {},
    localProjectsMap,
  });

  const plan = restorePlanStore.savePlan({
    ownerId,
    snapshotId: manifest.snapshotId || snapshotId,
    driveManifestFileId,
    manifest,
    selectedItems,
    classification,
    warnings,
    unmappedPrefixes,
    suggestedRemaps,
    conflictPolicy,
    encryptionEnabled,
    canary,
  });

  return {
    planId: plan.planId,
    snapshotId: plan.snapshotId,
    expiresAt: plan.expiresAt,
    encryptionEnabled,
    summary: {
      totalSelected: selectedItems.length,
      newCount: classification.new.length,
      conflictCount: classification.conflicts.length,
      blockedCount: classification.blocked.length,
      orphanedSubagentCount: classification.orphanedSubagents.length,
      unmappedPrefixCount: unmappedPrefixes.length,
    },
    items: classification,
    warnings,
    unmappedPrefixes,
    suggestedRemaps,
  };
}

function shouldApplyItem(item, classification, conflictPolicy, itemOverrides) {
  if (classification.blocked.some((b) => b.entityKey === item.entityKey)) {
    return { apply: false, reason: "blocked" };
  }
  const conflictEntry = classification.conflicts.find(
    (c) => c.entityKey === item.entityKey,
  );
  if (!conflictEntry) {
    return { apply: true, isUpdate: false };
  }
  const effectivePolicy = itemOverrides[item.entityKey] || conflictPolicy;
  if (effectivePolicy === "skip") {
    return { apply: false, reason: "skipped" };
  }
  if (effectivePolicy === "force" || effectivePolicy === "overwrite") {
    return { apply: true, isUpdate: true };
  }
  if (effectivePolicy === "overwrite_newer") {
    const backupMs =
      Date.parse(item.lastModifiedTime || item.modifiedAt || "") || 0;
    const localMs =
      Date.parse(conflictEntry.local?.lastModifiedTime || "") || 0;
    if (backupMs > localMs) {
      return { apply: true, isUpdate: true };
    }
    return { apply: false, reason: "skipped" };
  }
  return { apply: false, reason: "skipped" };
}

function swapChatFiles({ item, extractDir, paths, rootDir }) {
  const cid = item.conversationId;
  assertValidConversationId(cid);
  const appDataDir = item.appDataDir || "antigravity-cli";
  const convDir =
    appDataDir === "antigravity"
      ? paths.ide.conversationsDir
      : paths.cli.conversationsDir;
  const brainRoot =
    appDataDir === "antigravity" ? paths.ide.brainDir : paths.cli.brainDir;
  const annDir =
    appDataDir === "antigravity"
      ? paths.ide.annotationsDir
      : paths.cli.annotationsDir;
  const impDir =
    appDataDir === "antigravity"
      ? paths.ide.implicitDir
      : paths.cli.implicitDir;

  const stagedDb = path.join(extractDir, "trajectory.db");
  if (fs.existsSync(stagedDb)) {
    fs.mkdirSync(convDir, { recursive: true });
    const targetDb = assertCanonicalContainment(
      resolveConversationDbPath(cid, appDataDir, rootDir),
      [convDir],
      {
        allowNonExistent: true,
      },
    );
    // CRITICAL WAL CLEANUP before placing restored <id>.db
    removeWalSidecars(targetDb);
    fs.copyFileSync(stagedDb, targetDb);
  }

  const stagedPb = path.join(extractDir, "trajectory.pb");
  if (fs.existsSync(stagedPb)) {
    fs.mkdirSync(convDir, { recursive: true });
    const targetPb = assertCanonicalContainment(
      path.join(convDir, `${cid}.pb`),
      [convDir],
      {
        allowNonExistent: true,
      },
    );
    fs.copyFileSync(stagedPb, targetPb);
  }

  const stagedAnn = path.join(extractDir, "annotations.pbtxt");
  if (fs.existsSync(stagedAnn)) {
    fs.mkdirSync(annDir, { recursive: true });
    const targetAnn = assertCanonicalContainment(
      resolveAnnotationsPath(cid, appDataDir, rootDir),
      [annDir],
      {
        allowNonExistent: true,
      },
    );
    fs.copyFileSync(stagedAnn, targetAnn);
  }

  const stagedImp = path.join(extractDir, "implicit.pb");
  if (fs.existsSync(stagedImp)) {
    fs.mkdirSync(impDir, { recursive: true });
    const targetImp = assertCanonicalContainment(
      resolveImplicitPath(cid, appDataDir, rootDir),
      [impDir],
      {
        allowNonExistent: true,
      },
    );
    fs.copyFileSync(stagedImp, targetImp);
  }

  const stagedBrain = path.join(extractDir, "brain");
  if (fs.existsSync(stagedBrain)) {
    fs.mkdirSync(brainRoot, { recursive: true });
    const targetBrain = assertCanonicalContainment(
      resolveBrainDirPath(cid, appDataDir, rootDir),
      [brainRoot],
      {
        allowNonExistent: true,
      },
    );
    fs.rmSync(targetBrain, { recursive: true, force: true });
    copyDirWithoutSymlinks(stagedBrain, targetBrain);
  }
}

export async function executeRestore({
  restoreId = `rest_${crypto.randomUUID()}`,
  ownerId,
  plan,
  conflictPolicy,
  pathRemaps = [],
  itemOverrides = {},
  passphrase = null,
  hubDb,
  driveAdapter,
  rootDir,
  heldInodes,
  procLocksPath,
  beforeCommitHook = null,
  signal,
  updateProgress,
}) {
  const paths = getAntigravityPaths(rootDir);
  const createdAt = new Date().toISOString();

  hubDb.run(
    `INSERT INTO restore_jobs (
      restore_id, owner_id, snapshot_id, conflict_policy, path_remaps_json,
      rollback_dir, status, created_at
    ) VALUES (?, ?, ?, ?, ?, NULL, 'running', ?)`,
    restoreId,
    ownerId,
    plan.snapshotId,
    conflictPolicy,
    JSON.stringify(pathRemaps),
    createdAt,
  );

  const stagingRoot = path.join(paths.hub.stagingDir, restoreId);
  fs.mkdirSync(stagingRoot, { recursive: true });

  let insertedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  let blockedCount = plan.classification.blocked.length;
  let rollbackDir = null;

  try {
    const toApply = [];
    for (const item of plan.selectedItems) {
      const decision = shouldApplyItem(
        item,
        plan.classification,
        conflictPolicy,
        itemOverrides,
      );
      if (!decision.apply) {
        if (decision.reason === "skipped") skippedCount += 1;
        continue;
      }
      toApply.push({ item, isUpdate: decision.isUpdate });
    }

    // Stage 2: Download, verify SHA-256, decrypt, audit tar, and extract
    updateProgress?.({
      phase: "downloading",
      total: toApply.length,
      completed: 0,
    });
    const stagedItems = [];
    for (let i = 0; i < toApply.length; i += 1) {
      throwIfAborted(signal);
      const { item, isUpdate } = toApply[i];
      updateProgress?.({
        phase: "verifying",
        currentItem: item.entityKey,
        completed: i,
        total: toApply.length,
      });
      const itemWorkDir = path.join(stagingRoot, `item-${i}`);
      const extracted = await downloadAndVerifyBundle({
        ownerId,
        item,
        driveAdapter,
        workDir: itemWorkDir,
        passphrase,
        signal,
      });
      stagedItems.push({ item, isUpdate, ...extracted });
    }

    // Stage 3: Capture local pre-restore rollback snapshot BEFORE Stage 4+ mutations/checks
    updateProgress?.({ phase: "snapshotting_rollback" });
    const rb = await captureRollbackSnapshot({
      restoreId,
      ownerId,
      snapshotId: plan.snapshotId,
      toApply,
      paths,
      rootDir,
    });
    rollbackDir = rb.rollbackDir;
    hubDb.run(
      "UPDATE restore_jobs SET rollback_dir = ? WHERE restore_id = ?",
      rollbackDir,
      restoreId,
    );

    // Stages 4–7 wrapped in automatic Stage 8 rollback on any fault!
    try {
      // Stage 4: Integrity check every staged <id>.db
      updateProgress?.({ phase: "validating_sqlite" });
      for (const staged of stagedItems) {
        if (staged.item.entityType === "chat") {
          const stagedDb = path.join(staged.extractDir, "trajectory.db");
          if (fs.existsSync(stagedDb)) {
            const check = verifySqliteIntegrity(stagedDb, { full: true });
            if (!check.ok) {
              const err = createHttpError(
                400,
                "INTEGRITY_CHECK_FAILED",
                `Staged SQLite integrity check failed for ${staged.item.conversationId}: ${check.result}`,
              );
              err.integrityFailed = true;
              throw err;
            }
          }
        }
      }

      // Stage 5: TOCTOU lock check, WAL/SHM cleanup, file swaps & additive projects.json merge
      updateProgress?.({ phase: "swapping_files" });
      const appliedChats = [];
      for (const staged of stagedItems) {
        throwIfAborted(signal);
        const { item, extractDir, metaObj, isUpdate } = staged;

        if (item.entityType === "chat") {
          const safeCid = assertValidConversationId(item.conversationId);
          const safeLockPath = resolveExistingEntryInDir(
            paths.cli.presenceDir,
            `${safeCid}.lock`,
          );
          if (
            safeLockPath &&
            isLockFileHeld(safeLockPath, {
              heldInodes,
              procLocksPath,
              allowedRoots: [paths.cli.presenceDir],
            })
          ) {
            blockedCount += 1;
            continue;
          }

          swapChatFiles({ item, extractDir, paths, rootDir });

          const rawSummaryPath = path.join(extractDir, "raw_summary.bin");
          const rawSummaryBuf = fs.existsSync(rawSummaryPath)
            ? fs.readFileSync(rawSummaryPath)
            : null;
          const ftsPath = path.join(extractDir, "fts_chunks.json");
          const ftsChunks = fs.existsSync(ftsPath)
            ? JSON.parse(fs.readFileSync(ftsPath, "utf8"))
            : [];
          const parentPath = path.join(extractDir, "parent_link.json");
          const parentLink = fs.existsSync(parentPath)
            ? JSON.parse(fs.readFileSync(parentPath, "utf8"))
            : null;
          const targetBrainDir = resolveBrainDirPath(
            item.conversationId,
            item.appDataDir || "antigravity-cli",
            rootDir,
          );

          appliedChats.push({
            metaObj,
            rawSummaryBuf,
            ftsChunks,
            parentLink,
            brainDir: targetBrainDir,
          });
        } else if (item.entityType === "artifact") {
          const { safeBrainDir, safeTargetFile } = resolveSafeArtifactTarget({
            conversationId: item.conversationId,
            appDataDir: item.appDataDir,
            relativePath: item.relativePath,
            paths,
            resolveBrainDirPathFn: resolveBrainDirPath,
            rootDir,
          });
          const stagedFilesRoot = path.join(extractDir, "files");
          const srcFile = assertCanonicalContainment(
            path.join(stagedFilesRoot, item.relativePath),
            [stagedFilesRoot],
          );
          fs.mkdirSync(safeBrainDir, { recursive: true });
          fs.mkdirSync(path.dirname(safeTargetFile), { recursive: true });
          fs.copyFileSync(srcFile, safeTargetFile);
          const stagedMeta = `${srcFile}.metadata.json`;
          if (fs.existsSync(stagedMeta)) {
            const safeMeta = assertCanonicalContainment(stagedMeta, [
              stagedFilesRoot,
            ]);
            fs.copyFileSync(safeMeta, `${safeTargetFile}.metadata.json`);
          }
        } else if (item.entityType === "skill") {
          const roots = getBackupSkillRoots({ rootDir });
          const rootEntry = roots.find((r) => r.sourceRoot === item.sourceRoot);
          if (rootEntry) {
            const targetSkillDir = resolveSafeSkillDir(item.slug, rootEntry);
            fs.mkdirSync(rootEntry.dir, { recursive: true });
            fs.rmSync(targetSkillDir, { recursive: true, force: true });
            copyDirWithoutSymlinks(
              path.join(extractDir, "files"),
              targetSkillDir,
            );
          }
        }

        if (isUpdate) updatedCount += 1;
        else insertedCount += 1;
      }

      mergeProjectsJsonAdditive({
        projectsJsonPath: paths.projectsJson,
        incomingProjects: plan.manifest.projects || {},
        pathRemaps,
      });

      // Stage 6: Central SQLite BEGIN IMMEDIATE transaction
      updateProgress?.({ phase: "updating_database" });
      if (appliedChats.length > 0) {
        const summariesExisted = fs.existsSync(paths.cli.summariesDb);
        if (!summariesExisted) {
          fs.mkdirSync(path.dirname(paths.cli.summariesDb), {
            recursive: true,
          });
        }
        closeSummariesConnections({ rootDir, path: paths.cli.summariesDb });
        const db = getWritableDb({
          refresh: true,
          rootDir,
          path: paths.cli.summariesDb,
        });
        if (!summariesExisted) {
          ensureSummariesSchema(db);
        }

        applyRestoredChatsTransaction({
          db,
          restoredChats: appliedChats,
          pathRemaps,
          projectsMap: loadProjectsMap(paths.projectsJson),
          beforeCommitHook,
        });

        // Stage 7: Post-restore integrity audit & cache refresh
        updateProgress?.({ phase: "verifying_post_restore" });
        verifyPostRestoreDb({
          db,
          restoredChatIds: appliedChats.map(
            (c) =>
              c.metaObj?.conversationId || c.metaObj?.summary?.conversation_id,
          ),
        });
        getSummariesDb({ refresh: true, rootDir, path: paths.cli.summariesDb });
      } else if (fs.existsSync(paths.cli.summariesDb)) {
        getSummariesDb({ refresh: true, rootDir, path: paths.cli.summariesDb });
      }

      clearArtifactCache();
      clearStorageCache(rootDir);

      try {
        pruneStaleRollbackDirs({
          rollbackRoot: paths.hub.rollbackDir,
          ...readRollbackRetentionFromDb(hubDb),
        });
      } catch {
        // non-fatal rollback retention pruning
      }

      const completedAt = new Date().toISOString();
      hubDb.run(
        `UPDATE restore_jobs SET
          status = 'completed',
          inserted_count = ?,
          updated_count = ?,
          skipped_count = ?,
          blocked_count = ?,
          integrity_status = 'ok',
          completed_at = ?
         WHERE restore_id = ?`,
        insertedCount,
        updatedCount,
        skippedCount,
        blockedCount,
        completedAt,
        restoreId,
      );

      return {
        restoreId,
        snapshotId: plan.snapshotId,
        status: "completed",
        insertedCount,
        updatedCount,
        skippedCount,
        blockedCount,
        integrityStatus: "ok",
      };
    } catch (faultErr) {
      if (rollbackDir) {
        try {
          await replayRollbackSnapshot({
            rollbackDir,
            paths,
            rootDir,
            heldInodes,
            procLocksPath,
            forceBypassLocks: true,
          });
        } catch (rbErr) {
          console.error(
            "[restoreEngine] Stage 8 automatic rollback failed:",
            rbErr,
          );
        }
      }
      hubDb.run(
        `UPDATE restore_jobs SET
          status = ?,
          integrity_status = ?,
          error_message = ?,
          completed_at = ?
         WHERE restore_id = ?`,
        rollbackDir ? "rolled_back" : "failed",
        faultErr?.integrityFailed ? "failed" : null,
        redactSecrets(faultErr?.message || "Restore failed"),
        new Date().toISOString(),
        restoreId,
      );
      throw faultErr;
    }
  } catch (err) {
    if (!rollbackDir) {
      hubDb.run(
        `UPDATE restore_jobs SET status = 'failed', error_message = ?, completed_at = ? WHERE restore_id = ?`,
        redactSecrets(err?.message || "Restore failed"),
        new Date().toISOString(),
        restoreId,
      );
    }
    throw err;
  } finally {
    fs.rmSync(stagingRoot, { recursive: true, force: true });
  }
}

export async function listRestoreJobs({ hubDb, ownerId }) {
  const rows = hubDb.all(
    "SELECT * FROM restore_jobs WHERE owner_id = ? ORDER BY created_at DESC",
    ownerId,
  );
  const jobs = await Promise.all(
    rows.map(async (r) => {
      let canRollback = false;
      if (r.status === "completed" && r.rollback_dir) {
        try {
          await fsp.access(path.join(r.rollback_dir, "rollback-manifest.json"));
          canRollback = true;
        } catch {
          canRollback = false;
        }
      }
      return {
        restoreId: r.restore_id,
        snapshotId: r.snapshot_id,
        conflictPolicy: r.conflict_policy,
        pathRemaps: (() => {
          try {
            return JSON.parse(r.path_remaps_json || "[]");
          } catch {
            return [];
          }
        })(),
        rollbackDir: r.rollback_dir || null,
        status: r.status,
        insertedCount: Number(r.inserted_count || 0),
        updatedCount: Number(r.updated_count || 0),
        skippedCount: Number(r.skipped_count || 0),
        blockedCount: Number(r.blocked_count || 0),
        integrityStatus: r.integrity_status || null,
        errorMessage: r.error_message || null,
        canRollback,
        createdAt: r.created_at,
        completedAt: r.completed_at || null,
      };
    }),
  );
  return { jobs };
}

export async function rollbackRestore({
  restoreId,
  ownerId,
  hubDb,
  rootDir,
  heldInodes,
  procLocksPath,
}) {
  const row = hubDb.get(
    "SELECT * FROM restore_jobs WHERE restore_id = ? AND owner_id = ?",
    restoreId,
    ownerId,
  );
  if (!row) {
    throw createHttpError(
      404,
      "RESTORE_JOB_NOT_FOUND",
      `Restore job "${restoreId}" was not found`,
    );
  }
  if (row.status === "rolled_back") {
    throw createHttpError(
      409,
      "ALREADY_ROLLED_BACK",
      `Restore job "${restoreId}" has already been rolled back`,
    );
  }
  if (row.status === "running") {
    throw createHttpError(
      409,
      "RESTORE_IN_PROGRESS",
      `Restore job "${restoreId}" is currently running`,
    );
  }

  const paths = getAntigravityPaths(rootDir);
  const { restoredFiles, restoredDbRows } = await replayRollbackSnapshot({
    rollbackDir: row.rollback_dir,
    paths,
    rootDir,
    heldInodes,
    procLocksPath,
    forceBypassLocks: false,
  });

  hubDb.run(
    `UPDATE restore_jobs SET status = 'rolled_back', completed_at = ? WHERE restore_id = ?`,
    new Date().toISOString(),
    restoreId,
  );

  return {
    restoreId,
    status: "rolled_back",
    restoredFiles,
    restoredDbRows,
  };
}
