import fs from "node:fs";
import path from "node:path";
import {
  getAntigravityPaths,
  getBackupSkillRoots,
  resolveAnnotationsPath,
  resolveBrainDirPath,
  resolveConversationDbPath,
  resolveImplicitPath,
} from "../../config/paths.js";
import {
  closeSummariesConnections,
  createConnection,
  executeWriteTransaction,
  getSummariesDb,
  getWritableDb,
  onlineBackupSqlite,
  removeWalSidecars,
} from "../../db/connection.js";
import { tableExists } from "../../db/sqliteHelpers.js";
import { sha256Hex } from "../../utils/crypto.js";
import { createHttpError } from "../../utils/httpError.js";
import {
  assertCanonicalContainment,
  assertValidConversationId,
  resolveExistingEntryInDir,
} from "../../utils/pathSecurity.js";
import { clearArtifactCache } from "../artifactService.js";
import { isLockFileHeld } from "../presenceLockService.js";
import { clearStorageCache } from "../systemService.js";
import {
  copyDirWithoutSymlinks,
  resolveSafeArtifactTarget,
  resolveSafeSkillDir,
} from "./restoreFsUtils.js";
import { INSERT_FTS_SQL, UPSERT_SUMMARY_SQL } from "./restoreSqlite.js";

function sha256File(filePath) {
  return sha256Hex(fs.readFileSync(filePath));
}

function serializeFtsRows(rows) {
  return rows.map((row) => {
    const userBuf = row.user_step_byte_offsets
      ? Buffer.from(row.user_step_byte_offsets)
      : null;
    const agentBuf = row.agent_step_byte_offsets
      ? Buffer.from(row.agent_step_byte_offsets)
      : null;
    return {
      ...row,
      user_step_byte_offsets: userBuf ? userBuf.toString("base64") : null,
      agent_step_byte_offsets: agentBuf ? agentBuf.toString("base64") : null,
    };
  });
}

/**
 * Stage 3: Captures a verified pre-restore rollback snapshot before any local file or DB mutation.
 */
