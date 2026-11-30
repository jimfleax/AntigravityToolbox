# Phase 1: Storage Layer & Antigravity Data Discovery Implementation Plan

**Goal:** Establish cross-platform path resolution, dual-driver safe SQLite database connectivity (`better-sqlite3` primary with `node:sqlite` fallback), workspace URI project mapping, and full filesystem-to-database reconciliation services for Antigravity conversation data.

**Architecture:** Decoupled backend architecture in `server/src/`. A path resolution module resolves `~/.gemini` storage hierarchies with environment overrides (`ANTIGRAVITY_DATA_DIR`). A unified SQLite adapter encapsulates database access in safe read-only WAL mode with non-blocking busy timeouts, supporting both `better-sqlite3` and native `node:sqlite` (Node 22+). A project resolver parses `projects.json` and URI patterns. A discovery audit service scans filesystem artifacts against SQLite to catalog orphaned, missing, and active presence lock sessions.

**Tech Stack:** Node.js v22.23.1 (ES Modules), Vitest v3.0.7, `better-sqlite3` v11.8.1, native `node:sqlite` (`DatabaseSync`), Express v4.21.2.

---

## Architecture Seams & Component Boundaries

```mermaid
flowchart TD
    subgraph Env["Environment & Storage"]
        ENV_VAR["ANTIGRAVITY_DATA_DIR / ~/.gemini"]
        PJ["projects.json"]
        CS_DB["antigravity-cli/conversation_summaries.db (WAL)"]
        CLI_FS["antigravity-cli/ (conversations/, brain/, presence/)"]
        IDE_FS["antigravity/ (conversations/, brain/)"]
    end

    subgraph ConfigLayer["Configuration Layer"]
        PATHS["server/src/config/paths.js\n- getAntigravityPaths()\n- resolveConversationDbPath()\n- resolveBrainDirPath()\n- resolveTranscriptPath()"]
    end

    subgraph DBLayer["Database Abstraction Layer"]
        CONN["server/src/db/connection.js\nSqliteDatabaseWrapper\n- Driver: better-sqlite3 | node:sqlite\n- Read-only default\n- PRAGMA busy_timeout = 5000\n- all(), get(), run(), exec(), transaction()"]
    end

    subgraph ServiceLayer["Service Layer"]
        PROJ["server/src/services/projectService.js\n- loadProjects()\n- normalizeWorkspaceUri()\n- resolveProject()\n- getAllConfiguredProjects()"]
        DISC["server/src/services/discoveryService.js\n- scanDiskConversations()\n- auditConversations()\n- getOrphanedConversations()\n- getActiveSessions()"]
    end

    ENV_VAR --> PATHS
    PATHS --> CONN
    PATHS --> PROJ
    PATHS --> DISC
    PJ --> PROJ
    CS_DB --> CONN
    CONN --> DISC
    CLI_FS --> DISC
    IDE_FS --> DISC
```

---

## Tasks Breakdown

### Task 1: Cross-Platform Storage Locator & Path Resolver

**Files:**

- Create/Modify: `server/src/config/paths.js`
- Test: `server/tests/paths.test.js`

#### Seam Specification

`server/src/config/paths.js` exports:

- `getAntigravityPaths(customRootDir?: string): PathsConfig`: Resolves root directory (argument > `process.env.ANTIGRAVITY_DATA_DIR` > `~/.gemini`), expanding all subpaths (`cli`, `ide`, `projectsJson`).
- `PATHS: PathsConfig`: Pre-evaluated singleton for standard application execution.
- `resolveConversationDbPath(conversationId: string, appDataDir?: string, rootDir?: string): string`: Computes absolute path to `<id>.db`.
- `resolveBrainDirPath(conversationId: string, appDataDir?: string, rootDir?: string): string`: Computes absolute path to `brain/<id>/`.
- `resolveTranscriptPath(conversationId: string, options?: { full?: boolean, appDataDir?: string, rootDir?: string }): string`: Computes path to `transcript.jsonl` or `transcript_full.jsonl`.
- `resolvePresenceLockPath(conversationId: string, rootDir?: string): string`: Computes path to `presence/<id>.lock`.
- `verifyPaths(paths?: PathsConfig): { valid: boolean, rootExists: boolean, summariesDbExists: boolean, projectsJsonExists: boolean, missing: string[] }`: Audits filesystem existence of key storage paths.

#### Step 1: Write failing test (`server/tests/paths.test.js`)

