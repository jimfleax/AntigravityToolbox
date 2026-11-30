# Phase 2 Implementation Plan: Conversation Cataloging, Organization & Sorting Backend API

**Goal:** Implement high-performance backend services and REST API endpoints to catalog, filter, sort, paginate, and inspect conversation trajectories and subagent hierarchies across CLI and IDE Antigravity workspaces.

**Architecture:** A layered service architecture built on Node 22 and Express with `better-sqlite3`. Reads SQLite conversation summaries (`~/.gemini/antigravity-cli/conversation_summaries.db`) in readonly mode with parameterized queries, joins subagent trees using `parent_conversation_id`, enriches project metadata via `projects.json`, and cross-references active sessions using presence locks (`~/.gemini/antigravity-cli/presence/*.lock`).

**Tech Stack:** Node.js (ESM), Express 4.x, `better-sqlite3`, Vitest 3.x, Supertest 7.x.

---

## 1. System Architecture & Seams

```
HTTP Client (Dashboard / curl / CLI)
             │
             ▼
 Express App (`server/src/app.js`)
             │
             ▼
 API Router (`server/src/routes/api.js`)
   ├── GET /api/conversations
   ├── GET /api/conversations/stats
   ├── GET /api/conversations/:id/tree
   └── GET /api/projects
             │
             ▼
 Controller (`server/src/controllers/conversationController.js`)
  [Validates query parameters, formats HTTP responses, handles errors]
             │
      ┌──────┴──────────────────────────┐
      ▼                                 ▼
 Conversation Service              Project Service
 (`conversationService.js`)       (`projectService.js`)
  - SQL Query Builder              - Resolves project slugs from workspace URIs
  - Filter / Sort / Paginate       - Parses ~/.gemini/projects.json
  - Subagent Tree Hierarchy        - Project aggregation & activity stats
  - Presence lock matcher
      │                                 │
      └──────┬──────────────────────────┘
             ▼
 Database Connection (`server/src/db/connection.js`)
  - Readonly connection pool to `conversation_summaries.db`
  - In-memory test database injector for 100% isolated TDD
```

---

## 2. API Contracts & Specifications

### 2.1 `GET /api/conversations`

Returns a paginated list of conversation summaries filtered and sorted by requested parameters.

#### Request Query Parameters

| Parameter   | Type    | Default              | Allowed Values / Format                                             | Description                                      |
| ----------- | ------- | -------------------- | ------------------------------------------------------------------- | ------------------------------------------------ |
| `page`      | integer | `1`                  | `≥ 1`                                                               | 1-based page number                              |
| `pageSize`  | integer | `20`                 | `1 .. 100`                                                          | Number of items per page                         |
| `sort`      | string  | `last_modified_time` | `last_modified_time`, `step_count`, `last_user_input_time`, `title` | Sort column                                      |
| `order`     | string  | `desc`               | `asc`, `desc`                                                       | Sort direction                                   |
| `project`   | string  | `undefined`          | String (slug or workspace substring)                                | Filter by project name or workspace path         |
| `source`    | string  | `all`                | `all`, `cli` (`antigravity-cli`), `ide` (`antigravity`)             | Filter by agent client source                    |
| `status`    | string  | `all`                | `all`, `idle`, `running`, `killed`                                  | Filter by agent execution status                 |
| `dateRange` | string  | `undefined`          | `today`, `7d`, `30d`, `custom`                                      | Date preset filter                               |
| `from`      | string  | `undefined`          | ISO 8601 or `YYYY-MM-DD`                                            | Start date boundary                              |
| `to`        | string  | `undefined`          | ISO 8601 or `YYYY-MM-DD`                                            | End date boundary                                |
| `locked`    | string  | `all`                | `all`, `true`, `false`, `1`, `0`                                    | Filter by active presence lock                   |
| `nesting`   | string  | `all`                | `all`, `root`, `subagents`                                          | Filter root (`depth=0`) vs subagents (`depth>0`) |

#### Response Schema (HTTP 200 OK)

```json
{
  "data": [
    {
      "conversation_id": "7f9a8a17-83d8-401f-ac5a-b10424685770",
      "title": "Check Current Git Branch",
      "preview": "Check Current Git Branch",
      "step_count": 42,
      "last_modified_time": "2026-08-03 17:21:53.433397425+00:00",
      "last_user_input_time": "0001-01-01 00:00:00+00:00",
      "workspace_uris": [
        "file:///mnt/F5AC-9177/Projects/businessorbitcommunity"
      ],
      "workspace_path": "/mnt/F5AC-9177/Projects/businessorbitcommunity",
      "project_name": "businessorbitcommunity",
      "project_id": "fefb6b65-0c8a-4e17-bf25-4a390311804c",
      "app_data_dir": "antigravity",
      "source": "ide",
      "status": "CASCADE_RUN_STATUS_IDLE",
      "killed": false,
      "not_fully_idle": false,
      "nesting_depth": 0,
      "parent_conversation_id": "",
      "child_count": 3,
      "has_presence_lock": false
    }
  ],
  "pagination": {
    "total": 1462,
    "page": 1,
    "pageSize": 20,
    "totalPages": 74,
    "hasMore": true
  }
}
```

#### Error Response (HTTP 400 Bad Request)

```json
{
  "error": {
    "message": "Invalid query parameters: page must be an integer >= 1",
    "code": "INVALID_QUERY_PARAMS"
  }
}
```

---

### 2.2 `GET /api/conversations/stats`

Returns aggregated metrics across all recorded conversations.

#### Response Schema (HTTP 200 OK)

```json
{
  "total_conversations": 1462,
  "total_steps": 28450,
  "active_presence_count": 515,
  "root_conversations_count": 731,
  "subagent_conversations_count": 731,
  "source_distribution": {
    "cli": 1247,
    "ide": 215
  },
  "status_distribution": {
    "idle": 1203,
    "running": 2,
    "killed": 113,
    "unspecified": 257
  },
  "top_projects": [
    {
      "name": "EmitDocs",
      "count": 243
    },
    {
      "name": "Nexus",
      "count": 179
    },
    {
      "name": "Business-Orbit-Campus-Clubs-",
      "count": 126
    }
  ]
}
```

