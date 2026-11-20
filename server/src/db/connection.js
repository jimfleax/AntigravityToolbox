import fs from 'node:fs';
import { PATHS, getAntigravityPaths } from '../config/paths.js';

let BetterSqlite3 = null;
try {
  const mod = await import('better-sqlite3');
  BetterSqlite3 = mod.default || mod;
} catch {
  // Better-sqlite3 native bindings not installed or failed to compile
}

let NodeSqlite = null;
try {
  const mod = await import('node:sqlite');
  NodeSqlite = mod.DatabaseSync ? mod : null;
} catch {
  // node:sqlite unavailable
}

/**
 * Normalizes query parameters for positional or named arguments.
 */
function normalizeParams(params) {
  if (params.length === 1 && Array.isArray(params[0])) {
    return params[0];
  }
  if (params.length === 1 && typeof params[0] === 'object' && params[0] !== null) {
    return params[0];
  }
  return params;
}

export class SqliteDatabaseWrapper {
  constructor(rawDb, driverName, isReadOnly) {
    this._db = rawDb;
    this._driver = driverName;
    this._readonly = isReadOnly;
    this._closed = false;
  }

  get driver() {
    return this._driver;
  }

  get readonly() {
    return this._readonly;
  }

  get isOpen() {
    return !this._closed;
  }

  get raw() {
    return this._db;
  }

  prepare(sql) {
    const stmt = this._db.prepare(sql);
    if (this._driver === 'better-sqlite3') {
      return stmt;
    }
    // node:sqlite compatibility wrapper for stmt.all / stmt.get / stmt.run
    return {
      all: (...args) => {
        const norm = normalizeParams(args);
        return Array.isArray(norm) ? stmt.all(...norm) : stmt.all(norm);
      },
      get: (...args) => {
        const norm = normalizeParams(args);
        return Array.isArray(norm) ? stmt.get(...norm) : stmt.get(norm);
      },
      run: (...args) => {
        const norm = normalizeParams(args);
        return Array.isArray(norm) ? stmt.run(...norm) : stmt.run(norm);
      }
    };
  }

  all(sql, ...params) {
    const norm = normalizeParams(params);
    const stmt = this._db.prepare(sql);
    return Array.isArray(norm) ? stmt.all(...norm) : stmt.all(norm);
  }

  get(sql, ...params) {
    const norm = normalizeParams(params);
    const stmt = this._db.prepare(sql);
    return Array.isArray(norm) ? stmt.get(...norm) : stmt.get(norm);
  }

  run(sql, ...params) {
    const norm = normalizeParams(params);
    const stmt = this._db.prepare(sql);
    return Array.isArray(norm) ? stmt.run(...norm) : stmt.run(norm);
  }

  exec(sql) {
    this._db.exec(sql);
  }

  pragma(pragmaStr) {
    if (this._driver === 'better-sqlite3') {
      return this._db.pragma(pragmaStr);
    } else {
      return this._db.prepare(`PRAGMA ${pragmaStr}`).all();
    }
  }

  transaction(fn) {
    if (this._driver === 'better-sqlite3') {
      return this._db.transaction(fn)();
    } else {
      this._db.exec('BEGIN IMMEDIATE TRANSACTION;');
      try {
        const result = fn();
        this._db.exec('COMMIT;');
        return result;
      } catch (err) {
        this._db.exec('ROLLBACK;');
        throw err;
      }
    }
  }

  close() {
    if (!this._closed && this._db) {
      this._db.close();
      this._closed = true;
    }
  }
}

const activeConnections = new Set();
let cachedSummariesDb = null;
let cachedWritableDb = null;
let injectedDbInstance = null;