```javascript
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import {
  PATHS,
  getAntigravityPaths,
  resolveConversationDbPath,
  resolveBrainDirPath,
  resolveTranscriptPath,
  resolvePresenceLockPath,
  verifyPaths,
} from "../src/config/paths.js";

describe("Paths Configuration (server/src/config/paths.js)", () => {
  const originalEnv = process.env.ANTIGRAVITY_DATA_DIR;
  const tempTestDir = path.join(os.tmpdir(), `agy-test-paths-${Date.now()}`);

  beforeEach(() => {
    delete process.env.ANTIGRAVITY_DATA_DIR;
  });

  afterEach(() => {
    if (originalEnv) {
      process.env.ANTIGRAVITY_DATA_DIR = originalEnv;
    } else {
      delete process.env.ANTIGRAVITY_DATA_DIR;
    }
    if (fs.existsSync(tempTestDir)) {
      fs.rmSync(tempTestDir, { recursive: true, force: true });
    }
  });

  it("should resolve default ~/.gemini paths when no override is provided", () => {
    const defaultPaths = getAntigravityPaths();
    const expectedRoot = path.join(os.homedir(), ".gemini");

    expect(defaultPaths.geminiRoot).toBe(expectedRoot);
    expect(defaultPaths.projectsJson).toBe(
      path.join(expectedRoot, "projects.json"),
    );
    expect(defaultPaths.cli.root).toBe(
      path.join(expectedRoot, "antigravity-cli"),
    );
    expect(defaultPaths.cli.summariesDb).toBe(
      path.join(expectedRoot, "antigravity-cli", "conversation_summaries.db"),
    );
    expect(defaultPaths.cli.conversationsDir).toBe(
      path.join(expectedRoot, "antigravity-cli", "conversations"),
    );
    expect(defaultPaths.cli.brainDir).toBe(
      path.join(expectedRoot, "antigravity-cli", "brain"),
    );
    expect(defaultPaths.cli.presenceDir).toBe(
      path.join(expectedRoot, "antigravity-cli", "presence"),
    );
    expect(defaultPaths.cli.annotationsDir).toBe(
      path.join(expectedRoot, "antigravity-cli", "annotations"),
    );

    expect(defaultPaths.ide.root).toBe(path.join(expectedRoot, "antigravity"));
    expect(defaultPaths.ide.conversationsDir).toBe(
      path.join(expectedRoot, "antigravity", "conversations"),
    );
    expect(defaultPaths.ide.brainDir).toBe(
      path.join(expectedRoot, "antigravity", "brain"),
    );
  });

  it("should respect ANTIGRAVITY_DATA_DIR environment variable", () => {
    const customRoot = "/var/custom/antigravity";
    process.env.ANTIGRAVITY_DATA_DIR = customRoot;

    const paths = getAntigravityPaths();
    expect(paths.geminiRoot).toBe(customRoot);
    expect(paths.cli.summariesDb).toBe(
      path.join(customRoot, "antigravity-cli", "conversation_summaries.db"),
    );
  });

  it("should respect explicit rootDir argument over environment variable", () => {
    process.env.ANTIGRAVITY_DATA_DIR = "/var/env-override";
    const explicitRoot = "/var/explicit-override";

    const paths = getAntigravityPaths(explicitRoot);
    expect(paths.geminiRoot).toBe(explicitRoot);
  });

  it("should correctly resolve conversation file subpaths", () => {
    const id = "test-conv-1234";
    const cliDb = resolveConversationDbPath(id, "antigravity-cli");
    const ideDb = resolveConversationDbPath(id, "antigravity");

    expect(cliDb).toMatch(
      new RegExp(`antigravity-cli[\\/\\\\]conversations[\\/\\\\]${id}\\.db$`),
    );
    expect(ideDb).toMatch(
      new RegExp(`antigravity[\\/\\\\]conversations[\\/\\\\]${id}\\.db$`),
    );

    const brainDir = resolveBrainDirPath(id, "antigravity-cli");
    expect(brainDir).toMatch(
      new RegExp(`antigravity-cli[\\/\\\\]brain[\\/\\\\]${id}$`),
    );

    const transcript = resolveTranscriptPath(id, { full: false });
    expect(transcript).toMatch(new RegExp(`transcript\\.jsonl$`));

    const transcriptFull = resolveTranscriptPath(id, { full: true });
    expect(transcriptFull).toMatch(new RegExp(`transcript_full\\.jsonl$`));

    const lockPath = resolvePresenceLockPath(id);
    expect(lockPath).toMatch(new RegExp(`presence[\\/\\\\]${id}\\.lock$`));
  });

  it("should audit path verification accurately", () => {
    fs.mkdirSync(path.join(tempTestDir, "antigravity-cli"), {
      recursive: true,
    });
    fs.writeFileSync(path.join(tempTestDir, "projects.json"), "{}");

    const testPaths = getAntigravityPaths(tempTestDir);
    const audit = verifyPaths(testPaths);

    expect(audit.rootExists).toBe(true);
    expect(audit.projectsJsonExists).toBe(true);
    expect(audit.summariesDbExists).toBe(false);
    expect(audit.valid).toBe(false);
    expect(audit.missing).toContain(testPaths.cli.summariesDb);
  });
});
```

#### Step 2: Run test to verify it fails

Run: `npm --prefix server test -- tests/paths.test.js`
Expected: FAIL (`resolveConversationDbPath is not a function` or `getAntigravityPaths is not a function`).

#### Step 3: Minimal implementation (`server/src/config/paths.js`)

