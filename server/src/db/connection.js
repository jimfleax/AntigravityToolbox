import fs from "node:fs";
import path from "node:path";
import { PATHS, getAntigravityPaths } from "../config/paths.js";

let BetterSqlite3 = null;
try {
  const mod = await import("better-sqlite3");
  BetterSqlite3 = mod.default || mod;
} catch {
  // Better-sqlite3 native bindings not installed or failed to compile
}

let NodeSqlite = null;
try {
  const mod = await import("node:sqlite");
  NodeSqlite = mod.DatabaseSync ? mod : null;
} catch {
  // node:sqlite unavailable
}

const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

/**
 * Normalizes a SQLite column value returned with `setReadBigInts(true)`.
 * Safe-range integers become JS `number`; 64-bit integers exceeding
 * `Number.MAX_SAFE_INTEGER` (e.g. nanosecond timestamps) become exact decimal strings
 * so `JSON.stringify` and JS callers never overflow or throw.
 */
function normalizeSqliteValue(value) {
  if (typeof value === "bigint") {
    if (value >= MIN_SAFE_BIGINT && value <= MAX_SAFE_BIGINT) {
      return Number(value);
    }
    return value.toString();
  }
  return value;
}

function normalizeSqliteRow(row) {
  if (!row || typeof row !== "object") {
    return normalizeSqliteValue(row);
  }
  if (Array.isArray(row)) {
    return row.map(normalizeSqliteValue);
  }
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    out[k] = normalizeSqliteValue(v);
  }
  return out;
}

function prepareNodeSqliteStmt(rawDb, sql) {
  const stmt = rawDb.prepare(sql);
  if (typeof stmt.setReadBigInts === "function") {
    stmt.setReadBigInts(true);
  }
  return stmt;
}

/**
 * Normalizes query parameters for positional or named arguments.
 */
function normalizeParams(params) {
  if (params.length === 1 && Array.isArray(params[0])) {
    return params[0];
  }
  if (
    params.length === 1 &&
    typeof params[0] === "object" &&
    params[0] !== null
  ) {
    return params[0];
  }
  return params;
}

export class SqliteDatabaseWrapper {
  constructor(rawDb, driverName, isReadOnly, dbPath = null) {
    this._db = rawDb;
    this._driver = driverName;
    this._readonly = isReadOnly;
    this._path =
      typeof dbPath === "string"
        ? dbPath === ":memory:"
          ? ":memory:"
          : path.resolve(dbPath)
        : null;
    this._closed = false;
  }

  get driver() {
    return this._driver;
  }

  get readonly() {
    return this._readonly;
  }

  get path() {
    return this._path;
  }

  get dbPath() {
    return this._path;
  }

  get isOpen() {
    return !this._closed;
  }

  get raw() {
    return this._db;
  }

  prepare(sql) {
    if (this._driver === "better-sqlite3") {
      return this._db.prepare(sql);
    }
    const stmt = prepareNodeSqliteStmt(this._db, sql);
    // node:sqlite compatibility wrapper for stmt.all / stmt.get / stmt.run
    return {
      all: (...args) => {
        const norm = normalizeParams(args);
        const rows = Array.isArray(norm) ? stmt.all(...norm) : stmt.all(norm);
        return rows.map(normalizeSqliteRow);
      },
      get: (...args) => {
        const norm = normalizeParams(args);
        const row = Array.isArray(norm) ? stmt.get(...norm) : stmt.get(norm);
        return row === undefined ? undefined : normalizeSqliteRow(row);
      },
      run: (...args) => {
        const norm = normalizeParams(args);
        const res = Array.isArray(norm) ? stmt.run(...norm) : stmt.run(norm);
        return res ? normalizeSqliteRow(res) : res;
      },
    };
  }

  all(sql, ...params) {
    const norm = normalizeParams(params);
    if (this._driver === "better-sqlite3") {
      const stmt = this._db.prepare(sql);
      return Array.isArray(norm) ? stmt.all(...norm) : stmt.all(norm);
    }
    const stmt = prepareNodeSqliteStmt(this._db, sql);
    const rows = Array.isArray(norm) ? stmt.all(...norm) : stmt.all(norm);
    return rows.map(normalizeSqliteRow);
  }

