import fs from "node:fs";
import path from "node:path";
import { getAntigravityPaths } from "../config/paths.js";
import { createConnection, registerConnectionCloseHook } from "./connection.js";

const cachedHubDbs = new Map();

const MIGRATIONS = [
  {
    version: 1,
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version INTEGER PRIMARY KEY,
          applied_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS users (
          owner_id TEXT PRIMARY KEY,
          email TEXT NOT NULL,
          name TEXT NOT NULL DEFAULT '',
          picture TEXT NOT NULL DEFAULT '',
          drive_refresh_token_enc TEXT,
          drive_folder_id TEXT,
          drive_connected_at TEXT,
          last_login_at TEXT NOT NULL,
          last_verified_at TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
          session_id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL REFERENCES users(owner_id) ON DELETE CASCADE,
          token_hash TEXT NOT NULL UNIQUE,
          runtime_mode TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          revoked_at TEXT,
          created_at TEXT NOT NULL,
          last_seen_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_sessions_owner ON sessions(owner_id);

        CREATE TABLE IF NOT EXISTS oauth_transactions (
          tx_id TEXT PRIMARY KEY,
          tx_secret_hash TEXT NOT NULL,
          flow TEXT NOT NULL,
          mode TEXT NOT NULL,
          owner_id TEXT,
          state TEXT NOT NULL UNIQUE,
          code_verifier_enc TEXT NOT NULL,
          redirect_to TEXT NOT NULL DEFAULT '/',
          status TEXT NOT NULL,
          error_code TEXT,
          issued_jwt_enc TEXT,
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_oauth_tx_expires ON oauth_transactions(expires_at);

        CREATE TABLE IF NOT EXISTS app_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          is_secret INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sync_configs (
          owner_id TEXT PRIMARY KEY REFERENCES users(owner_id) ON DELETE CASCADE,
          schedule_mode TEXT NOT NULL DEFAULT 'off',
          include_subagents INTEGER NOT NULL DEFAULT 1,
          encryption_enabled INTEGER NOT NULL DEFAULT 0,
          encryption_key_check TEXT,
          remember_passphrase_enc TEXT,
          last_auto_backup_at TEXT,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS backup_bundle_cache (
          owner_id TEXT NOT NULL REFERENCES users(owner_id) ON DELETE CASCADE,
          entity_type TEXT NOT NULL,
          entity_key TEXT NOT NULL,
          content_sha256 TEXT NOT NULL,
          encrypted INTEGER NOT NULL DEFAULT 0,
          drive_file_id TEXT NOT NULL,
          bundle_bytes INTEGER NOT NULL,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (owner_id, entity_type, entity_key, encrypted)
        );

        CREATE TABLE IF NOT EXISTS backup_snapshots (
          snapshot_id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL REFERENCES users(owner_id) ON DELETE CASCADE,
          drive_manifest_file_id TEXT NOT NULL,
          selection_mode TEXT NOT NULL,
          encrypted INTEGER NOT NULL DEFAULT 0,
          chat_count INTEGER NOT NULL DEFAULT 0,
          artifact_count INTEGER NOT NULL DEFAULT 0,
          skill_count INTEGER NOT NULL DEFAULT 0,
          uploaded_bundles INTEGER NOT NULL DEFAULT 0,
          reused_bundles INTEGER NOT NULL DEFAULT 0,
          total_bytes INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL,
          error_message TEXT,
          created_at TEXT NOT NULL,
          completed_at TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_snapshots_owner_created ON backup_snapshots(owner_id, created_at DESC);

        CREATE TABLE IF NOT EXISTS restore_jobs (
          restore_id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL REFERENCES users(owner_id) ON DELETE CASCADE,
          snapshot_id TEXT NOT NULL,
          conflict_policy TEXT NOT NULL,
          path_remaps_json TEXT NOT NULL DEFAULT '[]',
          rollback_dir TEXT,
          status TEXT NOT NULL,
          inserted_count INTEGER NOT NULL DEFAULT 0,
          updated_count INTEGER NOT NULL DEFAULT 0,
          skipped_count INTEGER NOT NULL DEFAULT 0,
          blocked_count INTEGER NOT NULL DEFAULT 0,
          integrity_status TEXT,
          error_message TEXT,
          created_at TEXT NOT NULL,
          completed_at TEXT
        );
      `);
    },
  },
  {
    version: 2,
    up(db) {
      db.run(
        "DELETE FROM app_settings WHERE key IN ('google_oauth_client_id', 'google_oauth_client_secret')",
      );
    },
  },
];

export function getHubSchemaVersion(db) {
  const tableExists = db.get(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'",
  );
  if (!tableExists) {
    return 0;
  }
  const row = db.get("SELECT MAX(version) AS version FROM schema_migrations");
  return Number(row?.version || 0);
}

function applyMigrations(db) {
  const currentVersion = getHubSchemaVersion(db);
  for (const migration of MIGRATIONS) {
    if (migration.version > currentVersion) {
      db.transaction(() => {
        migration.up(db);
        db.run(
          "INSERT OR REPLACE INTO schema_migrations (version, applied_at) VALUES (?, ?)",
          migration.version,
          new Date().toISOString(),
        );
      });
    }
  }
}

/**
 * Deletes oauth_transactions whose expires_at is older than 1 hour before nowMs.
 * @param {object} db
 * @param {number} [nowMs]
 * @returns {number}
 */
export function sweepExpiredOAuthTransactions(db, nowMs = Date.now()) {
  const cutoffIso = new Date(nowMs - 3600 * 1000).toISOString();
  const res = db.run(
    "DELETE FROM oauth_transactions WHERE expires_at < ?",
    cutoffIso,
  );
  return Number(res?.changes || 0);
}

export const DEFAULT_ROLLBACK_MAX_AGE_DAYS = 7;
export const DEFAULT_ROLLBACK_KEEP_LAST_N = 5;
export const ROLLBACK_MAX_AGE_DAYS_MIN = 1;
export const ROLLBACK_MAX_AGE_DAYS_MAX = 365;
export const ROLLBACK_KEEP_LAST_N_MIN = 1;
export const ROLLBACK_KEEP_LAST_N_MAX = 100;

export function readRollbackRetentionFromDb(db) {
  if (!db || typeof db.get !== "function") {
    return {
      maxAgeDays: DEFAULT_ROLLBACK_MAX_AGE_DAYS,
      keepLastN: DEFAULT_ROLLBACK_KEEP_LAST_N,
    };
  }
  const ageRow = db.get(
    "SELECT value FROM app_settings WHERE key = 'rollback_max_age_days'",
  );
  const keepRow = db.get(
    "SELECT value FROM app_settings WHERE key = 'rollback_keep_last_n'",
  );
  const parsedAge = Number.parseInt(ageRow?.value, 10);
  const parsedKeep = Number.parseInt(keepRow?.value, 10);
  return {
    maxAgeDays:
      Number.isInteger(parsedAge) &&
      parsedAge >= ROLLBACK_MAX_AGE_DAYS_MIN &&
      parsedAge <= ROLLBACK_MAX_AGE_DAYS_MAX
        ? parsedAge
        : DEFAULT_ROLLBACK_MAX_AGE_DAYS,
    keepLastN:
      Number.isInteger(parsedKeep) &&
      parsedKeep >= ROLLBACK_KEEP_LAST_N_MIN &&
      parsedKeep <= ROLLBACK_KEEP_LAST_N_MAX
        ? parsedKeep
        : DEFAULT_ROLLBACK_KEEP_LAST_N,
  };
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

/**
 * Opens a hub.db connection (file or :memory:), enforces WAL, foreign_keys=ON, busy_timeout=5000,
 * applies migrations, and sweeps expired OAuth transactions.
 */
export function openHubDb(options = {}) {
  const {
    rootDir,
    path: customPath,
    driver = "auto",
    busyTimeout = 5000,
    walMode = true,
  } = options;

  const targetPath =
    customPath === ":memory:"
      ? ":memory:"
      : path.resolve(customPath || getAntigravityPaths(rootDir).hub.hubDb);

  if (targetPath !== ":memory:") {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true, mode: 0o700 });
  }

  const db = createConnection({
    path: targetPath,
    readonly: false,
    driver,
    busyTimeout,
    walMode: targetPath !== ":memory:" && walMode,
  });

  if (db.driver === "better-sqlite3") {
    db.pragma("foreign_keys = ON");
  } else {
    db.exec("PRAGMA foreign_keys = ON;");
  }

  applyMigrations(db);
  sweepExpiredOAuthTransactions(db);
  if (targetPath !== ":memory:") {
    const rollbackRoot = path.join(path.dirname(targetPath), "rollback");
    pruneStaleRollbackDirs({
      rollbackRoot,
      ...readRollbackRetentionFromDb(db),
    });
  }

  return db;
}

/**
 * Returns a cached hub.db connection for the given rootDir/path.
 */
export function getHubDb(options = {}) {
  const { refresh = false, rootDir, path: customPath, ...rest } = options;
  const targetPath =
    customPath === ":memory:"
      ? ":memory:"
      : path.resolve(customPath || getAntigravityPaths(rootDir).hub.hubDb);

  if (targetPath === ":memory:") {
    return openHubDb({ path: ":memory:", ...rest });
  }

  const existing = cachedHubDbs.get(targetPath);
  if (refresh && existing) {
    try {
      existing.close();
    } catch {}
    cachedHubDbs.delete(targetPath);
  }

  let conn = cachedHubDbs.get(targetPath);
  if (!conn || !conn.isOpen) {
    conn = openHubDb({ path: targetPath, rootDir, ...rest });
    cachedHubDbs.set(targetPath, conn);
  }
  return conn;
}

export function closeHubConnections() {
  for (const conn of cachedHubDbs.values()) {
    try {
      conn.close();
    } catch {}
  }
  cachedHubDbs.clear();
}

registerConnectionCloseHook(closeHubConnections);