```javascript
import path from "node:path";
import os from "node:os";
import fs from "node:fs";

/**
 * Returns complete path hierarchy for Antigravity storage.
 * @param {string} [customRootDir]
 * @returns {object}
 */
export function getAntigravityPaths(customRootDir) {
  const root =
    customRootDir ||
    process.env.ANTIGRAVITY_DATA_DIR ||
    path.join(os.homedir(), ".gemini");
  const normalizedRoot = path.resolve(root);

  return {
    geminiRoot: normalizedRoot,
    projectsJson: path.join(normalizedRoot, "projects.json"),
    cli: {
      root: path.join(normalizedRoot, "antigravity-cli"),
      summariesDb: path.join(
        normalizedRoot,
        "antigravity-cli",
        "conversation_summaries.db",
      ),
      conversationsDir: path.join(
        normalizedRoot,
        "antigravity-cli",
        "conversations",
      ),
      brainDir: path.join(normalizedRoot, "antigravity-cli", "brain"),
      annotationsDir: path.join(
        normalizedRoot,
        "antigravity-cli",
        "annotations",
      ),
      presenceDir: path.join(normalizedRoot, "antigravity-cli", "presence"),
    },
    ide: {
      root: path.join(normalizedRoot, "antigravity"),
      conversationsDir: path.join(
        normalizedRoot,
        "antigravity",
        "conversations",
      ),
      brainDir: path.join(normalizedRoot, "antigravity", "brain"),
      annotationsDir: path.join(normalizedRoot, "antigravity", "annotations"),
    },
  };
}

export const PATHS = getAntigravityPaths();

export function resolveConversationDbPath(
  conversationId,
  appDataDir = "antigravity-cli",
  rootDir,
) {
  const paths = getAntigravityPaths(rootDir);
  const targetDir =
    appDataDir === "antigravity"
      ? paths.ide.conversationsDir
      : paths.cli.conversationsDir;
  return path.join(targetDir, `${conversationId}.db`);
}

export function resolveBrainDirPath(
  conversationId,
  appDataDir = "antigravity-cli",
  rootDir,
) {
  const paths = getAntigravityPaths(rootDir);
  const targetDir =
    appDataDir === "antigravity" ? paths.ide.brainDir : paths.cli.brainDir;
  return path.join(targetDir, conversationId);
}

export function resolveTranscriptPath(conversationId, options = {}) {
  const { full = false, appDataDir = "antigravity-cli", rootDir } = options;
  const brainDir = resolveBrainDirPath(conversationId, appDataDir, rootDir);
  const fileName = full ? "transcript_full.jsonl" : "transcript.jsonl";
  return path.join(brainDir, ".system_generated", "logs", fileName);
}

export function resolvePresenceLockPath(conversationId, rootDir) {
  const paths = getAntigravityPaths(rootDir);
  return path.join(paths.cli.presenceDir, `${conversationId}.lock`);
}

export function verifyPaths(paths = PATHS) {
  const rootExists = fs.existsSync(paths.geminiRoot);
  const summariesDbExists = fs.existsSync(paths.cli.summariesDb);
  const projectsJsonExists = fs.existsSync(paths.projectsJson);
  const cliConvsExists = fs.existsSync(paths.cli.conversationsDir);
  const cliBrainExists = fs.existsSync(paths.cli.brainDir);

  const missing = [];
  if (!rootExists) missing.push(paths.geminiRoot);
  if (!summariesDbExists) missing.push(paths.cli.summariesDb);
  if (!projectsJsonExists) missing.push(paths.projectsJson);
  if (!cliConvsExists) missing.push(paths.cli.conversationsDir);
  if (!cliBrainExists) missing.push(paths.cli.brainDir);

  return {
    valid: missing.length === 0,
    rootExists,
    summariesDbExists,
    projectsJsonExists,
    missing,
  };
}
```

#### Step 4: Run test to verify it passes

Run: `npm --prefix server test -- tests/paths.test.js`
Expected: PASS (5/5 tests passing).

#### Step 5: Suggested Commit

`feat(config): implement cross-platform antigravity path resolver with environment override`

---

### Task 2: Safe SQLite Connection Manager with Dual-Driver Adapter

**Files:**

- Create: `server/src/db/connection.js`
- Test: `server/tests/db.test.js`

#### Seam Specification

`server/src/db/connection.js` exports:

- `SqliteDatabaseWrapper`: Unified class wrapping native `better-sqlite3` and `node:sqlite.DatabaseSync` with identical methods:
  - `all(sql: string, ...params: any[]): any[]`: Executes query and returns array of row objects.
  - `get(sql: string, ...params: any[]): any`: Executes query and returns first row or undefined.
  - `run(sql: string, ...params: any[]): { changes: number, lastInsertRowid: number|bigint }`: Executes command.
  - `exec(sql: string): void`: Executes raw multi-statement SQL.
  - `pragma(pragmaStr: string): any`: Runs PRAGMA statement.
  - `transaction<T>(fn: () => T): T`: Executes closure in atomic transaction.
  - `close(): void`: Safely closes connection.
  - `readonly: boolean`: Read-only property.
  - `driver: 'better-sqlite3' | 'node:sqlite'`: Driver in use.
- `createConnection(options?: { path?: string, readonly?: boolean, driver?: 'auto'|'better-sqlite3'|'node:sqlite', busyTimeout?: number }): SqliteDatabaseWrapper`
- `getSummariesDb(options?: { refresh?: boolean, readonly?: boolean, driver?: string }): SqliteDatabaseWrapper`: Singleton provider for `conversation_summaries.db`.
- `closeAllConnections(): void`: Teardown helper for cleanup in tests and application exit.

#### Step 1: Write failing test (`server/tests/db.test.js`)

```javascript
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import {
  createConnection,
  getSummariesDb,
  closeAllConnections,
  SqliteDatabaseWrapper,
} from "../src/db/connection.js";
import { PATHS } from "../src/config/paths.js";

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

  it("should support singleton getSummariesDb() connection to real local database", () => {
    if (fs.existsSync(PATHS.cli.summariesDb)) {
      const db = getSummariesDb();
      expect(db).toBeInstanceOf(SqliteDatabaseWrapper);
      const row = db.get(
        "SELECT count(*) as count FROM conversation_summaries",
      );
      expect(row.count).toBeGreaterThan(0);
    }
  });
});
```

#### Step 2: Run test to verify it fails

Run: `npm --prefix server test -- tests/db.test.js`
Expected: FAIL (`Cannot find module '../src/db/connection.js'`).

#### Step 3: Minimal implementation (`server/src/db/connection.js`)