  get(sql, ...params) {
    const norm = normalizeParams(params);
    if (this._driver === "better-sqlite3") {
      const stmt = this._db.prepare(sql);
      return Array.isArray(norm) ? stmt.get(...norm) : stmt.get(norm);
    }
    const stmt = prepareNodeSqliteStmt(this._db, sql);
    const row = Array.isArray(norm) ? stmt.get(...norm) : stmt.get(norm);
    return row === undefined ? undefined : normalizeSqliteRow(row);
  }

  run(sql, ...params) {
    const norm = normalizeParams(params);
    const stmt = this._db.prepare(sql);
    const res = Array.isArray(norm) ? stmt.run(...norm) : stmt.run(norm);
    return this._driver === "node:sqlite" && res
      ? normalizeSqliteRow(res)
      : res;
  }

  exec(sql) {
    this._db.exec(sql);
  }

  pragma(pragmaStr) {
    if (this._driver === "better-sqlite3") {
      return this._db.pragma(pragmaStr);
    } else {
      return this._db.prepare(`PRAGMA ${pragmaStr}`).all();
    }
  }

  transaction(fn) {
    if (typeof fn !== "function") {
      throw new TypeError("Transaction callback must be a function");
    }

    if (this._driver === "better-sqlite3") {
      const wrapped = () => {
        const result = fn();
        if (result && typeof result.then === "function") {
          throw new Error("Transaction callback must be synchronous");
        }
        return result;
      };
      return this._db.transaction(wrapped).immediate();
    }

    const depth = this._txDepth || 0;
    this._txDepth = depth + 1;
    const spName = `sp_hub_${depth}`;

    if (depth === 0) {
      this._db.exec("BEGIN IMMEDIATE TRANSACTION;");
    } else {
      this._db.exec(`SAVEPOINT ${spName};`);
    }

    try {
      const result = fn();
      if (result && typeof result.then === "function") {
        throw new Error("Transaction callback must be synchronous");
      }
      if (depth === 0) {
        this._db.exec("COMMIT;");
      } else {
        this._db.exec(`RELEASE SAVEPOINT ${spName};`);
      }
      return result;
    } catch (err) {
      try {
        if (depth === 0) {
          this._db.exec("ROLLBACK;");
        } else {
          this._db.exec(`ROLLBACK TO SAVEPOINT ${spName};`);
          this._db.exec(`RELEASE SAVEPOINT ${spName};`);
        }
      } catch {
        // ignore if SQLite already auto-rolled back
      }
      throw err;
    } finally {
      this._txDepth = depth;
    }
  }

  close() {
    if (!this._closed && this._db) {
      this._db.close();
      this._closed = true;
    }
    activeConnections.delete(this);
  }
}

const activeConnections = new Set();
const closeHooks = new Set();
const cachedSummariesDbs = new Map();
const cachedWritableDbs = new Map();
let injectedDbInstance = null;

/**
 * Registers a callback to run when closeAllConnections() shuts down database handles (e.g. hub.db).
 * @param {Function} fn
 * @returns {() => void} unregister function
 */
export function registerConnectionCloseHook(fn) {
  if (typeof fn === "function") {
    closeHooks.add(fn);
  }
  return () => {
    closeHooks.delete(fn);
  };
}

export function createConnection(options = {}) {
  const {
    path: dbPath = PATHS.cli.summariesDb,
    readonly = true,
    driver = "auto",
    busyTimeout = 5000,
    walMode = true,
  } = options;

  if (readonly && !fs.existsSync(dbPath)) {
    throw new Error(
      `Cannot open SQLite database: file does not exist at "${dbPath}"`,
    );
  }

  let selectedDriver = driver;
  if (selectedDriver === "auto") {
    selectedDriver = BetterSqlite3
      ? "better-sqlite3"
      : NodeSqlite
        ? "node:sqlite"
        : null;
  }

  if (!selectedDriver) {
    throw new Error(
      "No SQLite driver available. Ensure better-sqlite3 or node:sqlite is accessible.",
    );
  }

  let rawDb;
  let actualDriver = selectedDriver;

  if (selectedDriver === "better-sqlite3") {
    try {
      rawDb = new BetterSqlite3(dbPath, {
        readonly,
        fileMustExist: readonly,
      });
      rawDb.pragma(`busy_timeout = ${busyTimeout}`);
      if (!readonly && walMode) {
        rawDb.pragma("journal_mode = WAL");
      }
    } catch (err) {
      if (driver === "auto" && NodeSqlite) {
        actualDriver = "node:sqlite";
        rawDb = new NodeSqlite.DatabaseSync(dbPath, {
          readOnly: readonly,
        });
        rawDb.exec(`PRAGMA busy_timeout = ${busyTimeout};`);
        if (!readonly && walMode) {
          rawDb.exec("PRAGMA journal_mode = WAL;");
        }
      } else {
        throw err;
      }
    }
  } else if (selectedDriver === "node:sqlite") {
    if (!NodeSqlite) {
      throw new Error("node:sqlite driver requested but not available");
    }
    rawDb = new NodeSqlite.DatabaseSync(dbPath, {
      readOnly: readonly,
    });
    rawDb.exec(`PRAGMA busy_timeout = ${busyTimeout};`);
    if (!readonly && walMode) {
      rawDb.exec("PRAGMA journal_mode = WAL;");
    }
  } else {
    throw new Error(`Unsupported driver: ${selectedDriver}`);
  }

  const wrapper = new SqliteDatabaseWrapper(
    rawDb,
    actualDriver,
    readonly,
    dbPath,
  );
  activeConnections.add(wrapper);
  return wrapper;
}

