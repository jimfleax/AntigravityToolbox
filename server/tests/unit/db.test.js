import { describe, it, expect, beforeEach, afterEach } from "vitest";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import {
  createConnection,
  getSummariesDb,
  getWritableDb,
  executeWriteTransaction,
  closeAllConnections,
  SqliteDatabaseWrapper,
  inspectSqliteDatabase,
} from "../../src/db/connection.js";
import { getAntigravityPaths } from "../../src/config/paths.js";

describe("SQLite Connection Manager (server/src/db/connection.js)", () => {
  const tempDbDir = path.join(os.tmpdir(), `agy-db-test-${Date.now()}`);
  const tempDbPath = path.join(tempDbDir, "test.db");

  beforeEach(() => {
    fs.mkdirSync(tempDbDir, { recursive: true });
    // Create seed database with writable connection
    const seedConn = createConnection({
      path: tempDbPath,
      readonly: false,
      driver: "node:sqlite",
    });
    seedConn.exec(`
      CREATE TABLE test_items (id TEXT PRIMARY KEY, value INTEGER, title TEXT);
      INSERT INTO test_items VALUES ('item-1', 10, 'First Item');
      INSERT INTO test_items VALUES ('item-2', 20, 'Second Item');
    `);
    seedConn.close();
  });

  afterEach(() => {
    closeAllConnections();
    if (fs.existsSync(tempDbDir)) {
      fs.rmSync(tempDbDir, { recursive: true, force: true });
    }
  });

  it("should query data correctly using better-sqlite3 driver in read-only mode", () => {
    const db = createConnection({
      path: tempDbPath,
      readonly: true,
      driver: "better-sqlite3",
    });
    expect(db.driver).toBe("better-sqlite3");
    expect(db.readonly).toBe(true);

    const rows = db.all("SELECT * FROM test_items ORDER BY value ASC");
    expect(rows).toHaveLength(2);
    expect(rows[0].id).toBe("item-1");

    const single = db.get("SELECT * FROM test_items WHERE id = ?", "item-2");
    expect(single).toBeDefined();
    expect(single.value).toBe(20);

    db.close();
  });

  it("should query data correctly using node:sqlite driver in read-only mode", () => {
    const db = createConnection({
      path: tempDbPath,
      readonly: true,
      driver: "node:sqlite",
    });
    expect(db.driver).toBe("node:sqlite");
    expect(db.readonly).toBe(true);

    const rows = db.all("SELECT * FROM test_items ORDER BY value ASC");
    expect(rows).toHaveLength(2);
    expect(rows[0].id).toBe("item-1");

    const single = db.get("SELECT * FROM test_items WHERE id = ?", "item-2");
    expect(single).toBeDefined();
    expect(single.value).toBe(20);

    db.close();
  });

  it("should prevent writes when connection is opened read-only", () => {
    const db = createConnection({ path: tempDbPath, readonly: true });
    expect(() => {
      db.run("INSERT INTO test_items VALUES (?, ?, ?)", "item-3", 30, "Third");
    }).toThrow();
    db.close();
  });

  it("should throw when opening non-existent database file in read-only mode", () => {
    const nonExistent = path.join(tempDbDir, "does-not-exist.db");
    expect(() => {
      createConnection({ path: nonExistent, readonly: true });
    }).toThrow(/does not exist/i);
  });

  it("should configure busy_timeout PRAGMA on opened connections", () => {
    const db = createConnection({
      path: tempDbPath,
      readonly: true,
      busyTimeout: 7500,
    });
    const result = db.get("PRAGMA busy_timeout;");
    const timeout = result.timeout ?? Object.values(result)[0];
    expect(timeout).toBe(7500);
    db.close();
  });

  it("should support singleton getSummariesDb() connection without touching live ~/.gemini", () => {
    const paths = getAntigravityPaths(tempDbDir);
    fs.mkdirSync(paths.cli.root, { recursive: true });
    const seed = createConnection({
      path: paths.cli.summariesDb,
      readonly: false,
      driver: "node:sqlite",
    });
    seed.exec(
      "CREATE TABLE conversation_summaries (conversation_id TEXT PRIMARY KEY); INSERT INTO conversation_summaries VALUES ('c1');",
    );
    seed.close();

    const db = getSummariesDb({ rootDir: tempDbDir });
    expect(db).toBeInstanceOf(SqliteDatabaseWrapper);
    expect(getSummariesDb({ rootDir: tempDbDir })).toBe(db);
    const row = db.get("SELECT count(*) as count FROM conversation_summaries");
    expect(row.count).toBe(1);
  });

  it("should create writable connection with getWritableDb() and permit writes", () => {
    const writableDb = getWritableDb({ path: tempDbPath });
    expect(writableDb.readonly).toBe(false);
    writableDb.run(
      "INSERT INTO test_items VALUES (?, ?, ?)",
      "item-writable",
      99,
      "Writable Item",
    );

    const row = writableDb.get(
      "SELECT * FROM test_items WHERE id = ?",
      "item-writable",
    );
    expect(row).toBeDefined();
    expect(row.value).toBe(99);
  });

  it("should safely execute write transactions using executeWriteTransaction()", () => {
    const writableDb = getWritableDb({ path: tempDbPath });
    executeWriteTransaction(
      () => {
        writableDb.run(
          "INSERT INTO test_items VALUES (?, ?, ?)",
          "item-tx-1",
          101,
          "TX 1",
        );
        writableDb.run(
          "INSERT INTO test_items VALUES (?, ?, ?)",
          "item-tx-2",
          102,
          "TX 2",
        );
      },
      { db: writableDb },
    );

    const rows = writableDb.all(
      "SELECT * FROM test_items WHERE id LIKE ?",
      "item-tx-%",
    );
    expect(rows).toHaveLength(2);

    // Rollback on error
    expect(() => {
      executeWriteTransaction(
        () => {
          writableDb.run(
            "INSERT INTO test_items VALUES (?, ?, ?)",
            "item-tx-3",
            103,
            "TX 3",
          );
          throw new Error("Transaction abort");
        },
        { db: writableDb },
      );
    }).toThrow("Transaction abort");

    const aborted = writableDb.get(
      "SELECT * FROM test_items WHERE id = ?",
      "item-tx-3",
    );
    expect(aborted).toBeUndefined();
  });

  it("should read 64-bit SQLite integers exceeding Number.MAX_SAFE_INTEGER without overflowing", async () => {
    const writableDb = getWritableDb({
      path: tempDbPath,
      driver: "node:sqlite",
    });
    writableDb.exec(
      "CREATE TABLE IF NOT EXISTS bigint_items (id TEXT PRIMARY KEY, ns INTEGER)",
    );
    writableDb.run(
      "INSERT OR REPLACE INTO bigint_items (id, ns) VALUES (?, ?)",
      "ns-1",
      1795971766316694975n,
    );

    const rowGet = writableDb.get(
      "SELECT id, ns FROM bigint_items WHERE id = ?",
      "ns-1",
    );
    const rowsAll = writableDb.all(
      "SELECT id, ns FROM bigint_items WHERE id = ?",
      "ns-1",
    );
    const rowPrep = writableDb
      .prepare("SELECT id, ns FROM bigint_items WHERE id = ?")
      .get("ns-1");

    expect(rowGet.ns).toBe("1795971766316694975");
    expect(rowsAll[0].ns).toBe("1795971766316694975");
    expect(rowPrep.ns).toBe("1795971766316694975");
    expect(() => JSON.stringify(rowGet)).not.toThrow();
  });

  it("exposes resolved path on SqliteDatabaseWrapper", () => {
    const db = createConnection({ path: tempDbPath, readonly: true });
    expect(db.path).toBe(path.resolve(tempDbPath));
    expect(db.dbPath).toBe(path.resolve(tempDbPath));
    db.close();
  });

  it("inspectSqliteDatabase fingerprints missing, invalid, summaries, conversation, hub, and vscdb files", () => {
    const missingInfo = inspectSqliteDatabase(
      path.join(tempDbDir, "missing.db"),
    );
    expect(missingInfo.exists).toBe(false);
    expect(missingInfo.validSqlite).toBe(false);
    expect(missingInfo.profile).toBe("missing");

    const invalidPath = path.join(tempDbDir, "corrupt.db");
    fs.writeFileSync(invalidPath, "not a sqlite database");
    const invalidInfo = inspectSqliteDatabase(invalidPath);
    expect(invalidInfo.exists).toBe(true);
    expect(invalidInfo.validSqlite).toBe(false);
    expect(invalidInfo.profile).toBe("invalid");

    const summariesV3Path = path.join(tempDbDir, "summaries_v3.db");
    const sdb = createConnection({
      path: summariesV3Path,
      readonly: false,
      driver: "node:sqlite",
    });
    sdb.exec(`
      CREATE TABLE conversation_summaries (conversation_id TEXT PRIMARY KEY);
      CREATE TABLE conversation_parents (conversation_id TEXT PRIMARY KEY, parent_id TEXT);
      CREATE VIRTUAL TABLE conversations_fts USING fts5(conversation_id, title);
    `);
    sdb.close();
    fs.writeFileSync(`${summariesV3Path}-wal`, "wal-bytes");
    const summariesInfo = inspectSqliteDatabase(summariesV3Path);
    expect(summariesInfo.validSqlite).toBe(true);
    expect(summariesInfo.profile).toBe("summaries_v3");
    expect(summariesInfo.hasWal).toBe(true);
    expect(summariesInfo.sidecarBytes).toBeGreaterThan(0);

    const convDbPath = path.join(tempDbDir, "conv.db");
    const cdb = createConnection({
      path: convDbPath,
      readonly: false,
      driver: "node:sqlite",
    });
    cdb.exec(`
      CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, step_payload BLOB);
      CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB, size INTEGER);
    `);
    cdb.close();
    expect(inspectSqliteDatabase(convDbPath).profile).toBe("conversation_db");

    const vscdbPath = path.join(tempDbDir, "state.vscdb");
    const vdb = createConnection({
      path: vscdbPath,
      readonly: false,
      driver: "node:sqlite",
    });
    vdb.exec("CREATE TABLE ItemTable (key TEXT UNIQUE, value BLOB);");
    vdb.run(
      "INSERT INTO ItemTable (key, value) VALUES (?, ?)",
      "antigravityUnifiedStateSync.trajectorySummaries",
      "{}",
    );
    vdb.close();
    const vscdbInfo = inspectSqliteDatabase(vscdbPath);
    expect(vscdbInfo.profile).toBe("vscdb");
    expect(vscdbInfo.hasAntigravitySyncKeys).toBe(true);
  });
});