```javascript
import fs from "node:fs";
import path from "node:path";
import { PATHS } from "../config/paths.js";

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

  all(sql, ...params) {
    const norm = normalizeParams(params);
    if (this._driver === "better-sqlite3") {
      const stmt = this._db.prepare(sql);
      return Array.isArray(norm) ? stmt.all(...norm) : stmt.all(norm);
    } else {
      const stmt = this._db.prepare(sql);
      return Array.isArray(norm) ? stmt.all(...norm) : stmt.all(norm);
    }
  }

  get(sql, ...params) {
    const norm = normalizeParams(params);
    if (this._driver === "better-sqlite3") {
      const stmt = this._db.prepare(sql);
      return Array.isArray(norm) ? stmt.get(...norm) : stmt.get(norm);
    } else {
      const stmt = this._db.prepare(sql);
      return Array.isArray(norm) ? stmt.get(...norm) : stmt.get(norm);
    }
  }

  run(sql, ...params) {
    const norm = normalizeParams(params);
    if (this._driver === "better-sqlite3") {
      const stmt = this._db.prepare(sql);
      return Array.isArray(norm) ? stmt.run(...norm) : stmt.run(norm);
    } else {
      const stmt = this._db.prepare(sql);
      return Array.isArray(norm) ? stmt.run(...norm) : stmt.run(norm);
    }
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
    if (this._driver === "better-sqlite3") {
      return this._db.transaction(fn)();
    } else {
      this._db.exec("BEGIN IMMEDIATE TRANSACTION;");
      try {
        const result = fn();
        this._db.exec("COMMIT;");
        return result;
      } catch (err) {
        this._db.exec("ROLLBACK;");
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
  if (selectedDriver === "better-sqlite3") {
    if (!BetterSqlite3) {
      throw new Error("better-sqlite3 driver requested but not available");
    }
    rawDb = new BetterSqlite3(dbPath, {
      readonly,
      fileMustExist: readonly,
    });
    rawDb.pragma(`busy_timeout = ${busyTimeout}`);
    if (!readonly && walMode) {
      rawDb.pragma("journal_mode = WAL");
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

  const wrapper = new SqliteDatabaseWrapper(rawDb, selectedDriver, readonly);
  activeConnections.add(wrapper);
  return wrapper;
}

export function getSummariesDb(options = {}) {
  const { refresh = false, ...connOptions } = options;
  if (refresh && cachedSummariesDb) {
    cachedSummariesDb.close();
    activeConnections.delete(cachedSummariesDb);
    cachedSummariesDb = null;
  }

  if (!cachedSummariesDb || !cachedSummariesDb.isOpen) {
    cachedSummariesDb = createConnection({
      path: PATHS.cli.summariesDb,
      readonly: true,
      ...connOptions,
    });
  }

  return cachedSummariesDb;
}

export function closeAllConnections() {
  for (const conn of activeConnections) {
    try {
      conn.close();
    } catch {
      // ignore
    }
  }
  activeConnections.clear();
  cachedSummariesDb = null;
}
```

#### Step 4: Run test to verify it passes

Run: `npm --prefix server test -- tests/db.test.js`
Expected: PASS (6/6 tests passing).

#### Step 5: Suggested Commit

`feat(db): safe sqlite connection manager with dual-driver support and WAL mode`

---

### Task 3: Project & Workspace Normalization Service

**Files:**

- Create: `server/src/services/projectService.js`
- Test: `server/tests/projectService.test.js`

#### Seam Specification

`server/src/services/projectService.js` exports:

- `loadProjectsMap(filePath?: string): Record<string, string>`: Reads `projects.json`, returns `{ [workspacePath]: projectSlug }`. Never throws on missing or malformed file.
- `normalizeWorkspaceUri(uri: string): string`: Converts `file:///path/to/repo` to normalized filesystem path `/path/to/repo`, handles Windows file URIs (`file:///C:/path`), URL decoding, and trailing slash removal.
- `parseWorkspaceUris(workspaceUrisInput: any): string[]`: Parses JSON string array or raw array of URIs into array of normalized paths.
- `resolveProject(workspaceUrisInput: any, options?: { projectIdFallback?: string, customProjectsMap?: Record<string, string> }): ProjectResolution`:
  Resolves workspace URIs to project information with deterministic hierarchy:
  1. Exact match in `projects.json`.
  2. Parent project match if workspace is a subdirectory of a configured project.
  3. Clean folder basename fallback (sanitized slug).
  4. Explicit `projectIdFallback` (or `'unknown-project'`).
     Returns:
  ```typescript
  {
    slug: string,
    name: string,
    primaryPath: string | null,
    allPaths: string[],
    isConfigured: boolean
  }
  ```
- `listConfiguredProjects(filePath?: string): Array<{ path: string, slug: string, name: string }>`: Returns array of configured projects.

#### Step 1: Write failing test (`server/tests/projectService.test.js`)