export function getSummariesDb(options = {}) {
  if (injectedDbInstance) {
    return injectedDbInstance;
  }

  const { refresh = false, rootDir, ...connOptions } = options;
  const targetPath = path.resolve(
    connOptions.path || getAntigravityPaths(rootDir).cli.summariesDb,
  );
  const existing = cachedSummariesDbs.get(targetPath);

  if (refresh && existing) {
    existing.close();
    activeConnections.delete(existing);
    cachedSummariesDbs.delete(targetPath);
  }

  let conn = cachedSummariesDbs.get(targetPath);
  if (!conn || !conn.isOpen) {
    conn = createConnection({
      ...connOptions,
      path: targetPath,
      readonly: true,
    });
    cachedSummariesDbs.set(targetPath, conn);
  }

  return conn;
}

export function getDb(dbPath, options = {}) {
  if (injectedDbInstance) {
    return injectedDbInstance;
  }
  const passOpts = dbPath ? { ...options, path: dbPath } : { ...options };
  return getSummariesDb(passOpts);
}

export function getWritableDb(options = {}) {
  if (injectedDbInstance) {
    return injectedDbInstance;
  }

  const { refresh = false, rootDir, ...connOptions } = options;
  const targetPath = path.resolve(
    connOptions.path || getAntigravityPaths(rootDir).cli.summariesDb,
  );
  const existing = cachedWritableDbs.get(targetPath);

  if (refresh && existing) {
    existing.close();
    activeConnections.delete(existing);
    cachedWritableDbs.delete(targetPath);
  }

  let conn = cachedWritableDbs.get(targetPath);
  if (!conn || !conn.isOpen) {
    conn = createConnection({
      walMode: true,
      busyTimeout: 5000,
      ...connOptions,
      path: targetPath,
      readonly: false,
    });
    cachedWritableDbs.set(targetPath, conn);
  }

  return conn;
}

export function closeSummariesConnections(options = {}) {
  const { rootDir, path: customPath } = options;
  const targetPath = path.resolve(
    customPath || getAntigravityPaths(rootDir).cli.summariesDb,
  );
  for (const cache of [cachedSummariesDbs, cachedWritableDbs]) {
    const conn = cache.get(targetPath);
    if (conn) {
      try {
        conn.close();
      } catch {}
      activeConnections.delete(conn);
      cache.delete(targetPath);
    }
  }
}

export function executeWriteTransaction(callback, options = {}) {
  const db = options.db || getWritableDb(options);
  if (db instanceof SqliteDatabaseWrapper) {
    return db.transaction(callback);
  }
  const wrapped = () => {
    const result = callback();
    if (result && typeof result.then === "function") {
      throw new Error("Transaction callback must be synchronous");
    }
    return result;
  };
  const tx = db.transaction(wrapped);
  if (typeof tx === "function") {
    return typeof tx.immediate === "function" ? tx.immediate() : tx();
  }
  return tx;
}

export function setDb(db) {
  injectedDbInstance = db;
}

export function closeDb() {
  if (injectedDbInstance && injectedDbInstance.close) {
    try {
      injectedDbInstance.close();
    } catch {}
  }
  injectedDbInstance = null;
  for (const conn of cachedSummariesDbs.values()) {
    try {
      conn.close();
    } catch {}
  }
  cachedSummariesDbs.clear();
  for (const conn of cachedWritableDbs.values()) {
    try {
      conn.close();
    } catch {}
  }
  cachedWritableDbs.clear();
}

