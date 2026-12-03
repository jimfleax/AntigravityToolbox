import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createConnection, closeAllConnections } from "../../src/db/connection.js";
import {
  openHubDb,
  getHubDb,
  closeHubConnections,
  getHubSchemaVersion,
  sweepExpiredOAuthTransactions,
} from "../../src/db/hubConnection.js";
import { pruneStaleRollbackDirs } from "../../src/services/restore/restoreRollback.js";
import { getAntigravityPaths } from "../../src/config/paths.js";

describe("hubDb & hubConnection.js", () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-hubdb-test-"));
  });

  afterEach(() => {
    closeHubConnections();
    closeAllConnections();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it.each(["better-sqlite3", "node:sqlite"])(
    "opens hub.db with WAL, foreign_keys=ON, busy_timeout=5000 and v3 schema using %s",
    (driver) => {
      const db = openHubDb({ rootDir: tmpDir, driver });
      expect(db.driver).toBe(driver);
      expect(getHubSchemaVersion(db)).toBe(3);

      const fk = db.pragma("foreign_keys");
      const fkVal = Array.isArray(fk)
        ? (fk[0]?.foreign_keys ?? Object.values(fk[0] || {})[0])
        : fk;
      expect(Number(fkVal)).toBe(1);

      const jm = db.pragma("journal_mode");
      const jmVal = Array.isArray(jm)
        ? (jm[0]?.journal_mode ?? Object.values(jm[0] || {})[0])
        : jm;
      expect(String(jmVal).toLowerCase()).toBe("wal");

      const bt = db.pragma("busy_timeout");
      const btVal = Array.isArray(bt)
        ? (bt[0]?.timeout ??
          bt[0]?.busy_timeout ??
          Object.values(bt[0] || {})[0])
        : bt;
      expect(Number(btVal)).toBe(5000);

      const tables = db
        .all(
          "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
        )
        .map((r) => r.name);

      expect(tables).toEqual([
        "app_settings",
        "backup_bundle_cache",
        "backup_snapshots",
        "oauth_transactions",
        "restore_jobs",
        "schema_migrations",
        "sessions",
        "sync_configs",
        "usage_snapshots",
        "users",
      ]);

      const paths = getAntigravityPaths(tmpDir);
      expect(fs.existsSync(paths.hub.hubDb)).toBe(true);
    },
  );

  it("cascades user deletion to sessions, sync_configs, backup_bundle_cache, backup_snapshots, and restore_jobs", () => {
    const db = openHubDb({ path: ":memory:" });
    const now = new Date().toISOString();

    db.run(
      `INSERT INTO users (owner_id, email, name, picture, last_login_at, last_verified_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      "owner-1",
      "user@example.com",
      "User",
      "",
      now,
      now,
      now,
      now,
    );

    db.run(
      `INSERT INTO sessions (session_id, owner_id, token_hash, runtime_mode, expires_at, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      "sess-1",
      "owner-1",
      "hash-1",
      "web",
      now,
      now,
      now,
    );

    db.run(
      `INSERT INTO sync_configs (owner_id, updated_at) VALUES (?, ?)`,
      "owner-1",
      now,
    );

    db.run(
      `INSERT INTO backup_bundle_cache (owner_id, entity_type, entity_key, content_sha256, encrypted, drive_file_id, bundle_bytes, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      "owner-1",
      "chat",
      "antigravity-cli:c1",
      "sha1",
      0,
      "file-1",
      100,
      now,
    );

    db.run(
      `INSERT INTO backup_snapshots (snapshot_id, owner_id, drive_manifest_file_id, selection_mode, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      "snap-1",
      "owner-1",
      "man-1",
      "all",
      "completed",
      now,
    );

    db.run(
      `INSERT INTO restore_jobs (restore_id, owner_id, snapshot_id, conflict_policy, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      "rest-1",
      "owner-1",
      "snap-1",
      "skip",
      "completed",
      now,
    );

    db.run("DELETE FROM users WHERE owner_id = ?", "owner-1");

    expect(db.get("SELECT COUNT(*) AS c FROM sessions").c).toBe(0);
    expect(db.get("SELECT COUNT(*) AS c FROM sync_configs").c).toBe(0);
    expect(db.get("SELECT COUNT(*) AS c FROM backup_bundle_cache").c).toBe(0);
    expect(db.get("SELECT COUNT(*) AS c FROM backup_snapshots").c).toBe(0);
    expect(db.get("SELECT COUNT(*) AS c FROM restore_jobs").c).toBe(0);
  });

  it("sweeps expired oauth_transactions (> 1h past expires_at) while keeping recent/pending rows", () => {
    const db = openHubDb({ path: ":memory:" });
    const nowMs = Date.now();
    const staleExpired = new Date(nowMs - 2 * 3600 * 1000).toISOString(); // 2h ago
    const recentExpired = new Date(nowMs - 10 * 60 * 1000).toISOString(); // 10m ago
    const futureValid = new Date(nowMs + 5 * 60 * 1000).toISOString(); // +5m
    const created = new Date(nowMs).toISOString();

    const insertTx = (id, state, expiresAt) => {
      db.run(
        `INSERT INTO oauth_transactions (tx_id, tx_secret_hash, flow, mode, state, code_verifier_enc, status, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        `hash-${id}`,
        "auth",
        "web",
        state,
        "enc-verifier",
        "pending",
        expiresAt,
        created,
      );
    };

    insertTx("tx-stale", "state-1", staleExpired);
    insertTx("tx-recent", "state-2", recentExpired);
    insertTx("tx-valid", "state-3", futureValid);

    const removed = sweepExpiredOAuthTransactions(db, nowMs);
    expect(removed).toBe(1);

    const remaining = db
      .all("SELECT tx_id FROM oauth_transactions ORDER BY tx_id")
      .map((r) => r.tx_id);
    expect(remaining).toEqual(["tx-recent", "tx-valid"]);
  });

  it("prunes stale rollback directories by age while keeping at least keepLastN", () => {
    const paths = getAntigravityPaths(tmpDir);
    const rollbackRoot = paths.hub.rollbackDir;
    fs.mkdirSync(rollbackRoot, { recursive: true });

    const nowMs = Date.now();
    const dirs = [
      { name: "restore-oldest", ageDays: 20 },
      { name: "restore-old-2", ageDays: 15 },
      { name: "restore-old-3", ageDays: 10 },
      { name: "restore-recent-1", ageDays: 2 },
      { name: "restore-recent-2", ageDays: 1 },
    ];

    for (const d of dirs) {
      const full = path.join(rollbackRoot, d.name);
      fs.mkdirSync(full, { recursive: true });
      const mtime = new Date(nowMs - d.ageDays * 24 * 3600 * 1000);
      fs.utimesSync(full, mtime, mtime);
    }

    // Keep last 3, maxAge 7 days -> keeps recent-1, recent-2, and old-3 (as 3rd newest), deletes oldest & old-2
    const pruned = pruneStaleRollbackDirs({
      rootDir: tmpDir,
      maxAgeDays: 7,
      keepLastN: 3,
      nowMs,
    });
    expect(pruned.sort()).toEqual(["restore-old-2", "restore-oldest"]);

    const remaining = fs.readdirSync(rollbackRoot).sort();
    expect(remaining).toEqual([
      "restore-old-3",
      "restore-recent-1",
      "restore-recent-2",
    ]);
  });

  it("closes hub.db via closeAllConnections() and leaves sibling conversation_summaries.db untouched", () => {
    const paths = getAntigravityPaths(tmpDir);
    fs.mkdirSync(paths.cli.root, { recursive: true });
    const summariesConn = createConnection({
      path: paths.cli.summariesDb,
      readonly: false,
    });
    summariesConn.exec(
      "CREATE TABLE IF NOT EXISTS conversation_summaries (id TEXT PRIMARY KEY, title TEXT);",
    );
    summariesConn.run(
      "INSERT INTO conversation_summaries (id, title) VALUES (?, ?)",
      "c1",
      "Original Title",
    );
    summariesConn.close();

    const hub = getHubDb({ rootDir: tmpDir });
    expect(hub.isOpen).toBe(true);

    closeAllConnections();
    expect(hub.isOpen).toBe(false);

    // Verify conversation_summaries.db schema and data are 100% unmodified
    const verifyConn = createConnection({
      path: paths.cli.summariesDb,
      readonly: true,
    });
    const tables = verifyConn
      .all("SELECT name FROM sqlite_master WHERE type='table'")
      .map((r) => r.name);
    expect(tables).toEqual(["conversation_summaries"]);
    expect(
      verifyConn.get(
        "SELECT id, title FROM conversation_summaries WHERE id = ?",
        "c1",
      ),
    ).toEqual({
      id: "c1",
      title: "Original Title",
    });
    verifyConn.close();
  });
});