```javascript
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import {
  loadProjectsMap,
  normalizeWorkspaceUri,
  parseWorkspaceUris,
  resolveProject,
  listConfiguredProjects,
} from "../src/services/projectService.js";

describe("Project & Workspace Service (server/src/services/projectService.js)", () => {
  const tempDir = path.join(os.tmpdir(), `agy-proj-test-${Date.now()}`);
  const sampleProjectsFile = path.join(tempDir, "projects.json");

  const sampleProjects = {
    projects: {
      "/home/user/Projects/data-structures": "data-structures",
      "/home/user/Projects/metaskills": "metaskills",
      "/mnt/storage/repos/corp-app": "corp-app",
    },
  };

  beforeEach(() => {
    fs.mkdirSync(tempDir, { recursive: true });
    fs.writeFileSync(
      sampleProjectsFile,
      JSON.stringify(sampleProjects, null, 2),
    );
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("should load projects map correctly from projects.json", () => {
    const map = loadProjectsMap(sampleProjectsFile);
    expect(map["/home/user/Projects/metaskills"]).toBe("metaskills");
    expect(Object.keys(map)).toHaveLength(3);
  });

  it("should handle missing projects.json gracefully without throwing", () => {
    const map = loadProjectsMap(path.join(tempDir, "non-existent.json"));
    expect(map).toEqual({});
  });

  it("should handle malformed projects.json gracefully without throwing", () => {
    const brokenFile = path.join(tempDir, "broken.json");
    fs.writeFileSync(brokenFile, "{ not valid json");
    const map = loadProjectsMap(brokenFile);
    expect(map).toEqual({});
  });

  it("should normalize file:/// URIs into clean absolute paths", () => {
    expect(normalizeWorkspaceUri("file:///home/user/my-project")).toBe(
      "/home/user/my-project",
    );
    expect(normalizeWorkspaceUri("file:///home/user/my-project/")).toBe(
      "/home/user/my-project",
    );
    expect(normalizeWorkspaceUri("file:///home/user/my%20cool%20project")).toBe(
      "/home/user/my cool project",
    );
  });

  it("should parse JSON array strings and raw arrays of workspace URIs", () => {
    const jsonStr = '["file:///home/user/projA", "file:///home/user/projB/"]';
    const parsed = parseWorkspaceUris(jsonStr);
    expect(parsed).toEqual(["/home/user/projA", "/home/user/projB"]);

    const rawArray = ["file:///home/user/projA"];
    expect(parseWorkspaceUris(rawArray)).toEqual(["/home/user/projA"]);

    expect(parseWorkspaceUris(null)).toEqual([]);
    expect(parseWorkspaceUris("")).toEqual([]);
  });

  it("should resolve configured project with exact match", () => {
    const res = resolveProject('["file:///home/user/Projects/metaskills"]', {
      customProjectsMap: sampleProjects.projects,
    });

    expect(res.slug).toBe("metaskills");
    expect(res.name).toBe("metaskills");
    expect(res.primaryPath).toBe("/home/user/Projects/metaskills");
    expect(res.isConfigured).toBe(true);
  });

  it("should resolve parent configured project when workspace is a subfolder", () => {
    const res = resolveProject(
      '["file:///home/user/Projects/metaskills/backend/src"]',
      {
        customProjectsMap: sampleProjects.projects,
      },
    );

    expect(res.slug).toBe("metaskills");
    expect(res.isConfigured).toBe(true);
    expect(res.primaryPath).toBe("/home/user/Projects/metaskills/backend/src");
  });

  it("should fallback to directory basename when not in projects.json", () => {
    const res = resolveProject(
      '["file:///run/media/user/Drive/AntigravityConversations"]',
      {
        customProjectsMap: sampleProjects.projects,
      },
    );

    expect(res.slug).toBe("antigravityconversations");
    expect(res.name).toBe("AntigravityConversations");
    expect(res.isConfigured).toBe(false);
  });

  it("should fallback to projectIdFallback when workspace is empty or root", () => {
    const res = resolveProject("", {
      projectIdFallback: "my-custom-slug",
      customProjectsMap: sampleProjects.projects,
    });

    expect(res.slug).toBe("my-custom-slug");
    expect(res.isConfigured).toBe(false);
  });

  it("should list all configured projects with slug and display name", () => {
    const list = listConfiguredProjects(sampleProjectsFile);
    expect(list).toHaveLength(3);
    expect(list[0]).toHaveProperty("slug");
    expect(list[0]).toHaveProperty("path");
    expect(list[0]).toHaveProperty("name");
  });
});
```

#### Step 2: Run test to verify it fails

Run: `npm --prefix server test -- tests/projectService.test.js`
Expected: FAIL (`Cannot find module '../src/services/projectService.js'`).

#### Step 3: Minimal implementation (`server/src/services/projectService.js`)

```javascript
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PATHS } from "../config/paths.js";

/**
 * Loads projects.json mapping from disk.
 * @param {string} [filePath]
 * @returns {Record<string, string>}
 */
export function loadProjectsMap(filePath = PATHS.projectsJson) {
  try {
    if (!fs.existsSync(filePath)) {
      return {};
    }
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    return parsed.projects || {};
  } catch (err) {
    console.warn(
      `[projectService] Failed to read projects.json at "${filePath}":`,
      err.message,
    );
    return {};
  }
}

/**
 * Normalizes a file:/// URI or directory string into a clean absolute path.
 * @param {string} uri
 * @returns {string}
 */
export function normalizeWorkspaceUri(uri) {
  if (!uri || typeof uri !== "string") return "";
  const trimmed = uri.trim();
  let diskPath = "";

  if (trimmed.startsWith("file://")) {
    try {
      diskPath = fileURLToPath(trimmed);
    } catch {
      // Fallback manual strip and decode
      diskPath = decodeURIComponent(trimmed.replace(/^file:\/\//, ""));
    }
  } else {
    diskPath = trimmed;
  }

  // Normalize path separators and remove trailing slash (except root)
  const normalized = path.normalize(diskPath);
  if (
    normalized.length > 1 &&
    (normalized.endsWith("/") || normalized.endsWith("\\"))
  ) {
    return normalized.slice(0, -1);
  }
  return normalized;
}

/**
 * Parses raw workspace_uris into array of normalized paths.
 * @param {any} input
 * @returns {string[]}
 */
export function parseWorkspaceUris(input) {
  if (!input) return [];

  let rawList = [];
  if (Array.isArray(input)) {
    rawList = input;
  } else if (typeof input === "string") {
    const trimmed = input.trim();
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      try {
        rawList = JSON.parse(trimmed);
      } catch {
        rawList = [trimmed];
      }
    } else if (trimmed.length > 0) {
      rawList = [trimmed];
    }
  }

  return rawList.map(normalizeWorkspaceUri).filter(Boolean);
}

/**
 * Derives a clean URL-friendly slug from a name or folder.
 * @param {string} name
 * @returns {string}
 */
function slugify(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Resolves workspace URIs to project slug and metadata.
 * @param {any} workspaceUrisInput
 * @param {object} [options]
 * @returns {object}
 */
export function resolveProject(workspaceUrisInput, options = {}) {
  const { projectIdFallback = "unknown-project", customProjectsMap } = options;
  const projectsMap = customProjectsMap || loadProjectsMap();
  const allPaths = parseWorkspaceUris(workspaceUrisInput);

  if (allPaths.length === 0) {
    return {
      slug: slugify(projectIdFallback) || "unknown-project",
      name: projectIdFallback,
      primaryPath: null,
      allPaths: [],
      isConfigured: false,
    };
  }

  const primaryPath = allPaths[0];

  // 1. Direct match in projects.json
  if (projectsMap[primaryPath]) {
    const slug = projectsMap[primaryPath];
    return {
      slug,
      name: slug,
      primaryPath,
      allPaths,
      isConfigured: true,
    };
  }

  // 2. Parent directory match in projects.json
  for (const [configuredPath, slug] of Object.entries(projectsMap)) {
    const relative = path.relative(configuredPath, primaryPath);
    if (!relative.startsWith("..") && !path.isAbsolute(relative)) {
      return {
        slug,
        name: slug,
        primaryPath,
        allPaths,
        isConfigured: true,
      };
    }
  }

  // 3. Fallback to folder name
  const folderName =
    path.basename(primaryPath) || projectIdFallback || "unknown-project";
  const cleanSlug = slugify(folderName) || "unknown-project";

  return {
    slug: cleanSlug,
    name: folderName,
    primaryPath,
    allPaths,
    isConfigured: false,
  };
}

/**
 * Lists all configured projects from projects.json.
 * @param {string} [filePath]
 * @returns {Array<{ path: string, slug: string, name: string }>}
 */
export function listConfiguredProjects(filePath = PATHS.projectsJson) {
  const map = loadProjectsMap(filePath);
  return Object.entries(map).map(([projPath, slug]) => ({
    path: projPath,
    slug,
    name: slug,
  }));
}
```