export function createConnection(options = {}) {
  const {
    path: dbPath = PATHS.cli.summariesDb,
    readonly = true,
    driver = 'auto',
    busyTimeout = 5000,
    walMode = true
  } = options;

  if (readonly && !fs.existsSync(dbPath)) {
    throw new Error(`Cannot open SQLite database: file does not exist at "${dbPath}"`);
  }

  let selectedDriver = driver;
  if (selectedDriver === 'auto') {
    selectedDriver = BetterSqlite3 ? 'better-sqlite3' : (NodeSqlite ? 'node:sqlite' : null);
  }

  if (!selectedDriver) {
    throw new Error('No SQLite driver available. Ensure better-sqlite3 or node:sqlite is accessible.');
  }

  let rawDb;
  let actualDriver = selectedDriver;

  if (selectedDriver === 'better-sqlite3') {
    try {
      rawDb = new BetterSqlite3(dbPath, {
        readonly,
        fileMustExist: readonly
      });
      rawDb.pragma(`busy_timeout = ${busyTimeout}`);
      if (!readonly && walMode) {
        rawDb.pragma('journal_mode = WAL');
      }
    } catch (err) {
      if (driver === 'auto' && NodeSqlite) {
        actualDriver = 'node:sqlite';
        rawDb = new NodeSqlite.DatabaseSync(dbPath, {
          readOnly: readonly
        });
        rawDb.exec(`PRAGMA busy_timeout = ${busyTimeout};`);
        if (!readonly && walMode) {
          rawDb.exec('PRAGMA journal_mode = WAL;');
        }
      } else {
        throw err;
      }
    }
  } else if (selectedDriver === 'node:sqlite') {
    if (!NodeSqlite) {
      throw new Error('node:sqlite driver requested but not available');
    }
    rawDb = new NodeSqlite.DatabaseSync(dbPath, {
      readOnly: readonly
    });
    rawDb.exec(`PRAGMA busy_timeout = ${busyTimeout};`);
    if (!readonly && walMode) {
      rawDb.exec('PRAGMA journal_mode = WAL;');
    }
  } else {
    throw new Error(`Unsupported driver: ${selectedDriver}`);
  }

  const wrapper = new SqliteDatabaseWrapper(rawDb, actualDriver, readonly);
  activeConnections.add(wrapper);
  return wrapper;
}

export function getSummariesDb(options = {}) {
  if (injectedDbInstance) {
    return injectedDbInstance;
  }

  const { refresh = false, rootDir, ...connOptions } = options;
  if (refresh && cachedSummariesDb) {
    cachedSummariesDb.close();
    activeConnections.delete(cachedSummariesDb);
    cachedSummariesDb = null;
  }

  if (!cachedSummariesDb || !cachedSummariesDb.isOpen) {
    const defaultPath = rootDir ? getAntigravityPaths(rootDir).cli.summariesDb : PATHS.cli.summariesDb;
    cachedSummariesDb = createConnection({
      path: connOptions.path || defaultPath,
      readonly: true,
      ...connOptions
    });
  }

  return cachedSummariesDb;
}

export function getDb(dbPath = PATHS.cli.summariesDb, options = {}) {
  if (injectedDbInstance) {
    return injectedDbInstance;
  }
  return getSummariesDb({ path: dbPath, ...options });
}

export function getWritableDb(options = {}) {
  if (injectedDbInstance) {
    return injectedDbInstance;
  }

  const { refresh = false, rootDir, ...connOptions } = options;
  if (refresh && cachedWritableDb) {
    cachedWritableDb.close();
    activeConnections.delete(cachedWritableDb);
    cachedWritableDb = null;
  }

  if (!cachedWritableDb || !cachedWritableDb.isOpen) {
    const defaultPath = rootDir ? getAntigravityPaths(rootDir).cli.summariesDb : PATHS.cli.summariesDb;
    cachedWritableDb = createConnection({
      path: connOptions.path || defaultPath,
      readonly: false,
      walMode: true,
      busyTimeout: 5000,
      ...connOptions
    });
  }

  return cachedWritableDb;
}

export function executeWriteTransaction(callback, options = {}) {
  const db = options.db || getWritableDb(options);
  return db.transaction(callback);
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
  if (cachedSummariesDb) {
    try {
      cachedSummariesDb.close();
    } catch {}
    cachedSummariesDb = null;
  }
  if (cachedWritableDb) {
    try {
      cachedWritableDb.close();
    } catch {}
    cachedWritableDb = null;
  }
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
  cachedSummariesDb = null;
  cachedWritableDb = null;
  injectedDbInstance = null;
}