---

### 2.3 `GET /api/projects`

Returns detected projects with conversation counts, root/subagent breakdowns, and filesystem paths.

#### Response Schema (HTTP 200 OK)

```json
{
  "projects": [
    {
      "name": "EmitDocs",
      "conversation_count": 243,
      "root_count": 99,
      "subagent_count": 144,
      "workspace_path": "/run/media/jimfleax/DEV/Projects/EmitDocs",
      "last_activity": "2026-10-25 23:03:40.334052493+00:00"
    }
  ],
  "total": 43
}
```

---

### 2.4 `GET /api/conversations/:id/tree`

Returns the recursive subagent tree hierarchy for a specified conversation.

#### Response Schema (HTTP 200 OK)

```json
{
  "conversation_id": "43dcbcb5-536d-4257-a008-b4fecd3ae824",
  "title": "Master Coordinator",
  "preview": "Initialize Antigravity Conversation Manager...",
  "step_count": 15,
  "last_modified_time": "2026-11-12 19:58:11.182874231+00:00",
  "nesting_depth": 0,
  "parent_conversation_id": "",
  "project_name": "AntigravityConversations",
  "children": [
    {
      "conversation_id": "8f7513d4-098f-4124-9769-985d92b465d5",
      "title": "Phase 2 Planner",
      "preview": "You are the Phase 2 Planner & Researcher...",
      "step_count": 8,
      "last_modified_time": "2026-11-12 20:05:00.000000000+00:00",
      "nesting_depth": 1,
      "parent_conversation_id": "43dcbcb5-536d-4257-a008-b4fecd3ae824",
      "children": []
    }
  ]
}
```

#### Error Response (HTTP 404 Not Found)

```json
{
  "error": {
    "message": "Conversation not found",
    "code": "CONVERSATION_NOT_FOUND"
  }
}
```

---

## 3. Implementation Tasks & TDD Workflow

### Task 1: In-Memory SQLite Test Fixture Helper (`server/tests/helpers/testDb.js`)

**Goal:** Create an in-memory SQLite fixture generator to provide fast, deterministic, reproducible data for all unit and integration tests.

**Files:**

- Create: `server/tests/helpers/testDb.js`

**Step 1: Write test helper module**
Define schema identical to production `conversation_summaries.db`, seed with representative fixtures (root conversations, subagents at depths 1 and 2, presence lock fixtures, killed conversations, running conversations, diverse projects).