export async function captureRollbackSnapshot({
  restoreId,
  ownerId,
  snapshotId,
  toApply = [],
  paths,
  rootDir,
}) {
  const rollbackDir = path.join(paths.hub.rollbackDir, restoreId);
  fs.mkdirSync(rollbackDir, { recursive: true, mode: 0o700 });
  const filesRoot = path.join(rollbackDir, "files");
  const dbRowsDir = path.join(rollbackDir, "db_rows");
  fs.mkdirSync(filesRoot, { recursive: true });
  fs.mkdirSync(dbRowsDir, { recursive: true });

  const summariesDbExisted = fs.existsSync(paths.cli.summariesDb);
  const projectsJsonInfo = { existed: false, backupFile: null, sha256: null };
  if (fs.existsSync(paths.projectsJson)) {
    const destProj = path.join(rollbackDir, "projects.json");
    fs.copyFileSync(paths.projectsJson, destProj);
    projectsJsonInfo.existed = true;
    projectsJsonInfo.backupFile = "projects.json";
    projectsJsonInfo.sha256 = sha256File(destProj);
  }

  const fileEntries = [];
  let fileSeq = 0;

  const snapshotTarget = async (kind, targetPath) => {
    const existedBefore = fs.existsSync(targetPath);
    let backupRelPath = null;
    let sha256 = null;
    if (existedBefore) {
      fileSeq += 1;
      backupRelPath = path.posix.join(
        "files",
        `item_${fileSeq}_${path.basename(targetPath)}`,
      );
      const destPath = path.join(rollbackDir, backupRelPath);
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      if (kind === "sqlite") {
        await onlineBackupSqlite({ srcPath: targetPath, destPath });
        sha256 = sha256File(destPath);
      } else if (kind === "dir") {
        copyDirWithoutSymlinks(targetPath, destPath);
      } else {
        fs.copyFileSync(targetPath, destPath);
        sha256 = sha256File(destPath);
      }
    }
    fileEntries.push({
      kind,
      targetPath,
      existedBefore,
      backupRelPath,
      sha256,
    });
  };

  const conversations = [];
  const dbRowsData = {};
  let sdb = null;
  if (summariesDbExisted) {
    sdb = createConnection({ path: paths.cli.summariesDb, readonly: true });
  }

  try {
    const hasSummaries = tableExists(sdb, "conversation_summaries");
    const hasFts = tableExists(sdb, "conversations_fts");
    const hasParents = tableExists(sdb, "conversation_parents");

    for (const entry of toApply) {
      const { item } = entry;
      if (item.entityType === "chat") {
        const cid = assertValidConversationId(item.conversationId);
        const appDataDir = item.appDataDir || "antigravity-cli";
        const convDir =
          appDataDir === "antigravity"
            ? paths.ide.conversationsDir
            : paths.cli.conversationsDir;
        const chatDbPath = resolveConversationDbPath(cid, appDataDir, rootDir);
        const chatPbPath = path.join(convDir, `${cid}.pb`);
        const annPath = resolveAnnotationsPath(cid, appDataDir, rootDir);
        const impPath = resolveImplicitPath(cid, appDataDir, rootDir);
        const brainDir = resolveBrainDirPath(cid, appDataDir, rootDir);

        await snapshotTarget("sqlite", chatDbPath);
        await snapshotTarget("file", chatPbPath);
        await snapshotTarget("file", annPath);
        await snapshotTarget("file", impPath);
        await snapshotTarget("dir", brainDir);

        let summaryRow = null;
        let ftsRows = [];
        let parentRow = null;
        if (hasSummaries) {
          summaryRow =
            sdb.get(
              "SELECT * FROM conversation_summaries WHERE conversation_id = ?",
              cid,
            ) || null;
        }
        if (hasFts) {
          ftsRows = serializeFtsRows(
            sdb.all(
              "SELECT * FROM conversations_fts WHERE conversation_id = ? ORDER BY chunk_index ASC",
              cid,
            ),
          );
        }
        if (hasParents) {
          parentRow =
            sdb.get(
              "SELECT * FROM conversation_parents WHERE conversation_id = ?",
              cid,
            ) || null;
        }

        let rawSummaryFile = null;
        if (summaryRow?.raw_summary) {
          const buf = Buffer.isBuffer(summaryRow.raw_summary)
            ? summaryRow.raw_summary
            : Buffer.from(summaryRow.raw_summary);
          rawSummaryFile = path.posix.join("db_rows", `${cid}_raw_summary.bin`);
          fs.writeFileSync(path.join(rollbackDir, rawSummaryFile), buf);
        }

        const scalarSummary = summaryRow ? { ...summaryRow } : null;
        if (scalarSummary) {
          delete scalarSummary.raw_summary;
        }

        conversations.push({
          conversationId: cid,
          appDataDir,
          existedInSummariesDb: Boolean(summaryRow),
          existedInParents: Boolean(parentRow),
        });

        dbRowsData[cid] = {
          summary: scalarSummary,
          rawSummaryFile,
          ftsRows,
          parentRow,
        };
      } else if (item.entityType === "artifact") {
        const { safeTargetFile } = resolveSafeArtifactTarget({
          conversationId: item.conversationId,
          appDataDir: item.appDataDir,
          relativePath: item.relativePath,
          paths,
          resolveBrainDirPathFn: resolveBrainDirPath,
          rootDir,
        });
        await snapshotTarget("file", safeTargetFile);
        await snapshotTarget("file", `${safeTargetFile}.metadata.json`);
      } else if (item.entityType === "skill") {
        const roots = getBackupSkillRoots({ rootDir });
        const rootEntry = roots.find((r) => r.sourceRoot === item.sourceRoot);
        if (rootEntry) {
          const safeSkillDir = resolveSafeSkillDir(item.slug, rootEntry);
          await snapshotTarget("dir", safeSkillDir);
        }
      }
    }
  } finally {
    if (sdb) {
      try {
        sdb.close();
      } catch {}
    }
  }

  fs.writeFileSync(
    path.join(rollbackDir, "rollback_db_rows.json"),
    JSON.stringify(dbRowsData, null, 2),
  );
  const manifest = {
    version: 1,
    restoreId,
    ownerId,
    snapshotId,
    createdAt: new Date().toISOString(),
    summariesDbExisted,
    projectsJson: projectsJsonInfo,
    conversations,
    files: fileEntries,
  };
  fs.writeFileSync(
    path.join(rollbackDir, "rollback-manifest.json"),
    JSON.stringify(manifest, null, 2),
  );

  return { rollbackDir, manifest };
}

/**
 * Stage 8 & Manual Rollback: Replays a Stage 3 rollback snapshot, restoring files, projects.json,
 * and conversation_summaries.db rows bit-identically, then refreshes DB connections & caches.
 */