#### Step 4: Run test to verify it passes

Run: `npm --prefix server test -- tests/projectService.test.js`
Expected: PASS (10/10 tests passing).

#### Step 5: Suggested Commit

`feat(services): implement project and workspace URI resolver`

---

### Task 4: Storage Reconciliation & Discovery Audit Service

**Files:**

- Create: `server/src/services/discoveryService.js`
- Test: `server/tests/discoveryService.test.js`

#### Seam Specification

`server/src/services/discoveryService.js` exports:

- `scanDiskConversations(options?: { rootDir?: string }): Promise<Map<string, DiskSessionInfo>>`:
  Scans CLI and IDE `conversations/`, `brain/`, and `presence/` directories on disk, aggregating by `conversation_id`.
  Returns map of:
  ```typescript
  interface DiskSessionInfo {
    conversationId: string;
    source: "antigravity-cli" | "antigravity" | "both";
    hasDbFile: boolean;
    dbPath?: string;
    hasBrainDir: boolean;
    brainPath?: string;
    hasPresenceLock: boolean;
    lockPath?: string;
  }
  ```
- `auditConversations(options?: { rootDir?: string, dbInstance?: SqliteDatabaseWrapper }): Promise<AuditReport>`:
  Cross-references indexed entries from `conversation_summaries.db` against `scanDiskConversations`.
  Returns:
  ```typescript
  interface AuditReport {
    timestamp: string;
    summary: {
      totalIndexedInDb: number;
      totalUniqueOnDisk: number;
      syncedCount: number;
      orphanedCount: number; // On disk but NOT in SQLite
      missingCount: number; // In SQLite but missing from disk
      activeLocksCount: number;
    };
    orphanedOnDisk: DiskSessionInfo[];
    missingOnDisk: Array<{
      conversationId: string;
      appDataDir: string;
      title: string;
      stepCount: number;
    }>;
    activeLocks: string[];
  }
  ```
- `getOrphanedConversations(options?: object): Promise<DiskSessionInfo[]>`: Quick accessor for uncataloged sessions.
- `getActiveLocks(options?: { rootDir?: string }): Promise<string[]>`: Lists active locked session IDs.

#### Step 1: Write failing test (`server/tests/discoveryService.test.js`)

```javascript
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import {
  scanDiskConversations,
  auditConversations,
  getActiveLocks,
  getOrphanedConversations,
} from "../src/services/discoveryService.js";
import { createConnection } from "../src/db/connection.js";
import { getAntigravityPaths } from "../src/config/paths.js";

describe("Discovery & Storage Reconciliation Service (server/src/services/discoveryService.js)", () => {
  const tempRoot = path.join(os.tmpdir(), `agy-discovery-test-${Date.now()}`);
  const paths = getAntigravityPaths(tempRoot);
  let testDb;

  beforeEach(() => {
    // Scaffold test mock directories
    fs.mkdirSync(paths.cli.conversationsDir, { recursive: true });
    fs.mkdirSync(paths.cli.brainDir, { recursive: true });
    fs.mkdirSync(paths.cli.presenceDir, { recursive: true });
    fs.mkdirSync(paths.ide.conversationsDir, { recursive: true });
    fs.mkdirSync(paths.ide.brainDir, { recursive: true });

    // Seed test SQLite database
    testDb = createConnection({
      path: paths.cli.summariesDb,
      readonly: false,
      driver: "node:sqlite",
    });
    testDb.exec(`
      CREATE TABLE conversation_summaries (
        conversation_id TEXT PRIMARY KEY,
        title TEXT,
        step_count INTEGER,
        last_modified_time TEXT,
        workspace_uris TEXT,
        app_data_dir TEXT
      );
      INSERT INTO conversation_summaries VALUES 
        ('conv-synced-1', 'Synced Conversation', 10, '2026-11-13T00:00:00Z', '[]', 'antigravity-cli'),
        ('conv-missing-disk', 'Missing on Disk', 5, '2026-11-13T00:00:00Z', '[]', 'antigravity-cli');
    `);

    // Scaffold physical files on disk
    // 1. Synced session
    fs.writeFileSync(
      path.join(paths.cli.conversationsDir, "conv-synced-1.db"),
      "",
    );
    fs.mkdirSync(path.join(paths.cli.brainDir, "conv-synced-1"), {
      recursive: true,
    });

    // 2. Orphaned session on disk (NOT in SQLite)
    fs.writeFileSync(
      path.join(paths.cli.conversationsDir, "conv-orphan-cli.db"),
      "",
    );
    fs.mkdirSync(path.join(paths.ide.brainDir, "conv-orphan-ide"), {
      recursive: true,
    });

    // 3. Active presence lock
    fs.writeFileSync(
      path.join(paths.cli.presenceDir, "conv-synced-1.lock"),
      "",
    );
  });

  afterEach(() => {
    if (testDb) testDb.close();
    if (fs.existsSync(tempRoot)) {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it("should scan physical disk directories and catalog all sessions", async () => {
    const diskMap = await scanDiskConversations({ rootDir: tempRoot });

    expect(diskMap.has("conv-synced-1")).toBe(true);
    expect(diskMap.get("conv-synced-1").hasDbFile).toBe(true);
    expect(diskMap.get("conv-synced-1").hasBrainDir).toBe(true);
    expect(diskMap.get("conv-synced-1").hasPresenceLock).toBe(true);

    expect(diskMap.has("conv-orphan-cli")).toBe(true);
    expect(diskMap.has("conv-orphan-ide")).toBe(true);
    expect(diskMap.get("conv-orphan-ide").source).toBe("antigravity");
  });

  it("should list active presence locks correctly", async () => {
    const locks = await getActiveLocks({ rootDir: tempRoot });
    expect(locks).toEqual(["conv-synced-1"]);
  });

  it("should perform complete audit reconciling SQLite against disk", async () => {
    const audit = await auditConversations({
      rootDir: tempRoot,
      dbInstance: testDb,
    });

    expect(audit.summary.totalIndexedInDb).toBe(2);
    expect(audit.summary.totalUniqueOnDisk).toBe(3);
    expect(audit.summary.syncedCount).toBe(1);
    expect(audit.summary.orphanedCount).toBe(2);
    expect(audit.summary.missingCount).toBe(1);
    expect(audit.summary.activeLocksCount).toBe(1);

    // Verify orphaned detection
    const orphanIds = audit.orphanedOnDisk.map((o) => o.conversationId);
    expect(orphanIds).toContain("conv-orphan-cli");
    expect(orphanIds).toContain("conv-orphan-ide");

    // Verify missing on disk detection
    expect(audit.missingOnDisk[0].conversationId).toBe("conv-missing-disk");
  });

  it("should return orphaned conversations via helper", async () => {
    const orphans = await getOrphanedConversations({
      rootDir: tempRoot,
      dbInstance: testDb,
    });
    expect(orphans).toHaveLength(2);
  });
});
```

