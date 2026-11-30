import fs from "node:fs";
import path from "node:path";
import {
  createConnection,
  executeWriteTransaction,
} from "../../db/connection.js";
import { createHttpError } from "../../utils/httpError.js";
import { assertCanonicalContainment } from "../../utils/pathSecurity.js";
import { parseWorkspaceUris, resolveProjectName } from "../projectService.js";
import { cleanUserPrompt } from "../transcriptService.js";
import { remapPath, remapWorkspaceUris } from "./restoreRemapper.js";

const FTS_CHUNK_BYTE_LIMIT = 32 * 1024;

/**
 * Bootstraps upstream conversation_summaries.db schema (PRD 4.3 §1A) on a clean-room machine.
 */
export function ensureSummariesSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS conversation_summaries (
      conversation_id text,
      title text NOT NULL DEFAULT "",
      preview text NOT NULL DEFAULT "",
      step_count integer NOT NULL DEFAULT 0,
      last_modified_time datetime NOT NULL,
      workspace_uris text NOT NULL,
      status text NOT NULL DEFAULT "",
      source text NOT NULL DEFAULT "",
      project_id text NOT NULL DEFAULT "",
      agent_name text NOT NULL DEFAULT "",
      parent_conversation_id text NOT NULL DEFAULT "",
      nesting_depth integer NOT NULL DEFAULT 0,
      battle_id text NOT NULL DEFAULT "",
      winning_conversation_id text NOT NULL DEFAULT "",
      not_fully_idle numeric NOT NULL DEFAULT false,
      killed numeric NOT NULL DEFAULT false,
      last_user_input_time datetime NOT NULL,
      last_user_input_step_index integer NOT NULL DEFAULT -1,
      app_data_dir text NOT NULL DEFAULT "",
      raw_summary BLOB,
      group_id TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (conversation_id)
    );
    CREATE INDEX IF NOT EXISTS idx_conversation_summaries_last_modified_time ON conversation_summaries(last_modified_time);
    CREATE INDEX IF NOT EXISTS idx_conversation_summaries_last_user_input_time ON conversation_summaries(last_user_input_time);

    CREATE TABLE IF NOT EXISTS conversation_parents (
      conversation_id TEXT PRIMARY KEY,
      parent_id TEXT NOT NULL
    ) WITHOUT ROWID;

    CREATE TABLE IF NOT EXISTS search_schema_version (version INTEGER PRIMARY KEY);
    INSERT OR IGNORE INTO search_schema_version (version) VALUES (3);

    CREATE VIRTUAL TABLE IF NOT EXISTS conversations_fts USING fts5(
      conversation_id UNINDEXED,
      chunk_index UNINDEXED,
      chunk_first_step UNINDEXED,
      chunk_last_step UNINDEXED,
      last_modified_time UNINDEXED,
      step_count UNINDEXED,
      last_step_created_at UNINDEXED,
      archived UNINDEXED,
      user_step_byte_offsets UNINDEXED,
      agent_step_byte_offsets UNINDEXED,
      title,
      workspace,
      project,
      user_body,
      agent_body,
      tokenize = 'unicode61 remove_diacritics 2',
      prefix = '1 2 3'
    );
  `);
}

function tableExists(db, tableName) {
  return Boolean(
    db.get(
      "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?",
      tableName,
    ),
  );
}

/**
 * Reads local conversation_summaries rows into a Map keyed by conversation_id.
 * Returns an empty Map on a clean-room machine where conversation_summaries.db does not exist.
 */
export function readLocalSummariesMap(summariesDbPath) {
  const map = new Map();
  if (!summariesDbPath || !fs.existsSync(summariesDbPath)) {
    return map;
  }
  const db = createConnection({ path: summariesDbPath, readonly: true });
  try {
    if (!tableExists(db, "conversation_summaries")) {
      return map;
    }
    const rows = db.all("SELECT * FROM conversation_summaries");
    for (const row of rows) {
      map.set(row.conversation_id, row);
    }
    return map;
  } finally {
    try {
      db.close();
    } catch {}
  }
}

function toUnixNano(val) {
  if (typeof val === "number" && Number.isFinite(val)) {
    return val;
  }
  if (typeof val === "string" && val.trim()) {
    if (/^\d+$/.test(val.trim())) {
      return Number(val.trim());
    }
    const ms = Date.parse(val);
    if (Number.isFinite(ms)) {
      return ms * 1_000_000;
    }
  }
  return 0;
}

function toSqliteBoolInt(val) {
  if (val === true || val === 1 || val === "1" || val === "true") return 1;
  return 0;
}

function readJsonlLines(filePath) {
  const raw = fs.readFileSync(filePath, "utf8");
  const entries = [];
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      entries.push(JSON.parse(trimmed));
    } catch {
      // Ignore malformed lines
    }
  }
  return entries;
}

function readHydratedTranscriptEntries(brainDir) {
  if (!brainDir || !fs.existsSync(brainDir)) {
    return [];
  }
  const logsDir = path.join(brainDir, ".system_generated", "logs");
  const transcriptPath = path.join(logsDir, "transcript.jsonl");
  if (!fs.existsSync(transcriptPath)) {
    return [];
  }
  const safeTranscript = assertCanonicalContainment(transcriptPath, [brainDir]);
  const entries = readJsonlLines(safeTranscript);

  const fullPath = path.join(logsDir, "transcript_full.jsonl");
  if (!fs.existsSync(fullPath)) {
    return entries;
  }

  const safeFull = assertCanonicalContainment(fullPath, [brainDir]);
  const fullEntries = readJsonlLines(safeFull);
  const fullByIdx = new Map();
  for (let i = 0; i < fullEntries.length; i += 1) {
    const key = fullEntries[i].idx ?? i;
    fullByIdx.set(key, fullEntries[i]);
  }

  return entries.map((entry, i) => {
    if (
      !Array.isArray(entry.truncated_fields) ||
      entry.truncated_fields.length === 0
    ) {
      return entry;
    }
    const fullEntry = fullByIdx.get(entry.idx ?? i);
    if (!fullEntry) return entry;
    const hydrated = { ...entry };
    for (const field of entry.truncated_fields) {
      if (fullEntry[field] !== undefined) {
        hydrated[field] = fullEntry[field];
      }
    }
    return hydrated;
  });
}

/**
 * Deterministically synthesizes FTS5 header + body chunks when fts_chunks.json is absent/empty.
 */
export function synthesizeFtsChunksForChat({
  summary,
  brainDir,
  projectsMap = {},
}) {
  const workspacePaths = parseWorkspaceUris(summary.workspace_uris);
  const primaryWorkspace = workspacePaths[0] || "";
  const project = resolveProjectName(primaryWorkspace, summary.project_id, {
    projects: projectsMap,
  });

  const rows = [
    {
      conversation_id: summary.conversation_id,
      chunk_index: -1,
      chunk_first_step: 0,
      chunk_last_step: 0,
      last_modified_time: toUnixNano(summary.last_modified_time),
      step_count: Number(summary.step_count || 0),
      last_step_created_at: toUnixNano(
        summary.last_user_input_time || summary.last_modified_time,
      ),
      archived: 0,
      user_step_byte_offsets: null,
      agent_step_byte_offsets: null,
      title: String(summary.title || ""),
      workspace: primaryWorkspace,
      project: String(project || ""),
      user_body: "",
      agent_body: "",
    },
  ];

  const entries = readHydratedTranscriptEntries(brainDir);
  let userParts = [];
  let agentParts = [];
  let currentBytes = 0;
  let chunkIndex = 0;
  let firstStep = 0;
  let lastStep = 0;

  const flushChunk = () => {
    if (userParts.length === 0 && agentParts.length === 0) return;
    rows.push({
      conversation_id: summary.conversation_id,
      chunk_index: chunkIndex,
      chunk_first_step: firstStep,
      chunk_last_step: lastStep,
      last_modified_time: 0,
      step_count: 0,
      last_step_created_at: 0,
      archived: 0,
      user_step_byte_offsets: null,
      agent_step_byte_offsets: null,
      title: "",
      workspace: "",
      project: "",
      user_body: userParts.join("\n"),
      agent_body: agentParts.join("\n"),
    });
    chunkIndex += 1;
    userParts = [];
    agentParts = [];
    currentBytes = 0;
    firstStep = lastStep + 1;
  };

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const stepIdx = Number(entry.idx ?? i);
    lastStep = stepIdx;
    const type = String(entry.type || entry.step_type || "").toUpperCase();
    const rawText = String(entry.content || entry.text || "");
    if (!rawText) continue;

    if (type.includes("USER_INPUT")) {
      const cleaned = cleanUserPrompt(rawText);
      const len = Buffer.byteLength(cleaned, "utf8");
      if (currentBytes > 0 && currentBytes + len > FTS_CHUNK_BYTE_LIMIT) {
        flushChunk();
      }
      userParts.push(cleaned);
      currentBytes += len;
    } else if (type.includes("PLANNER_RESPONSE")) {
      const len = Buffer.byteLength(rawText, "utf8");
      if (currentBytes > 0 && currentBytes + len > FTS_CHUNK_BYTE_LIMIT) {
        flushChunk();
      }
      agentParts.push(rawText);
      currentBytes += len;
    }
  }
  flushChunk();

  if (rows.length === 1 && summary.preview) {
    rows.push({
      conversation_id: summary.conversation_id,
      chunk_index: 0,
      chunk_first_step: 0,
      chunk_last_step: 0,
      last_modified_time: 0,
      step_count: 0,
      last_step_created_at: 0,
      archived: 0,
      user_step_byte_offsets: null,
      agent_step_byte_offsets: null,
      title: "",
      workspace: "",
      project: "",
      user_body: String(summary.preview),
      agent_body: "",
    });
  }

  return rows;
}

export const UPSERT_SUMMARY_SQL = `
  INSERT INTO conversation_summaries (
    conversation_id, title, preview, step_count, last_modified_time,
    workspace_uris, status, source, project_id, agent_name,
    parent_conversation_id, nesting_depth, battle_id, winning_conversation_id,
    not_fully_idle, killed, last_user_input_time, last_user_input_step_index,
    app_data_dir, raw_summary, group_id
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(conversation_id) DO UPDATE SET
    title = excluded.title,
    preview = excluded.preview,
    step_count = excluded.step_count,
    last_modified_time = excluded.last_modified_time,
    workspace_uris = excluded.workspace_uris,
    status = excluded.status,
    source = excluded.source,
    project_id = excluded.project_id,
    agent_name = excluded.agent_name,
    parent_conversation_id = excluded.parent_conversation_id,
    nesting_depth = excluded.nesting_depth,
    battle_id = excluded.battle_id,
    winning_conversation_id = excluded.winning_conversation_id,
    not_fully_idle = excluded.not_fully_idle,
    killed = excluded.killed,
    last_user_input_time = excluded.last_user_input_time,
    last_user_input_step_index = excluded.last_user_input_step_index,
    app_data_dir = excluded.app_data_dir,
    raw_summary = excluded.raw_summary,
    group_id = excluded.group_id
`;

export const INSERT_FTS_SQL = `
  INSERT INTO conversations_fts (
    conversation_id, chunk_index, chunk_first_step, chunk_last_step,
    last_modified_time, step_count, last_step_created_at, archived,
    user_step_byte_offsets, agent_step_byte_offsets,
    title, workspace, project, user_body, agent_body
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`;

/**
 * Stage 6: Atomically applies restored conversation_summaries, conversations_fts, and conversation_parents
 * inside a single BEGIN IMMEDIATE transaction.
 */
export function applyRestoredChatsTransaction({
  db,
  restoredChats = [],
  pathRemaps = [],
  projectsMap = {},
  beforeCommitHook = null,
}) {
  return executeWriteTransaction(
    () => {
      const hasFts = tableExists(db, "conversations_fts");
      const hasParents = tableExists(db, "conversation_parents");

      const upsertStmt = db.prepare(UPSERT_SUMMARY_SQL);
      const deleteFtsStmt = hasFts
        ? db.prepare("DELETE FROM conversations_fts WHERE conversation_id = ?")
        : null;
      const insertFtsStmt = hasFts ? db.prepare(INSERT_FTS_SQL) : null;
      const deleteParentStmt = hasParents
        ? db.prepare(
            "DELETE FROM conversation_parents WHERE conversation_id = ?",
          )
        : null;
      const insertParentStmt = hasParents
        ? db.prepare(
            "INSERT INTO conversation_parents (conversation_id, parent_id) VALUES (?, ?)",
          )
        : null;

      for (const chat of restoredChats) {
        const summary = chat.metaObj?.summary || {};
        const conversationId =
          chat.metaObj?.conversationId || summary.conversation_id;
        const appDataDir =
          chat.metaObj?.appDataDir || summary.app_data_dir || "antigravity-cli";
        const { workspaceUrisJson } = remapWorkspaceUris(
          summary.workspace_uris || "[]",
          pathRemaps,
        );

        upsertStmt.run(
          conversationId,
          String(summary.title ?? ""),
          String(summary.preview ?? ""),
          Number(summary.step_count ?? 0),
          String(summary.last_modified_time ?? new Date(0).toISOString()),
          workspaceUrisJson,
          String(summary.status ?? ""),
          String(summary.source ?? ""),
          String(summary.project_id ?? ""),
          String(summary.agent_name ?? ""),
          String(summary.parent_conversation_id ?? ""),
          Number(summary.nesting_depth ?? 0),
          String(summary.battle_id ?? ""),
          String(summary.winning_conversation_id ?? ""),
          toSqliteBoolInt(summary.not_fully_idle),
          toSqliteBoolInt(summary.killed),
          String(
            summary.last_user_input_time ??
              summary.last_modified_time ??
              new Date(0).toISOString(),
          ),
          Number(summary.last_user_input_step_index ?? -1),
          String(appDataDir),
          chat.rawSummaryBuf ?? null,
          String(summary.group_id ?? ""),
        );

        if (hasFts) {
          deleteFtsStmt.run(conversationId);
          const rows =
            Array.isArray(chat.ftsChunks) && chat.ftsChunks.length > 0
              ? chat.ftsChunks
              : synthesizeFtsChunksForChat({
                  summary: {
                    ...summary,
                    conversation_id: conversationId,
                    workspace_uris: workspaceUrisJson,
                  },
                  brainDir: chat.brainDir,
                  projectsMap,
                });

          for (const row of rows) {
            const userOffsets =
              typeof row.user_step_byte_offsets === "string" &&
              row.user_step_byte_offsets.length > 0
                ? Buffer.from(row.user_step_byte_offsets, "base64")
                : Buffer.isBuffer(row.user_step_byte_offsets)
                  ? row.user_step_byte_offsets
                  : null;
            const agentOffsets =
              typeof row.agent_step_byte_offsets === "string" &&
              row.agent_step_byte_offsets.length > 0
                ? Buffer.from(row.agent_step_byte_offsets, "base64")
                : Buffer.isBuffer(row.agent_step_byte_offsets)
                  ? row.agent_step_byte_offsets
                  : null;
            const workspace =
              Number(row.chunk_index) === -1 && row.workspace
                ? remapPath(String(row.workspace), pathRemaps)
                : String(row.workspace ?? "");

            insertFtsStmt.run(
              conversationId,
              Number(row.chunk_index ?? 0),
              Number(row.chunk_first_step ?? 0),
              Number(row.chunk_last_step ?? 0),
              row.last_modified_time ?? 0,
              Number(row.step_count ?? 0),
              row.last_step_created_at ?? 0,
              Number(row.archived ?? 0),
              userOffsets,
              agentOffsets,
              String(row.title ?? ""),
              workspace,
              String(row.project ?? ""),
              String(row.user_body ?? ""),
              String(row.agent_body ?? ""),
            );
          }
        }

        if (hasParents) {
          deleteParentStmt.run(conversationId);
          const parentId =
            chat.parentLink?.parent_id || summary.parent_conversation_id;
          if (parentId) {
            insertParentStmt.run(conversationId, String(parentId));
          }
        }
      }

      if (typeof beforeCommitHook === "function") {
        beforeCommitHook();
      }
    },
    { db },
  );
}

/**
 * Stage 7: Runs PRAGMA quick_check, verifies restored row counts, and exercises FTS5 MATCH.
 */
export function verifyPostRestoreDb({ db, restoredChatIds = [] }) {
  const quickRows = db.pragma("quick_check");
  const quickResult =
    Array.isArray(quickRows) && quickRows.length === 1 && quickRows[0]
      ? Object.values(quickRows[0])[0]
      : null;
  if (quickResult !== "ok") {
    throw createHttpError(
      500,
      "INTEGRITY_CHECK_FAILED",
      `Post-restore quick_check failed: ${quickResult}`,
    );
  }

  if (restoredChatIds.length > 0) {
    const placeholders = restoredChatIds.map(() => "?").join(", ");
    const countRow = db.get(
      `SELECT COUNT(*) AS cnt FROM conversation_summaries WHERE conversation_id IN (${placeholders})`,
      ...restoredChatIds,
    );
    if (Number(countRow?.cnt || 0) !== restoredChatIds.length) {
      throw createHttpError(
        500,
        "INTEGRITY_CHECK_FAILED",
        `Post-restore row count mismatch: expected ${restoredChatIds.length}, got ${countRow?.cnt || 0}`,
      );
    }

    if (tableExists(db, "conversations_fts")) {
      db.get(
        "SELECT COUNT(*) AS cnt FROM conversations_fts WHERE conversations_fts MATCH 'a* OR 1*'",
      );
    }
  }

  return { quickCheck: quickResult };
}