export async function replayRollbackSnapshot({
  rollbackDir,
  paths,
  rootDir,
  heldInodes,
  procLocksPath,
  forceBypassLocks = false,
}) {
  if (
    !rollbackDir ||
    !fs.existsSync(path.join(rollbackDir, "rollback-manifest.json"))
  ) {
    throw createHttpError(
      410,
      "ROLLBACK_UNAVAILABLE",
      "Rollback snapshot is missing or unavailable",
    );
  }

  const manifest = JSON.parse(
    fs.readFileSync(path.join(rollbackDir, "rollback-manifest.json"), "utf8"),
  );
  const dbRowsData = fs.existsSync(
    path.join(rollbackDir, "rollback_db_rows.json"),
  )
    ? JSON.parse(
        fs.readFileSync(
          path.join(rollbackDir, "rollback_db_rows.json"),
          "utf8",
        ),
      )
    : {};

  // Check active /proc/locks before manual rollback
  if (!forceBypassLocks) {
    for (const conv of manifest.conversations || []) {
      const safeCid = assertValidConversationId(conv.conversationId);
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
        throw createHttpError(
          409,
          "BLOCKED_ACTIVE_LOCK",
          `Cannot rollback while conversation "${safeCid}" is locked by an active process`,
          { details: { conversationId: safeCid } },
        );
      }
    }
  }

  // Verify SHA-256 of backed-up files & projects.json before mutating anything
  if (manifest.projectsJson?.existed && manifest.projectsJson.backupFile) {
    const projBackup = assertCanonicalContainment(
      path.join(rollbackDir, manifest.projectsJson.backupFile),
      [rollbackDir],
    );
    if (sha256File(projBackup) !== manifest.projectsJson.sha256) {
      throw createHttpError(
        400,
        "CHECKSUM_MISMATCH",
        "Rollback projects.json checksum verification failed",
      );
    }
  }
  for (const f of manifest.files || []) {
    if (f.existedBefore && f.backupRelPath && f.sha256) {
      const backupFile = assertCanonicalContainment(
        path.join(rollbackDir, f.backupRelPath),
        [rollbackDir],
      );
      if (sha256File(backupFile) !== f.sha256) {
        throw createHttpError(
          400,
          "CHECKSUM_MISMATCH",
          `Rollback file checksum mismatch for ${f.targetPath}`,
        );
      }
    }
  }

  // Close cached summaries connections before mutating files/DB
  closeSummariesConnections({ rootDir, path: paths.cli.summariesDb });

  let restoredFiles = 0;
  for (const f of manifest.files || []) {
    if (f.kind === "sqlite") {
      removeWalSidecars(f.targetPath);
    }
    if (!f.existedBefore) {
      if (fs.existsSync(f.targetPath)) {
        fs.rmSync(f.targetPath, { recursive: true, force: true });
        restoredFiles += 1;
      }
    } else if (f.backupRelPath) {
      const backupFile = assertCanonicalContainment(
        path.join(rollbackDir, f.backupRelPath),
        [rollbackDir],
      );
      if (f.kind === "dir") {
        fs.rmSync(f.targetPath, { recursive: true, force: true });
        copyDirWithoutSymlinks(backupFile, f.targetPath);
      } else {
        fs.mkdirSync(path.dirname(f.targetPath), { recursive: true });
        fs.copyFileSync(backupFile, f.targetPath);
      }
      restoredFiles += 1;
    }
  }

  // Restore or remove projects.json
  if (manifest.projectsJson?.existed && manifest.projectsJson.backupFile) {
    const projBackup = assertCanonicalContainment(
      path.join(rollbackDir, manifest.projectsJson.backupFile),
      [rollbackDir],
    );
    const tmpProj = `${paths.projectsJson}.rb-${process.pid}-${Date.now()}`;
    fs.mkdirSync(path.dirname(paths.projectsJson), { recursive: true });
    fs.copyFileSync(projBackup, tmpProj);
    fs.renameSync(tmpProj, paths.projectsJson);
  } else if (
    manifest.projectsJson &&
    !manifest.projectsJson.existed &&
    fs.existsSync(paths.projectsJson)
  ) {
    fs.rmSync(paths.projectsJson, { force: true });
  }

  // Restore SQLite rows
  let restoredDbRows = 0;
  if (!manifest.summariesDbExisted) {
    removeWalSidecars(paths.cli.summariesDb);
    if (fs.existsSync(paths.cli.summariesDb)) {
      fs.rmSync(paths.cli.summariesDb, { force: true });
    }
  } else if (fs.existsSync(paths.cli.summariesDb)) {
    const db = getWritableDb({
      refresh: true,
      rootDir,
      path: paths.cli.summariesDb,
    });
    try {
      executeWriteTransaction(
        () => {
          const hasFts = tableExists(db, "conversations_fts");
          const hasParents = tableExists(db, "conversation_parents");

          const upsertStmt = db.prepare(UPSERT_SUMMARY_SQL);
          const delSumStmt = db.prepare(
            "DELETE FROM conversation_summaries WHERE conversation_id = ?",
          );
          const delFtsStmt = hasFts
            ? db.prepare(
                "DELETE FROM conversations_fts WHERE conversation_id = ?",
              )
            : null;
          const insFtsStmt = hasFts ? db.prepare(INSERT_FTS_SQL) : null;
          const delParStmt = hasParents
            ? db.prepare(
                "DELETE FROM conversation_parents WHERE conversation_id = ?",
              )
            : null;
          const insParStmt = hasParents
            ? db.prepare(
                "INSERT INTO conversation_parents (conversation_id, parent_id) VALUES (?, ?)",
              )
            : null;

          for (const conv of manifest.conversations || []) {
            const cid = assertValidConversationId(conv.conversationId);
            const rowBundle = dbRowsData[cid];
            if (!conv.existedInSummariesDb || !rowBundle?.summary) {
              delSumStmt.run(cid);
              if (hasFts) delFtsStmt.run(cid);
              if (hasParents) delParStmt.run(cid);
              restoredDbRows += 1;
              continue;
            }

            const s = rowBundle.summary;
            const rawBuf = rowBundle.rawSummaryFile
              ? fs.readFileSync(
                  assertCanonicalContainment(
                    path.join(rollbackDir, rowBundle.rawSummaryFile),
                    [rollbackDir],
                  ),
                )
              : null;
            upsertStmt.run(
              s.conversation_id,
              s.title ?? "",
              s.preview ?? "",
              Number(s.step_count ?? 0),
              s.last_modified_time ?? "",
              s.workspace_uris ?? "[]",
              s.status ?? "",
              s.source ?? "",
              s.project_id ?? "",
              s.agent_name ?? "",
              s.parent_conversation_id ?? "",
              Number(s.nesting_depth ?? 0),
              s.battle_id ?? "",
              s.winning_conversation_id ?? "",
              s.not_fully_idle ? 1 : 0,
              s.killed ? 1 : 0,
              s.last_user_input_time ?? "",
              Number(s.last_user_input_step_index ?? -1),
              s.app_data_dir ?? "antigravity-cli",
              rawBuf,
              s.group_id ?? "",
            );

            if (hasFts) {
              delFtsStmt.run(cid);
              for (const r of rowBundle.ftsRows || []) {
                insFtsStmt.run(
                  cid,
                  Number(r.chunk_index ?? 0),
                  Number(r.chunk_first_step ?? 0),
                  Number(r.chunk_last_step ?? 0),
                  r.last_modified_time ?? 0,
                  Number(r.step_count ?? 0),
                  r.last_step_created_at ?? 0,
                  Number(r.archived ?? 0),
                  r.user_step_byte_offsets
                    ? Buffer.from(r.user_step_byte_offsets, "base64")
                    : null,
                  r.agent_step_byte_offsets
                    ? Buffer.from(r.agent_step_byte_offsets, "base64")
                    : null,
                  r.title ?? "",
                  r.workspace ?? "",
                  r.project ?? "",
                  r.user_body ?? "",
                  r.agent_body ?? "",
                );
              }
            }

            if (hasParents) {
              delParStmt.run(cid);
              if (rowBundle.parentRow?.parent_id) {
                insParStmt.run(cid, rowBundle.parentRow.parent_id);
              }
            }
            restoredDbRows += 1;
          }
        },
        { db },
      );
    } finally {
      closeSummariesConnections({ rootDir, path: paths.cli.summariesDb });
    }
  }

  // Refresh singletons if DB exists, and clear caches
  if (fs.existsSync(paths.cli.summariesDb)) {
    getSummariesDb({ refresh: true, rootDir, path: paths.cli.summariesDb });
  }
  clearArtifactCache();
  clearStorageCache(rootDir);

  return { restoredFiles, restoredDbRows };
}