#### Step 2: Run test to verify it fails

Run: `npm --prefix server test -- tests/discoveryService.test.js`
Expected: FAIL (`Cannot find module '../src/services/discoveryService.js'`).

#### Step 3: Minimal implementation (`server/src/services/discoveryService.js`)

```javascript
import fs from "node:fs/promises";
import path from "node:path";
import { getAntigravityPaths } from "../config/paths.js";
import { getSummariesDb } from "../db/connection.js";

/**
 * Scans physical directories across CLI and IDE storage roots.
 * @param {object} [options]
 * @returns {Promise<Map<string, object>>}
 */
export async function scanDiskConversations(options = {}) {
  const { rootDir } = options;
  const paths = getAntigravityPaths(rootDir);
  const diskMap = new Map();

  function getOrCreateEntry(id, source) {
    if (!diskMap.has(id)) {
      diskMap.set(id, {
        conversationId: id,
        source,
        hasDbFile: false,
        dbPath: null,
        hasBrainDir: false,
        brainPath: null,
        hasPresenceLock: false,
        lockPath: null,
      });
    }
    const entry = diskMap.get(id);
    if (entry.source !== source && entry.source !== "both") {
      entry.source = "both";
    }
    return entry;
  }

  // 1. Scan CLI conversation dbs
  try {
    const cliDbFiles = await fs.readdir(paths.cli.conversationsDir);
    for (const file of cliDbFiles) {
      if (file.endsWith(".db")) {
        const id = file.slice(0, -3);
        const entry = getOrCreateEntry(id, "antigravity-cli");
        entry.hasDbFile = true;
        entry.dbPath = path.join(paths.cli.conversationsDir, file);
      }
    }
  } catch {}

  // 2. Scan CLI brain directories
  try {
    const cliBrainDirs = await fs.readdir(paths.cli.brainDir);
    for (const dir of cliBrainDirs) {
      const entry = getOrCreateEntry(dir, "antigravity-cli");
      entry.hasBrainDir = true;
      entry.brainPath = path.join(paths.cli.brainDir, dir);
    }
  } catch {}

  // 3. Scan IDE conversation dbs
  try {
    const ideDbFiles = await fs.readdir(paths.ide.conversationsDir);
    for (const file of ideDbFiles) {
      if (file.endsWith(".db")) {
        const id = file.slice(0, -3);
        const entry = getOrCreateEntry(id, "antigravity");
        entry.hasDbFile = true;
        entry.dbPath = path.join(paths.ide.conversationsDir, file);
      }
    }
  } catch {}

  // 4. Scan IDE brain directories
  try {
    const ideBrainDirs = await fs.readdir(paths.ide.brainDir);
    for (const dir of ideBrainDirs) {
      const entry = getOrCreateEntry(dir, "antigravity");
      entry.hasBrainDir = true;
      entry.brainPath = path.join(paths.ide.brainDir, dir);
    }
  } catch {}

  // 5. Scan CLI presence locks
  try {
    const locks = await fs.readdir(paths.cli.presenceDir);
    for (const file of locks) {
      if (file.endsWith(".lock")) {
        const id = file.slice(0, -5);
        const entry = getOrCreateEntry(id, "antigravity-cli");
        entry.hasPresenceLock = true;
        entry.lockPath = path.join(paths.cli.presenceDir, file);
      }
    }
  } catch {}

  return diskMap;
}

/**
 * Returns list of conversation IDs that currently have presence lock files.
 * @param {object} [options]
 * @returns {Promise<string[]>}
 */
export async function getActiveLocks(options = {}) {
  const { rootDir } = options;
  const paths = getAntigravityPaths(rootDir);
  try {
    const files = await fs.readdir(paths.cli.presenceDir);
    return files.filter((f) => f.endsWith(".lock")).map((f) => f.slice(0, -5));
  } catch {
    return [];
  }
}

/**
 * Performs full audit reconciling SQLite conversation_summaries against disk files.
 * @param {object} [options]
 * @returns {Promise<object>}
 */
export async function auditConversations(options = {}) {
  const { rootDir, dbInstance } = options;
  const db = dbInstance || getSummariesDb();

  const diskMap = await scanDiskConversations({ rootDir });
  const dbRows = db.all(`
    SELECT conversation_id, title, step_count, last_modified_time, app_data_dir 
    FROM conversation_summaries
  `);

  const dbIds = new Set();
  const missingOnDisk = [];
  let syncedCount = 0;

  for (const row of dbRows) {
    dbIds.add(row.conversation_id);
    const diskInfo = diskMap.get(row.conversation_id);

    if (diskInfo && (diskInfo.hasDbFile || diskInfo.hasBrainDir)) {
      syncedCount++;
    } else {
      missingOnDisk.push({
        conversationId: row.conversation_id,
        appDataDir: row.app_data_dir || "antigravity-cli",
        title: row.title || "",
        stepCount: row.step_count || 0,
      });
    }
  }

  const orphanedOnDisk = [];
  const activeLocks = [];

  for (const [id, info] of diskMap.entries()) {
    if (info.hasPresenceLock) {
      activeLocks.push(id);
    }
    if (!dbIds.has(id)) {
      orphanedOnDisk.push(info);
    }
  }

  return {
    timestamp: new Date().toISOString(),
    summary: {
      totalIndexedInDb: dbRows.length,
      totalUniqueOnDisk: diskMap.size,
      syncedCount,
      orphanedCount: orphanedOnDisk.length,
      missingCount: missingOnDisk.length,
      activeLocksCount: activeLocks.length,
    },
    orphanedOnDisk,
    missingOnDisk,
    activeLocks,
  };
}

/**
 * Returns orphaned sessions existing on disk but absent in SQLite.
 * @param {object} [options]
 * @returns {Promise<Array>}
 */
export async function getOrphanedConversations(options = {}) {
  const audit = await auditConversations(options);
  return audit.orphanedOnDisk;
}
```