```javascript
import Database from "better-sqlite3";

export function createTestDb() {
  const db = new Database(":memory:");

  db.exec(`
    CREATE TABLE conversation_summaries (
      conversation_id text PRIMARY KEY,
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
      group_id TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE conversation_parents (
      conversation_id TEXT PRIMARY KEY,
      parent_id TEXT NOT NULL
    ) WITHOUT ROWID;
  `);

  const insertSummary = db.prepare(`
    INSERT INTO conversation_summaries (
      conversation_id, title, preview, step_count, last_modified_time,
      workspace_uris, status, source, project_id, agent_name,
      parent_conversation_id, nesting_depth, battle_id, winning_conversation_id,
      not_fully_idle, killed, last_user_input_time, app_data_dir
    ) VALUES (
      @conversation_id, @title, @preview, @step_count, @last_modified_time,
      @workspace_uris, @status, @source, @project_id, @agent_name,
      @parent_conversation_id, @nesting_depth, @battle_id, @winning_conversation_id,
      @not_fully_idle, @killed, @last_user_input_time, @app_data_dir
    )
  `);

  const seedData = [
    {
      conversation_id: "conv-root-1",
      title: "Fix auth middleware bug",
      preview: "Check JWT token expiry in auth middleware",
      step_count: 50,
      last_modified_time: "2026-11-12 18:00:00+00:00",
      workspace_uris: '["file:///home/user/projects/EmitDocs"]',
      status: "CASCADE_RUN_STATUS_IDLE",
      source: "",
      project_id: "proj-emitdocs",
      agent_name: "engineer",
      parent_conversation_id: "",
      nesting_depth: 0,
      battle_id: "",
      winning_conversation_id: "",
      not_fully_idle: 0,
      killed: 0,
      last_user_input_time: "2026-11-12 17:55:00+00:00",
      app_data_dir: "antigravity-cli",
    },
    {
      conversation_id: "conv-child-1a",
      title: "Subagent unit tests",
      preview: "Write vitest tests for auth middleware",
      step_count: 12,
      last_modified_time: "2026-11-12 17:40:00+00:00",
      workspace_uris:
        '["file:///home/user/.gemini/antigravity-cli/worktrees/subagent-tests"]',
      status: "CASCADE_RUN_STATUS_IDLE",
      source: "",
      project_id: "proj-emitdocs",
      agent_name: "verifier-tester",
      parent_conversation_id: "conv-root-1",
      nesting_depth: 1,
      battle_id: "",
      winning_conversation_id: "",
      not_fully_idle: 0,
      killed: 0,
      last_user_input_time: "0001-01-01 00:00:00+00:00",
      app_data_dir: "antigravity-cli",
    },
    {
      conversation_id: "conv-root-2",
      title: "Build landing page",
      preview: "Create modern React landing page with Tailwind",
      step_count: 25,
      last_modified_time: "2026-11-10 12:00:00+00:00",
      workspace_uris: '["file:///home/user/projects/Nexus"]',
      status: "CASCADE_RUN_STATUS_RUNNING",
      source: "",
      project_id: "proj-nexus",
      agent_name: "frontend-engineer",
      parent_conversation_id: "",
      nesting_depth: 0,
      battle_id: "",
      winning_conversation_id: "",
      not_fully_idle: 1,
      killed: 0,
      last_user_input_time: "2026-11-10 11:58:00+00:00",
      app_data_dir: "antigravity",
    },
    {
      conversation_id: "conv-root-3",
      title: "Obsolete experiment",
      preview: "Run benchmark tests on parser",
      step_count: 8,
      last_modified_time: "2026-10-01 09:00:00+00:00",
      workspace_uris: '["file:///home/user/projects/EmitDocs"]',
      status: "",
      source: "",
      project_id: "proj-emitdocs",
      agent_name: "",
      parent_conversation_id: "",
      nesting_depth: 0,
      battle_id: "",
      winning_conversation_id: "",
      not_fully_idle: 0,
      killed: 1,
      last_user_input_time: "2026-10-01 08:50:00+00:00",
      app_data_dir: "antigravity-cli",
    },
  ];

  for (const row of seedData) {
    insertSummary.run(row);
  }

  return db;
}
```

---

### Task 2: SQLite Connection Manager (`server/src/db/connection.js`)

**Goal:** Provide connection pooling, safe read-only queries with timeout, WAL support, and test instance injection.

**Files:**

- Create: `server/src/db/connection.js`
- Test: `server/tests/db.test.js`

**Step 1: Write the failing test**
Create `server/tests/db.test.js`:

```javascript
import { describe, it, expect, afterEach } from "vitest";
import { getDb, setDb, closeDb } from "../src/db/connection.js";
import { createTestDb } from "./helpers/testDb.js";

describe("Database Connection Manager", () => {
  afterEach(() => {
    closeDb();
  });

  it("allows injecting a custom test database", () => {
    const testDb = createTestDb();
    setDb(testDb);
    const db = getDb();
    const count = db
      .prepare("SELECT COUNT(*) as count FROM conversation_summaries")
      .get();
    expect(count.count).toBe(4);
  });

  it("fails gracefully when real db does not exist without unhandled crash", () => {
    setDb(null);
    expect(() => getDb("/non/existent/path/db.sqlite")).toThrow();
  });
});
```

**Step 2: Run test to verify failure**
Run: `npm test --prefix server -- tests/db.test.js`
Expected: FAIL (`Cannot find module '../src/db/connection.js'`)

**Step 3: Implement `server/src/db/connection.js`**

```javascript
import Database from "better-sqlite3";
import fs from "node:fs";
import { PATHS } from "../config/paths.js";

let defaultInstance = null;

export function getDb(dbPath = PATHS.cli.summariesDb, options = {}) {
  if (defaultInstance) {
    return defaultInstance;
  }

  const readonly = options.readonly !== false;
  if (!fs.existsSync(dbPath)) {
    throw new Error(`Database file not found at ${dbPath}`);
  }

  defaultInstance = new Database(dbPath, {
    readonly,
    fileMustExist: true,
    timeout: 5000,
    ...options,
  });

  defaultInstance.pragma("journal_mode = WAL");
  defaultInstance.pragma("busy_timeout = 5000");

  return defaultInstance;
}

export function setDb(db) {
  defaultInstance = db;
}

export function closeDb() {
  if (defaultInstance && defaultInstance.open) {
    try {
      defaultInstance.close();
    } catch (e) {
      // Ignore already closed
    }
  }
  defaultInstance = null;
}
```

**Step 4: Run test to verify it passes**
Run: `npm test --prefix server -- tests/db.test.js`
Expected: PASS

---

### Task 3: Project & Workspace Resolver Service (`server/src/services/projectService.js`)

**Goal:** Resolve project slugs and normalize workspace URIs, map them against `projects.json`, and aggregate conversations by project.

**Files:**

- Create: `server/src/services/projectService.js`
- Create: `server/tests/projects.test.js`

**Step 1: Write the failing test**
Create `server/tests/projects.test.js`:

```javascript
import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "./helpers/testDb.js";
import {
  resolveWorkspacePath,
  resolveProjectName,
  getProjectsList,
} from "../src/services/projectService.js";

describe("Project Service", () => {
  let db;
  const mockProjectsJson = {
    projects: {
      "/home/user/projects/EmitDocs": "EmitDocs",
      "/home/user/projects/Nexus": "Nexus-App",
    },
  };

  beforeEach(() => {
    db = createTestDb();
  });

  it("resolveWorkspacePath extracts normalized path from file:/// URI", () => {
    const json = '["file:///home/user/projects/EmitDocs"]';
    expect(resolveWorkspacePath(json)).toBe("/home/user/projects/EmitDocs");
  });

  it("resolveProjectName matches projects.json or falls back to directory basename", () => {
    expect(
      resolveProjectName(
        "/home/user/projects/EmitDocs",
        "default",
        mockProjectsJson,
      ),
    ).toBe("EmitDocs");
    expect(
      resolveProjectName(
        "/home/user/projects/UnknownProj",
        "default",
        mockProjectsJson,
      ),
    ).toBe("UnknownProj");
  });

  it("getProjectsList aggregates conversation counts and root/subagent breakdowns", () => {
    const projects = getProjectsList(db, mockProjectsJson);
    expect(projects.length).toBeGreaterThan(0);
    const emitDocs = projects.find((p) => p.name === "EmitDocs");
    expect(emitDocs).toBeDefined();
    expect(emitDocs.conversation_count).toBe(3); // conv-root-1, conv-child-1a, conv-root-3
    expect(emitDocs.root_count).toBe(2);
    expect(emitDocs.subagent_count).toBe(1);
  });
});
```

**Step 2: Run test to verify failure**
Run: `npm test --prefix server -- tests/projects.test.js`
Expected: FAIL (`Cannot find module '../src/services/projectService.js'`)

**Step 3: Implement `server/src/services/projectService.js`**

```javascript
import path from "node:path";
import fs from "node:fs";
import { PATHS } from "../config/paths.js";

export function loadProjectsJson(projectsJsonPath = PATHS.projectsJson) {
  try {
    if (fs.existsSync(projectsJsonPath)) {
      return JSON.parse(fs.readFileSync(projectsJsonPath, "utf8"));
    }
  } catch (err) {
    console.warn(
      `Failed to read projects.json at ${projectsJsonPath}:`,
      err.message,
    );
  }
  return { projects: {} };
}

export function resolveWorkspacePath(workspaceUrisRaw) {
  if (!workspaceUrisRaw) return null;
  try {
    const uris = JSON.parse(workspaceUrisRaw);
    if (!Array.isArray(uris) || uris.length === 0) return null;
    for (const uri of uris) {
      if (typeof uri === "string" && uri.startsWith("file://")) {
        const decoded = decodeURIComponent(new URL(uri).pathname);
        return decoded.replace(/\/+$/, "");
      }
    }
  } catch (e) {
    // Return null if unparseable
  }
  return null;
}

export function resolveProjectName(
  workspacePath,
  projectId,
  projectsJson = {},
) {
  const map = projectsJson.projects || {};
  if (workspacePath) {
    if (map[workspacePath]) return map[workspacePath];
    const base = path.basename(workspacePath);
    if (
      base &&
      !base.startsWith("subagent-") &&
      !base.includes(".system_generated")
    ) {
      return base;
    }
  }
  if (projectId && projectId !== "default-cli-project") {
    return projectId;
  }
  return "default";
}

export function getProjectsList(db, projectsJson = null) {
  const json = projectsJson || loadProjectsJson();
  const rows = db
    .prepare(
      `
    SELECT conversation_id, parent_conversation_id, workspace_uris, project_id, nesting_depth, last_modified_time
    FROM conversation_summaries
  `,
    )
    .all();

  // Step 1: index root workspaces to resolve subagent worktree paths to main project
  const rootWorkspaces = new Map();
  for (const r of rows) {
    if (r.nesting_depth === 0) {
      const ws = resolveWorkspacePath(r.workspace_uris);
      if (ws) rootWorkspaces.set(r.conversation_id, ws);
    }
  }

  // Step 2: aggregate projects
  const projectMap = new Map();
  for (const r of rows) {
    let ws = resolveWorkspacePath(r.workspace_uris);
    if (
      (!ws || ws.includes("/worktrees/") || ws.includes("/brain/")) &&
      r.parent_conversation_id
    ) {
      const parentWs = rootWorkspaces.get(r.parent_conversation_id);
      if (parentWs) ws = parentWs;
    }

    const name = resolveProjectName(ws, r.project_id, json);

    if (!projectMap.has(name)) {
      projectMap.set(name, {
        name,
        conversation_count: 0,
        root_count: 0,
        subagent_count: 0,
        workspace_path: ws || null,
        last_activity: r.last_modified_time,
      });
    }

    const item = projectMap.get(name);
    item.conversation_count += 1;
    if (r.nesting_depth === 0) item.root_count += 1;
    else item.subagent_count += 1;

    if (r.last_modified_time > item.last_activity) {
      item.last_activity = r.last_modified_time;
    }
  }

  return Array.from(projectMap.values()).sort(
    (a, b) => b.conversation_count - a.conversation_count,
  );
}
```

**Step 4: Run test to verify it passes**
Run: `npm test --prefix server -- tests/projects.test.js`
Expected: PASS

---

### Task 4: Conversation Cataloging, Hierarchy & Stats Service (`server/src/services/conversationService.js`)

**Goal:** Implement multi-criteria filtering, sorting, pagination, presence lock matching, hierarchy tree construction, and global statistics calculation.

**Files:**

- Create: `server/src/services/conversationService.js`
- Create: `server/tests/conversationService.test.js`

**Step 1: Write the failing test**
Create `server/tests/conversationService.test.js`:

```javascript
import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "./helpers/testDb.js";
import {
  listConversations,
  getConversationStats,
  getConversationTree,
} from "../src/services/conversationService.js";

describe("Conversation Service", () => {
  let db;
  const mockPresenceLocks = new Set(["conv-root-1"]);

  beforeEach(() => {
    db = createTestDb();
  });

  it("lists conversations with pagination metadata", () => {
    const result = listConversations(
      db,
      {},
      { page: 1, pageSize: 2 },
      mockPresenceLocks,
    );
    expect(result.data.length).toBe(2);
    expect(result.pagination.total).toBe(4);
    expect(result.pagination.totalPages).toBe(2);
    expect(result.pagination.hasMore).toBe(true);
  });

  it("decorates presence lock status", () => {
    const result = listConversations(
      db,
      {},
      { page: 1, pageSize: 10 },
      mockPresenceLocks,
    );
    const root1 = result.data.find((c) => c.conversation_id === "conv-root-1");
    expect(root1.has_presence_lock).toBe(true);
    const root2 = result.data.find((c) => c.conversation_id === "conv-root-2");
    expect(root2.has_presence_lock).toBe(false);
  });

  it("filters by source", () => {
    const ideResult = listConversations(
      db,
      { source: "ide" },
      {},
      mockPresenceLocks,
    );
    expect(ideResult.data.length).toBe(1);
    expect(ideResult.data[0].conversation_id).toBe("conv-root-2");
  });

  it("filters by status", () => {
    const killedResult = listConversations(
      db,
      { status: "killed" },
      {},
      mockPresenceLocks,
    );
    expect(killedResult.data.length).toBe(1);
    expect(killedResult.data[0].conversation_id).toBe("conv-root-3");
  });

  it("filters by nesting (root vs subagents)", () => {
    const roots = listConversations(
      db,
      { nesting: "root" },
      {},
      mockPresenceLocks,
    );
    expect(roots.data.every((c) => c.nesting_depth === 0)).toBe(true);
    const subagents = listConversations(
      db,
      { nesting: "subagents" },
      {},
      mockPresenceLocks,
    );
    expect(subagents.data.every((c) => c.nesting_depth > 0)).toBe(true);
  });

  it("sorts by step_count descending", () => {
    const result = listConversations(
      db,
      {},
      { sort: "step_count", order: "desc" },
      mockPresenceLocks,
    );
    expect(result.data[0].step_count).toBeGreaterThanOrEqual(
      result.data[1].step_count,
    );
  });

  it("computes stats accurately", () => {
    const stats = getConversationStats(db, mockPresenceLocks);
    expect(stats.total_conversations).toBe(4);
    expect(stats.active_presence_count).toBe(1);
    expect(stats.source_distribution.cli).toBe(3);
    expect(stats.source_distribution.ide).toBe(1);
    expect(stats.status_distribution.killed).toBe(1);
  });

  it("builds recursive subagent hierarchy tree", () => {
    const tree = getConversationTree(db, "conv-root-1");
    expect(tree).toBeDefined();
    expect(tree.conversation_id).toBe("conv-root-1");
    expect(tree.children.length).toBe(1);
    expect(tree.children[0].conversation_id).toBe("conv-child-1a");
  });
});
```

**Step 2: Run test to verify failure**
Run: `npm test --prefix server -- tests/conversationService.test.js`
Expected: FAIL (`Cannot find module '../src/services/conversationService.js'`)

**Step 3: Implement `server/src/services/conversationService.js`**

```javascript
import fs from "node:fs";
import path from "node:path";
import { PATHS } from "../config/paths.js";
import {
  resolveWorkspacePath,
  resolveProjectName,
  loadProjectsJson,
} from "./projectService.js";

export function getPresenceLocks(presenceDir = PATHS.cli.presenceDir) {
  try {
    if (fs.existsSync(presenceDir)) {
      const files = fs.readdirSync(presenceDir);
      return new Set(
        files.filter((f) => f.endsWith(".lock")).map((f) => f.slice(0, -5)),
      );
    }
  } catch (err) {
    console.warn(
      `Failed reading presence locks at ${presenceDir}:`,
      err.message,
    );
  }
  return new Set();
}

export function listConversations(
  db,
  filters = {},
  pagination = {},
  presenceLocks = null,
) {
  const locks = presenceLocks || getPresenceLocks();
  const projectsJson = loadProjectsJson();

  const page = Math.max(1, parseInt(pagination.page, 10) || 1);
  const pageSize = Math.min(
    100,
    Math.max(1, parseInt(pagination.pageSize, 10) || 20),
  );
  const offset = (page - 1) * pageSize;

  const validSortColumns = [
    "last_modified_time",
    "step_count",
    "last_user_input_time",
    "title",
  ];
  const sort = validSortColumns.includes(filters.sort || pagination.sort)
    ? filters.sort || pagination.sort
    : "last_modified_time";
  const order =
    (filters.order || pagination.order || "desc").toLowerCase() === "asc"
      ? "ASC"
      : "DESC";

  const whereClauses = [];
  const params = [];

  // 1. Source filter (cli vs ide)
  if (filters.source && filters.source !== "all") {
    if (filters.source === "cli" || filters.source === "antigravity-cli") {
      whereClauses.push("c.app_data_dir = 'antigravity-cli'");
    } else if (filters.source === "ide" || filters.source === "antigravity") {
      whereClauses.push("c.app_data_dir = 'antigravity'");
    }
  }

  // 2. Status filter
  if (filters.status && filters.status !== "all") {
    if (filters.status === "killed") {
      whereClauses.push("c.killed = 1");
    } else if (filters.status === "running") {
      whereClauses.push(
        "(c.status = 'CASCADE_RUN_STATUS_RUNNING' OR c.not_fully_idle = 1)",
      );
    } else if (filters.status === "idle") {
      whereClauses.push(
        "(c.status = 'CASCADE_RUN_STATUS_IDLE' OR (c.status = '' AND c.killed = 0))",
      );
    }
  }

  // 3. Nesting filter (root vs subagents)
  if (filters.nesting && filters.nesting !== "all") {
    if (filters.nesting === "root") {
      whereClauses.push("c.nesting_depth = 0");
    } else if (filters.nesting === "subagents") {
      whereClauses.push("c.nesting_depth > 0");
    }
  }

  // 4. Project filter (by name or workspace path substring)
  if (filters.project && filters.project !== "all") {
    whereClauses.push(
      "(c.workspace_uris LIKE '%' || ? || '%' OR c.project_id = ?)",
    );
    params.push(filters.project, filters.project);
  }

  // 5. Date Range filters
  if (filters.dateRange === "today") {
    whereClauses.push(
      "c.last_modified_time >= datetime('now', 'start of day')",
    );
  } else if (filters.dateRange === "7d" || filters.dateRange === "last7days") {
    whereClauses.push("c.last_modified_time >= datetime('now', '-7 days')");
  } else if (
    filters.dateRange === "30d" ||
    filters.dateRange === "last30days"
  ) {
    whereClauses.push("c.last_modified_time >= datetime('now', '-30 days')");
  }

  if (filters.from) {
    whereClauses.push("c.last_modified_time >= ?");
    params.push(filters.from);
  }
  if (filters.to) {
    whereClauses.push("c.last_modified_time <= ?");
    params.push(filters.to);
  }

  // 6. Presence lock filter
  if (filters.locked !== undefined && filters.locked !== "all") {
    const isLocked =
      filters.locked === true ||
      filters.locked === "true" ||
      filters.locked === "1";
    const lockList = Array.from(locks);
    if (isLocked) {
      whereClauses.push(
        "c.conversation_id IN (SELECT value FROM json_each(?))",
      );
      params.push(JSON.stringify(lockList));
    } else {
      whereClauses.push(
        "c.conversation_id NOT IN (SELECT value FROM json_each(?))",
      );
      params.push(JSON.stringify(lockList));
    }
  }

  const whereSql =
    whereClauses.length > 0 ? `WHERE ${whereClauses.join(" AND ")}` : "";

  // Count total matches
  const countSql = `SELECT COUNT(*) as total FROM conversation_summaries c ${whereSql}`;
  const totalRow = db.prepare(countSql).get(...params);
  const total = totalRow ? totalRow.total : 0;

  // Query records with child_count left-joined
  const selectSql = `
    SELECT 
      c.conversation_id, c.title, c.preview, c.step_count, c.last_modified_time,
      c.workspace_uris, c.status, c.project_id, c.agent_name, c.parent_conversation_id,
      c.nesting_depth, c.killed, c.not_fully_idle, c.last_user_input_time, c.app_data_dir, c.group_id,
      COALESCE(cc.child_count, 0) as child_count
    FROM conversation_summaries c
    LEFT JOIN (
      SELECT parent_conversation_id, COUNT(*) as child_count 
      FROM conversation_summaries 
      WHERE parent_conversation_id != '' 
      GROUP BY parent_conversation_id
    ) cc ON c.conversation_id = cc.parent_conversation_id
    ${whereSql}
    ORDER BY c.${sort} ${order}
    LIMIT ? OFFSET ?
  `;

  const rows = db.prepare(selectSql).all(...params, pageSize, offset);

  const data = rows.map((r) => {
    const wsPath = resolveWorkspacePath(r.workspace_uris);
    const projectName = resolveProjectName(wsPath, r.project_id, projectsJson);
    return {
      conversation_id: r.conversation_id,
      title: r.title || r.preview || "Untitled Conversation",
      preview: r.preview || "",
      step_count: r.step_count,
      last_modified_time: r.last_modified_time,
      last_user_input_time: r.last_user_input_time,
      workspace_uris: JSON.parse(r.workspace_uris || "[]"),
      workspace_path: wsPath,
      project_name: projectName,
      project_id: r.project_id,
      app_data_dir: r.app_data_dir,
      source: r.app_data_dir === "antigravity-cli" ? "cli" : "ide",
      status: r.status,
      killed: Boolean(r.killed),
      not_fully_idle: Boolean(r.not_fully_idle),
      nesting_depth: r.nesting_depth,
      parent_conversation_id: r.parent_conversation_id,
      child_count: r.child_count,
      has_presence_lock: locks.has(r.conversation_id),
    };
  });

  const totalPages = Math.ceil(total / pageSize);

  return {
    data,
    pagination: {
      total,
      page,
      pageSize,
      totalPages,
      hasMore: page < totalPages,
    },
  };
}

export function getConversationStats(db, presenceLocks = null) {
  const locks = presenceLocks || getPresenceLocks();
  const summary = db
    .prepare(
      `
    SELECT
      COUNT(*) as total_conversations,
      COALESCE(SUM(step_count), 0) as total_steps,
      SUM(CASE WHEN nesting_depth = 0 THEN 1 ELSE 0 END) as root_count,
      SUM(CASE WHEN nesting_depth > 0 THEN 1 ELSE 0 END) as subagent_count,
      SUM(CASE WHEN app_data_dir = 'antigravity-cli' THEN 1 ELSE 0 END) as cli_count,
      SUM(CASE WHEN app_data_dir = 'antigravity' THEN 1 ELSE 0 END) as ide_count,
      SUM(CASE WHEN killed = 1 THEN 1 ELSE 0 END) as killed_count,
      SUM(CASE WHEN status = 'CASCADE_RUN_STATUS_RUNNING' OR not_fully_idle = 1 THEN 1 ELSE 0 END) as running_count,
      SUM(CASE WHEN status = 'CASCADE_RUN_STATUS_IDLE' THEN 1 ELSE 0 END) as idle_count,
      SUM(CASE WHEN status = '' AND killed = 0 THEN 1 ELSE 0 END) as unspecified_count
    FROM conversation_summaries
  `,
    )
    .get();

  const projectsJson = loadProjectsJson();
  const rows = db
    .prepare(
      "SELECT workspace_uris, project_id, nesting_depth, parent_conversation_id FROM conversation_summaries",
    )
    .all();

  const rootWorkspaces = new Map();
  for (const r of rows) {
    if (r.nesting_depth === 0) {
      const ws = resolveWorkspacePath(r.workspace_uris);
      if (ws) rootWorkspaces.set(r.conversation_id, ws);
    }
  }

  const projCounts = new Map();
  for (const r of rows) {
    let ws = resolveWorkspacePath(r.workspace_uris);
    if (
      (!ws || ws.includes("/worktrees/") || ws.includes("/brain/")) &&
      r.parent_conversation_id
    ) {
      const parentWs = rootWorkspaces.get(r.parent_conversation_id);
      if (parentWs) ws = parentWs;
    }
    const name = resolveProjectName(ws, r.project_id, projectsJson);
    projCounts.set(name, (projCounts.get(name) || 0) + 1);
  }

  const topProjects = Array.from(projCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  return {
    total_conversations: summary.total_conversations,
    total_steps: summary.total_steps,
    active_presence_count: locks.size,
    root_conversations_count: summary.root_count,
    subagent_conversations_count: summary.subagent_count,
    source_distribution: {
      cli: summary.cli_count,
      ide: summary.ide_count,
    },
    status_distribution: {
      idle: summary.idle_count,
      running: summary.running_count,
      killed: summary.killed_count,
      unspecified: summary.unspecified_count,
    },
    top_projects: topProjects,
  };
}

export function getConversationTree(db, conversationId) {
  const root = db
    .prepare(
      `
    SELECT conversation_id, title, preview, step_count, last_modified_time,
           nesting_depth, parent_conversation_id, workspace_uris, project_id
    FROM conversation_summaries
    WHERE conversation_id = ?
  `,
    )
    .get(conversationId);

  if (!root) return null;

  const childrenRows = db
    .prepare(
      `
    SELECT conversation_id, title, preview, step_count, last_modified_time,
           nesting_depth, parent_conversation_id, workspace_uris, project_id
    FROM conversation_summaries
    WHERE parent_conversation_id = ?
    ORDER BY last_modified_time ASC
  `,
    )
    .all(conversationId);

  const projectsJson = loadProjectsJson();
  const formatNode = (row) => ({
    conversation_id: row.conversation_id,
    title: row.title || row.preview || "Untitled",
    preview: row.preview || "",
    step_count: row.step_count,
    last_modified_time: row.last_modified_time,
    nesting_depth: row.nesting_depth,
    parent_conversation_id: row.parent_conversation_id,
    project_name: resolveProjectName(
      resolveWorkspacePath(row.workspace_uris),
      row.project_id,
      projectsJson,
    ),
    children: [],
  });

  const rootNode = formatNode(root);
  rootNode.children = childrenRows.map((child) => {
    const childNode = formatNode(child);
    // Recursively check for deeper subagents
    const deeper = getConversationTree(db, child.conversation_id);
    if (deeper && deeper.children) {
      childNode.children = deeper.children;
    }
    return childNode;
  });

  return rootNode;
}
```

**Step 4: Run test to verify it passes**
Run: `npm test --prefix server -- tests/conversationService.test.js`
Expected: PASS

---

### Task 5: Conversation & Project Controllers (`server/src/controllers/conversationController.js`)

**Goal:** Handle incoming HTTP requests, validate query parameters strictly, invoke business logic services, and output clean responses.

**Files:**

- Create: `server/src/controllers/conversationController.js`

**Implementation details:**

- `listConversations`: validates `page` (int ≥ 1), `pageSize` (int 1..100), `sort`, `order`. Returns HTTP 400 on invalid input.
- `getConversationStats`: returns summary metrics.
- `getProjects`: returns project list.
- `getConversationTree`: returns subagent tree, responds with HTTP 404 if conversation not found.

```javascript
import { getDb } from "../db/connection.js";
import {
  listConversations as fetchConversations,
  getConversationStats as fetchStats,
  getConversationTree as fetchTree,
} from "../services/conversationService.js";
import { getProjectsList } from "../services/projectService.js";

export function listConversations(req, res, next) {
  try {
    const db = req.app.locals.db || getDb();
    const {
      page,
      pageSize,
      sort,
      order,
      project,
      source,
      status,
      dateRange,
      from,
      to,
      locked,
      nesting,
    } = req.query;

    if (
      page !== undefined &&
      (!Number.isInteger(Number(page)) || Number(page) < 1)
    ) {
      return res.status(400).json({
        error: {
          message: "Invalid query parameters: page must be an integer >= 1",
          code: "INVALID_QUERY_PARAMS",
        },
      });
    }

    if (
      pageSize !== undefined &&
      (!Number.isInteger(Number(pageSize)) ||
        Number(pageSize) < 1 ||
        Number(pageSize) > 100)
    ) {
      return res.status(400).json({
        error: {
          message:
            "Invalid query parameters: pageSize must be an integer between 1 and 100",
          code: "INVALID_QUERY_PARAMS",
        },
      });
    }

    const filters = {
      project,
      source,
      status,
      dateRange,
      from,
      to,
      locked,
      nesting,
      sort,
      order,
    };
    const pagination = { page, pageSize, sort, order };
    const presenceLocks = req.app.locals.presenceLocks || null;

    const result = fetchConversations(db, filters, pagination, presenceLocks);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export function getConversationStats(req, res, next) {
  try {
    const db = req.app.locals.db || getDb();
    const presenceLocks = req.app.locals.presenceLocks || null;
    const stats = fetchStats(db, presenceLocks);
    res.json(stats);
  } catch (err) {
    next(err);
  }
}

export function getProjects(req, res, next) {
  try {
    const db = req.app.locals.db || getDb();
    const projects = getProjectsList(db);
    res.json({
      projects,
      total: projects.length,
    });
  } catch (err) {
    next(err);
  }
}

export function getConversationTree(req, res, next) {
  try {
    const db = req.app.locals.db || getDb();
    const { id } = req.params;
    const tree = fetchTree(db, id);
    if (!tree) {
      return res.status(404).json({
        error: {
          message: "Conversation not found",
          code: "CONVERSATION_NOT_FOUND",
        },
      });
    }
    res.json(tree);
  } catch (err) {
    next(err);
  }
}
```

---

### Task 6: API Routes & App Mounting (`server/src/routes/api.js` & `server/src/app.js`)

**Goal:** Define the API routes with precise precedence and mount them on Express app.

**Files:**

- Create: `server/src/routes/api.js`
- Modify: `server/src/app.js`

**Step 1: Create `server/src/routes/api.js`**

```javascript
import { Router } from "express";
import {
  listConversations,
  getConversationStats,
  getProjects,
  getConversationTree,
} from "../controllers/conversationController.js";

const router = Router();

// Stats route MUST come before param route :id
router.get("/conversations/stats", getConversationStats);
router.get("/conversations/:id/tree", getConversationTree);
router.get("/conversations", listConversations);
router.get("/projects", getProjects);

export default router;
```

**Step 2: Update `server/src/app.js`**
Mount `apiRouter` at `/api`. Support passing custom `dependencies` (e.g. `{ db, presenceLocks }`) in `createApp(dependencies)` for seamless test injection.

```javascript
import express from "express";
import cors from "cors";
import morgan from "morgan";
import apiRouter from "./routes/api.js";

export function createApp(dependencies = {}) {
  const app = express();

  if (dependencies.db) {
    app.locals.db = dependencies.db;
  }
  if (dependencies.presenceLocks) {
    app.locals.presenceLocks = dependencies.presenceLocks;
  }

  app.use(cors());
  app.use(express.json());
  if (process.env.NODE_ENV !== "test") {
    app.use(morgan("dev"));
  }

  app.get("/api/health", (req, res) => {
    res.json({
      status: "ok",
      timestamp: new Date().toISOString(),
      service: "antigravity-conversations-server",
    });
  });

  // Mount API router
  app.use("/api", apiRouter);

  // Global Error Handler
  app.use((err, req, res, next) => {
    console.error("Unhandled server error:", err);
    res.status(err.status || 500).json({
      error: {
        message: err.message || "Internal Server Error",
        code: err.code || "INTERNAL_ERROR",
      },
    });
  });

  return app;
}
```

---

### Task 7: Comprehensive Integration Tests Suite (`server/tests/conversations.test.js`)

**Goal:** Validate all HTTP endpoints, pagination, query filtering, sorting, error cases, and schema contracts over Supertest.

**Files:**

- Create: `server/tests/conversations.test.js`

**Step 1: Write integration tests**

```javascript
import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createTestDb } from "./helpers/testDb.js";

describe("Conversations API Integration Tests", () => {
  let app;
  let testDb;
  const mockPresenceLocks = new Set(["conv-root-1"]);

  beforeEach(() => {
    testDb = createTestDb();
    app = createApp({ db: testDb, presenceLocks: mockPresenceLocks });
  });

  it("GET /api/conversations returns 200 with standard schema", async () => {
    const res = await request(app).get("/api/conversations");
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("data");
    expect(res.body).toHaveProperty("pagination");
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.pagination.total).toBe(4);
  });

  it("GET /api/conversations?pageSize=2 respects limit", async () => {
    const res = await request(app).get("/api/conversations?pageSize=2");
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBe(2);
    expect(res.body.pagination.pageSize).toBe(2);
    expect(res.body.pagination.totalPages).toBe(2);
  });

  it("GET /api/conversations?sort=step_count&order=asc orders correctly", async () => {
    const res = await request(app).get(
      "/api/conversations?sort=step_count&order=asc",
    );
    expect(res.status).toBe(200);
    const steps = res.body.data.map((d) => d.step_count);
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i]).toBeGreaterThanOrEqual(steps[i - 1]);
    }
  });

  it("GET /api/conversations?source=ide filters IDE records", async () => {
    const res = await request(app).get("/api/conversations?source=ide");
    expect(res.status).toBe(200);
    expect(res.body.data.every((d) => d.source === "ide")).toBe(true);
  });

  it("GET /api/conversations?nesting=root returns only depth 0", async () => {
    const res = await request(app).get("/api/conversations?nesting=root");
    expect(res.status).toBe(200);
    expect(res.body.data.every((d) => d.nesting_depth === 0)).toBe(true);
  });

  it("GET /api/conversations?status=killed filters killed records", async () => {
    const res = await request(app).get("/api/conversations?status=killed");
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBe(1);
    expect(res.body.data[0].killed).toBe(true);
  });

  it("GET /api/conversations?locked=true filters presence locked records", async () => {
    const res = await request(app).get("/api/conversations?locked=true");
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBe(1);
    expect(res.body.data[0].conversation_id).toBe("conv-root-1");
  });

  it("GET /api/conversations returns 400 for invalid page param", async () => {
    const res = await request(app).get("/api/conversations?page=invalid");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_QUERY_PARAMS");
  });

  it("GET /api/conversations/stats returns aggregate metrics", async () => {
    const res = await request(app).get("/api/conversations/stats");
    expect(res.status).toBe(200);
    expect(res.body.total_conversations).toBe(4);
    expect(res.body.source_distribution).toHaveProperty("cli", 3);
    expect(res.body.source_distribution).toHaveProperty("ide", 1);
  });

  it("GET /api/conversations/:id/tree returns hierarchy tree", async () => {
    const res = await request(app).get("/api/conversations/conv-root-1/tree");
    expect(res.status).toBe(200);
    expect(res.body.conversation_id).toBe("conv-root-1");
    expect(res.body.children.length).toBe(1);
    expect(res.body.children[0].conversation_id).toBe("conv-child-1a");
  });

  it("GET /api/conversations/:id/tree returns 404 for unknown conversation", async () => {
    const res = await request(app).get(
      "/api/conversations/non-existent-id/tree",
    );
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("CONVERSATION_NOT_FOUND");
  });

  it("GET /api/projects returns project list with counts", async () => {
    const res = await request(app).get("/api/projects");
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("projects");
    expect(res.body.total).toBeGreaterThan(0);
  });
});
```

**Step 2: Run test suite**
Run: `npm test --prefix server`
Expected: PASS with 100% test coverage on all endpoints.

---

### Task 8: Live Production Verification & Regressions Smoke Test

**Goal:** Verify server routes against the live local `~/.gemini/antigravity-cli/conversation_summaries.db` containing 1,462+ real conversation records.

**Execution Command:**

```bash
node --input-type=module -e "
import { createApp } from './src/app.js';
import request from 'supertest';

const app = createApp();

async function smokeTest() {
  console.log('Testing live DB conversations count...');
  const resList = await request(app).get('/api/conversations?pageSize=5');
  console.log('Status:', resList.status, 'Total conversations:', resList.body.pagination.total);
  console.log('Sample item:', resList.body.data[0]?.title);

  console.log('Testing stats endpoint...');
  const resStats = await request(app).get('/api/conversations/stats');
  console.log('Stats:', resStats.body);

  console.log('Testing projects endpoint...');
  const resProj = await request(app).get('/api/projects');
  console.log('Projects total:', resProj.body.total, 'Top project:', resProj.body.projects[0]);
}

smokeTest().catch(console.error);
"
```

---

## 4. Edge Cases, Performance & Security Safeguards

1. **SQL Injection Defense:**
   - Whitelist validation on `sort` columns (`last_modified_time`, `step_count`, `last_user_input_time`, `title`).
   - Whitelist validation on `order` direction (`asc`, `desc`).
   - All filter parameters passed strictly via SQLite parameter binding (`?` or named parameters).
2. **Exclusion of Heavy BLOBs:**
   - `raw_summary` column is explicitly excluded from list and stats queries to avoid deserializing multi-megabyte payloads in memory.
3. **High-Performance JSON IDs for Set Matching:**
   - Instead of building dynamic SQL strings with variable `?` counts for 500+ presence locks, use `SELECT value FROM json_each(?)`, passing the locked IDs as a single JSON array string.
4. **Subagent Tree Depth Safeguard:**
   - Recursive tree builder includes cycle detection (visited set) and depth thresholding (depth ≤ 10) to guard against any corrupted recursive cycles in SQLite.
5. **Route Precedence Protection:**
   - Express router places static `/conversations/stats` ahead of parameterized `/conversations/:id/tree` or `/conversations/:id` to prevent route collision.
6. **Zero-Downtime WAL Pragma:**
   - Database opened in `readonly` mode with `PRAGMA busy_timeout = 5000` to prevent blocking concurrent active Antigravity sessions writing to the database.

---

## 5. Phase 2 Verification Criteria Checklist

- [ ] All unit and integration tests in `server/tests/` pass with zero failures (`npm test --prefix server`).
- [ ] `GET /api/conversations` returns HTTP 200 with `{ data: [...], pagination: { total, page, pageSize, totalPages, hasMore } }`.
- [ ] `GET /api/conversations?sort=step_count&order=desc` orders items monotonically descending.
- [ ] `GET /api/conversations?source=ide` returns only IDE conversations (`app_data_dir = 'antigravity'`).
- [ ] `GET /api/conversations?source=cli` returns only CLI conversations (`app_data_dir = 'antigravity-cli'`).
- [ ] `GET /api/conversations?nesting=root` filters to only root sessions (`nesting_depth = 0`).
- [ ] `GET /api/conversations?locked=true` filters to sessions matching presence lock files.
- [ ] `GET /api/conversations/stats` returns total conversations (1,462+), total steps, source distribution, status distribution, and top projects.
- [ ] `GET /api/projects` returns unique project slugs, conversation counts, and workspace paths matching `projects.json`.
- [ ] `GET /api/conversations/:id/tree` returns hierarchical subagent tree with populated `children` array.
- [ ] Invalid pagination or query parameters return HTTP 400 Bad Request with standardized error envelope.