/**
 * Prunes stale rollback directories older than maxAgeDays while keeping at least keepLastN newest.
 * @param {{ rootDir?: string, rollbackRoot?: string, maxAgeDays?: number, keepLastN?: number, nowMs?: number }} [options]
 * @returns {string[]} names of pruned directories
 */
export function pruneStaleRollbackDirs(options = {}) {
  const {
    rootDir,
    rollbackRoot = getAntigravityPaths(rootDir).hub.rollbackDir,
    maxAgeDays = 7,
    keepLastN = 5,
    nowMs = Date.now(),
  } = options;

  if (!fs.existsSync(rollbackRoot)) {
    return [];
  }

  const entries = fs
    .readdirSync(rollbackRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const fullPath = path.join(rollbackRoot, entry.name);
      const stat = fs.statSync(fullPath);
      return {
        name: entry.name,
        fullPath,
        mtimeMs: stat.mtimeMs,
      };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  const maxAgeMs = maxAgeDays * 24 * 3600 * 1000;
  const pruned = [];

  for (let i = 0; i < entries.length; i += 1) {
    if (i < keepLastN) {
      continue;
    }
    const entry = entries[i];
    if (nowMs - entry.mtimeMs > maxAgeMs) {
      fs.rmSync(entry.fullPath, { recursive: true, force: true });
      pruned.push(entry.name);
    }
  }

  return pruned;
}