#### Step 4: Run test to verify it passes

Run: `npm --prefix server test -- tests/discoveryService.test.js`
Expected: PASS (4/4 tests passing).

#### Step 5: Suggested Commit

`feat(services): implement storage reconciliation and discovery audit service`

---

### Task 5: Integration & Verification Suite across Local Environment

**Files:**

- Create: `server/tests/phase1.integration.test.js`

#### Seam Specification

End-to-end integration test verifying:

1. Native integration with actual `~/.gemini/antigravity-cli/conversation_summaries.db` (1462+ rows).
2. Live project mapping against `~/.gemini/projects.json`.
3. Safe execution without modifying any user files or locking databases.
4. Total test suite passes cleanly with 0 regressions.

#### Step 1: Write integration test (`server/tests/phase1.integration.test.js`)

```javascript
import { describe, it, expect, afterAll } from "vitest";
import fs from "node:fs";
import { PATHS, verifyPaths } from "../src/config/paths.js";
import { getSummariesDb, closeAllConnections } from "../src/db/connection.js";
import {
  resolveProject,
  loadProjectsMap,
} from "../src/services/projectService.js";
import {
  auditConversations,
  getActiveLocks,
} from "../src/services/discoveryService.js";

describe("Phase 1 Live Environment Integration Test", () => {
  afterAll(() => {
    closeAllConnections();
  });

  it("should verify live ~/.gemini storage root health", () => {
    const audit = verifyPaths(PATHS);
    expect(audit.rootExists).toBe(true);
    expect(audit.summariesDbExists).toBe(true);
  });

  it("should read real conversations from conversation_summaries.db in read-only mode", () => {
    if (fs.existsSync(PATHS.cli.summariesDb)) {
      const db = getSummariesDb();
      const countRow = db.get(
        "SELECT count(*) as total FROM conversation_summaries",
      );
      expect(countRow.total).toBeGreaterThanOrEqual(1400);

      const sample = db.get(
        "SELECT conversation_id, workspace_uris, project_id FROM conversation_summaries WHERE workspace_uris IS NOT NULL LIMIT 1",
      );
      expect(sample.conversation_id).toBeDefined();

      const resolved = resolveProject(sample.workspace_uris, {
        projectIdFallback: sample.project_id,
      });
      expect(resolved.slug).toBeDefined();
      expect(typeof resolved.slug).toBe("string");
    }
  });

  it("should successfully run audit on actual Antigravity data without errors", async () => {
    if (fs.existsSync(PATHS.cli.summariesDb)) {
      const audit = await auditConversations();
      expect(audit.summary.totalIndexedInDb).toBeGreaterThan(0);
      expect(audit.summary.totalUniqueOnDisk).toBeGreaterThan(0);
      expect(Array.isArray(audit.orphanedOnDisk)).toBe(true);
      expect(Array.isArray(audit.missingOnDisk)).toBe(true);

      const locks = await getActiveLocks();
      expect(Array.isArray(locks)).toBe(true);
    }
  });
});
```

#### Step 2: Run all tests together

Run: `npm test`
Expected: All test suites PASS (5 test files, 100% pass rate).

#### Step 3: Suggested Commit

`test(integration): add phase 1 end-to-end integration test suite`

---

## Verification Criteria & Sign-Off Checklist

- [ ] `npm test` passes all tests cleanly with zero regressions.
- [ ] `PATHS` correctly prioritizes `ANTIGRAVITY_DATA_DIR` over default `~/.gemini`.
- [ ] Read-only SQLite manager executes queries under WAL without locking Antigravity agent sessions.
- [ ] `SqliteDatabaseWrapper` functions identically on both `better-sqlite3` and `node:sqlite`.
- [ ] `projectService` correctly parses `file:///` URIs, parent directory nesting, and fallback slugs.
- [ ] `discoveryService` reliably detects orphaned files on disk (127+ IDE orphans documented) and missing disk records.
- [ ] All code strictly follows ESM modules and zero memory/file-descriptor leaks via `closeAllConnections()`.