export function closeAllConnections() {
  closeDb();
  for (const conn of activeConnections) {
    try {
      conn.close();
    } catch {
      // ignore
    }
  }
  activeConnections.clear();
  for (const hook of closeHooks) {
    try {
      hook();
    } catch {
      // ignore
    }
  }
  cachedSummariesDbs.clear();
  cachedWritableDbs.clear();
  injectedDbInstance = null;
}

/**
 * Deletes stale SQLite -wal and -shm sidecar files at dbPath if present.
 * @param {string} dbPath
 */
export function removeWalSidecars(dbPath) {
  if (!dbPath) return;
  for (const suffix of ["-wal", "-shm"]) {
    const sidecar = `${dbPath}${suffix}`;
    if (fs.existsSync(sidecar)) {
      fs.rmSync(sidecar, { force: true });
    }
  }
}

/**
 * Performs an online WAL-safe SQLite backup from srcPath (or an existing dbWrapper) to destPath,
 * and validates the resulting database with PRAGMA quick_check === 'ok'.
 * @param {{ dbWrapper?: SqliteDatabaseWrapper, srcPath?: string, destPath: string }} options
 * @returns {Promise<{ destPath: string, quickCheck: string }>}
 */
export async function onlineBackupSqlite({ dbWrapper, srcPath, destPath }) {
  if (!destPath) {
    throw new Error("onlineBackupSqlite requires destPath");
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  if (fs.existsSync(destPath)) {
    fs.rmSync(destPath, { force: true });
  }
  removeWalSidecars(destPath);

  let ownWrapper = false;
  let wrapper = dbWrapper;
  if (!wrapper) {
    if (!srcPath) {
      throw new Error(
        "onlineBackupSqlite requires either dbWrapper or srcPath",
      );
    }
    wrapper = createConnection({ path: srcPath, readonly: true });
    ownWrapper = true;
  }

  try {
    if (
      wrapper.driver === "better-sqlite3" &&
      typeof wrapper.raw?.backup === "function"
    ) {
      await wrapper.raw.backup(destPath);
    } else {
      const escapedDest = destPath.replace(/'/g, "''");
      wrapper.exec(`VACUUM INTO '${escapedDest}';`);
    }
  } finally {
    if (ownWrapper) {
      try {
        wrapper.close();
      } catch {}
    }
  }

  const verifyConn = createConnection({ path: destPath, readonly: true });
  try {
    const rows = verifyConn.pragma("quick_check");
    const result =
      Array.isArray(rows) && rows.length === 1 && rows[0]
        ? Object.values(rows[0])[0]
        : null;
    if (result !== "ok") {
      throw new Error(
        `SQLite quick_check failed for backup at "${destPath}": ${result}`,
      );
    }
    return { destPath, quickCheck: result };
  } finally {
    try {
      verifyConn.close();
    } catch {}
  }
}

/**
 * Runs PRAGMA integrity_check (or quick_check) on a SQLite database file in readonly mode.
 * @param {string} dbPath
 * @param {{ full?: boolean }} [options]
 * @returns {{ ok: boolean, result: string | null, rows: Array<Record<string, unknown>> }}
 */
export function verifySqliteIntegrity(dbPath, { full = true } = {}) {
  let conn = null;
  try {
    conn = createConnection({ path: dbPath, readonly: true });
    const rows = conn.pragma(full ? "integrity_check" : "quick_check");
    const result =
      Array.isArray(rows) && rows.length === 1 && rows[0]
        ? Object.values(rows[0])[0]
        : null;
    return {
      ok: result === "ok",
      result,
      rows: Array.isArray(rows) ? rows : [],
    };
  } catch (err) {
    return {
      ok: false,
      result: err?.message || "SQLite integrity check failed",
      rows: [],
    };
  } finally {
    if (conn) {
      try {
        conn.close();
      } catch {}
    }
  }
}

const SQLITE_MAGIC_HEADER = "SQLite format 3\0";

function hasSqliteMagicHeader(filePath) {
  let fd = null;
  try {
    fd = fs.openSync(filePath, "r");
    const buf = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
    if (bytesRead < 16) return false;
    return buf.toString("utf8", 0, 16) === SQLITE_MAGIC_HEADER;
  } catch {
    return false;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {}
    }
  }
}

function classifySqliteTables(tableSet) {
  if (
    tableSet.has("conversation_summaries") &&
    tableSet.has("conversations_fts") &&
    tableSet.has("conversation_parents")
  ) {
    return "summaries_v3";
  }
  if (tableSet.has("conversation_summaries")) {
    return "summaries_legacy";
  }
  if (tableSet.has("steps") && tableSet.has("gen_metadata")) {
    return "conversation_db";
  }
  if (
    tableSet.has("schema_migrations") &&
    tableSet.has("users") &&
    tableSet.has("backup_snapshots")
  ) {
    return "hub";
  }
  if (tableSet.has("ItemTable")) {
    return "vscdb";
  }
  return "unknown";
}

/**
 * Safely inspects a SQLite database file on disk without throwing, verifying its header,
 * sidecar files (-wal/-shm), and schema fingerprint.
 * @param {string} dbPath
 * @returns {{
 *   path: string | null,
 *   exists: boolean,
 *   validSqlite: boolean,
 *   profile: string,
 *   sizeBytes: number,
 *   sidecarBytes: number,
 *   hasWal: boolean,
 *   hasShm: boolean,
 *   tables: string[],
 *   hasAntigravitySyncKeys: boolean,
 *   error: string | null,
 * }}
 */
export function inspectSqliteDatabase(dbPath) {
  const emptyResult = {
    path: dbPath ? path.resolve(dbPath) : null,
    exists: false,
    validSqlite: false,
    profile: "missing",
    sizeBytes: 0,
    sidecarBytes: 0,
    hasWal: false,
    hasShm: false,
    tables: [],
    hasAntigravitySyncKeys: false,
    error: null,
  };

  if (!dbPath || typeof dbPath !== "string") {
    return emptyResult;
  }

  const resolvedPath = path.resolve(dbPath);
  let stat;
  try {
    stat = fs.statSync(resolvedPath);
  } catch {
    return { ...emptyResult, path: resolvedPath };
  }

  if (!stat.isFile()) {
    return {
      ...emptyResult,
      path: resolvedPath,
      exists: true,
      profile: "invalid",
      error: "Target path is not a regular file",
    };
  }

  let hasWal = false;
  let hasShm = false;
  let sidecarBytes = 0;
  for (const [suffix, flag] of [
    ["-wal", "wal"],
    ["-shm", "shm"],
  ]) {
    try {
      const s = fs.statSync(`${resolvedPath}${suffix}`);
      if (s.isFile()) {
        sidecarBytes += s.size;
        if (flag === "wal") hasWal = true;
        else hasShm = true;
      }
    } catch {}
  }

  if (!hasSqliteMagicHeader(resolvedPath)) {
    return {
      path: resolvedPath,
      exists: true,
      validSqlite: false,
      profile: "invalid",
      sizeBytes: stat.size,
      sidecarBytes,
      hasWal,
      hasShm,
      tables: [],
      hasAntigravitySyncKeys: false,
      error: "Invalid or missing SQLite3 file header",
    };
  }

  let conn = null;
  try {
    conn = createConnection({ path: resolvedPath, readonly: true });
    const tableRows = conn.all(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    );
    const tables = tableRows.map((r) => r.name).filter(Boolean);
    const tableSet = new Set(tables);
    const profile = classifySqliteTables(tableSet);

    let hasAntigravitySyncKeys = false;
    if (profile === "vscdb") {
      try {
        const keyRow = conn.get(
          "SELECT 1 AS found FROM ItemTable WHERE key LIKE 'antigravityUnifiedStateSync.%' LIMIT 1",
        );
        hasAntigravitySyncKeys = Boolean(keyRow);
      } catch {}
    }

    return {
      path: resolvedPath,
      exists: true,
      validSqlite: true,
      profile,
      sizeBytes: stat.size,
      sidecarBytes,
      hasWal,
      hasShm,
      tables,
      hasAntigravitySyncKeys,
      error: null,
    };
  } catch (err) {
    return {
      path: resolvedPath,
      exists: true,
      validSqlite: false,
      profile: "invalid",
      sizeBytes: stat.size,
      sidecarBytes,
      hasWal,
      hasShm,
      tables: [],
      hasAntigravitySyncKeys: false,
      error: err?.message || "Failed to inspect SQLite database",
    };
  } finally {
    if (conn) {
      try {
        conn.close();
      } catch {}
    }
  }
}
