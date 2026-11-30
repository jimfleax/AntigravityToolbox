# Phase 4 Implementation Plan: Operations Backend (Read, Delete, Copy ID, Resume CLI, Export)

**Goal:** Provide secure, robust management operations for Antigravity conversations across CLI and IDE modalities. This encompasses single-session metadata retrieval, CLI resume command generation, terminal session launching, portable Markdown and JSON transcript exports, and atomic cascade deletion across SQLite indexes and the filesystem with presence-lock safeguards.

**Tech Stack:** Node.js 22 (ESM), Express 4.x, `better-sqlite3` / `node:sqlite`, Vitest 3.x, Supertest 7.x.

---

## 1. System Architecture & Seams

```
HTTP Client (Web Dashboard / CLI Client / curl)
                     │
                     ▼
       Express App (`server/src/app.js`)
                     │
                     ▼
      API Router (`server/src/routes/api.js`)
   ├── GET    /api/conversations/:id
   ├── GET    /api/conversations/:id/export?format=markdown|json
   ├── POST   /api/conversations/:id/launch
   └── DELETE /api/conversations/:id[?force=true]
                     │
                     ▼
 Operations Controller (`server/src/controllers/operationsController.js`)
  [Validates :id format, checks query params, formats HTTP headers/status, dispatches errors]
                     │
                     ▼
 Operations Service (`server/src/services/operationsService.js`)
   ├── Resume Command & Deep Link Generator (`agy --conversation <id>`, `conversation://<id>`)
   ├── Terminal Session Spawner (`child_process.spawn`)
   ├── Transcript Parser & Hydrator (`transcript.jsonl` + `transcript_full.jsonl`)
   ├── Markdown & JSON Exporter Formatters
   └── Safe Cascade Deletion Engine
         ├── Presence Lock Safety Check (`presence/<id>.lock`) -> 409 Conflict
         ├── Atomic SQLite Transaction (`conversation_summaries`, `conversations_fts`, `conversation_parents`)
         └── Multi-Location Filesystem Purge (`<id>.db`, `brain/<id>/`, `<id>.pbtxt`, `<id>.lock`)
                     │
        ┌────────────┴────────────┐
        ▼                         ▼
Database Layer            Filesystem Layer
(`server/src/db/`)       (`server/src/config/paths.js`)
- `getDb()` / `getWritableDb()`   - `resolveTranscriptPath`
- Atomic Write Transactions       - `resolveBrainDirPath`
- Parameterized SQLite queries   - `resolveConversationDbPath`
                                 - `resolvePresenceLockPath`
                                 - `resolveAnnotationsPath`
```

### Seam Boundaries & Responsibilities

1. **Routing Seam (`server/src/routes/api.js`)**:
   - Mounts `/conversations/:id`, `/conversations/:id/export`, `/conversations/:id/launch`, and `DELETE /conversations/:id`.
   - Maintains strict route ordering to ensure fixed routes (e.g. `/conversations/stats`) evaluate prior to parametrized `:id` routes.

2. **Controller Seam (`server/src/controllers/operationsController.js`)**:
   - Input hygiene: enforces `conversation_id` regex validation (`/^[a-zA-Z0-9_-]+$/`) to reject directory traversal attacks (`../`).
   - Query & body parsing: validates `format` (`markdown` | `json`), `force` boolean flag, and optional spawn parameters.
   - HTTP transport translation: sets content-types (`text/markdown`, `application/json`), disposition headers (`attachment; filename=...`), and HTTP status codes (`200 OK`, `400 Bad Request`, `404 Not Found`, `409 Conflict`).

3. **Operations Service Seam (`server/src/services/operationsService.js`)**:
   - Pure domain business logic with zero direct Express dependency, allowing 100% isolated unit testing.
   - Takes database instances, conversation IDs, configuration options, and filesystem paths.
   - Handles multi-layer presence locking, transaction boundaries, transcript hydration, and multi-file cascade deletion.

4. **Database Connection Seam (`server/src/db/connection.js`)**:
   - Extends the connection manager with `getWritableDb()` and `executeWriteTransaction(callback)` to safely execute mutations on `conversation_summaries.db` without locking out concurrent Antigravity processes.

---

## 2. API Contracts & Specifications

### 2.1 `GET /api/conversations/:id`

Fetches comprehensive metadata for a single conversation, including operational links, presence lock status, and workspace resolution.

#### Request Parameters

- **Path Parameter**: `id` (string, required): Conversation UUID / ID (e.g., `00fa6d72-f252-4240-9a4c-29efc53835a2`).

#### Response: `200 OK`

```json
{
  "conversation_id": "00fa6d72-f252-4240-9a4c-29efc53835a2",
  "title": "Update Readme And Add Links",
  "preview": "I want to use /documenting-codebase-jsdoc in this project...",
  "step_count": 50,
  "last_modified_time": "2026-10-17 20:05:00+00:00",
  "last_user_input_time": "2026-10-17 18:48:36+00:00",
  "workspace_uris": [
    "file:///run/media/jimfleax/DEV/Projects/The-Uniques-Portal"
  ],
  "workspace_path": "/run/media/jimfleax/DEV/Projects/The-Uniques-Portal",
  "project_name": "The-Uniques-Portal",
  "project_id": "proj-uniques-portal",
  "app_data_dir": "antigravity-cli",
  "source": "cli",
  "status": "CASCADE_RUN_STATUS_IDLE",
  "killed": false,
  "not_fully_idle": false,
  "nesting_depth": 0,
  "parent_conversation_id": "",
  "child_count": 0,
  "has_presence_lock": false,
  "operations": {
    "resume_command": "agy --conversation 00fa6d72-f252-4240-9a4c-29efc53835a2",
    "deep_link": "conversation://00fa6d72-f252-4240-9a4c-29efc53835a2",
    "export_urls": {
      "markdown": "/api/conversations/00fa6d72-f252-4240-9a4c-29efc53835a2/export?format=markdown",
      "json": "/api/conversations/00fa6d72-f252-4240-9a4c-29efc53835a2/export?format=json"
    }
  }
}
```

#### Error Responses

- `400 Bad Request`: Invalid conversation ID format (`code: "INVALID_CONVERSATION_ID"`).
- `404 Not Found`: Conversation does not exist (`code: "CONVERSATION_NOT_FOUND"`).

---

### 2.2 `GET /api/conversations/:id/export`

Exports the conversation transcript formatted either as clean GitHub Flavored Markdown (`.md`) or as structured JSON.

#### Request Parameters

- **Path Parameter**: `id` (string, required): Conversation UUID.
- **Query Parameters**:
  | Parameter          | Type    | Default    | Values             | Description                                        |
  | ------------------ | ------- | ---------- | ------------------ | -------------------------------------------------- |
  | `format`           | string  | `markdown` | `markdown`, `json` | Output serialization format                        |
  | `includeThinking`  | boolean | `true`     | `true`, `false`    | Include reasoning / thinking traces                |
  | `includeToolCalls` | boolean | `true`     | `true`, `false`    | Include tool execution parameters & summaries      |
  | `download`         | boolean | `true`     | `true`, `false`    | Sets `Content-Disposition: attachment` vs `inline` |

#### Response: `200 OK` (when `format=markdown`)

- **Headers**:
  ```http
  Content-Type: text/markdown; charset=utf-8
  Content-Disposition: attachment; filename="conversation-00fa6d72-f252-4240-9a4c-29efc53835a2.md"
  ```
- **Body Sample**:
  ````markdown
  # Update Readme And Add Links

  - **Conversation ID:** `00fa6d72-f252-4240-9a4c-29efc53835a2`
  - **Project:** The-Uniques-Portal
  - **Workspace:** `/run/media/jimfleax/DEV/Projects/The-Uniques-Portal`
  - **Last Modified:** 2026-10-17 20:05:00+00:00
  - **Turn Count:** 50
  - **Resume Command:** `agy --conversation 00fa6d72-f252-4240-9a4c-29efc53835a2`

  ---

  ### Turn 1 • User (2026-10-17T13:18:36Z)

  I want to use /documenting-codebase-jsdoc in this project, however I want to divide the work in multiple parts so that the documentation is complete faster by dedicating to concurrent processes. So give me a list of all the directory locations I should pick to target this. DO NOT MODIFY ANY FILES NOW.

  ---

  ### Turn 2 • Assistant (2026-10-17T13:18:40Z)

  <details>
  <summary>Thinking Process</summary>

  Checking repository layout to identify main modules and directories...

  </details>

  I have examined the repository structure. Here are the target directory locations:

  #### Tool Calls:

  - **`run_command`**
    ```json
    {
      "CommandLine": "ls -la /home/jimfleax/.gemini/config/skills/ | grep -i doc",
      "toolSummary": "Check doc skills"
    }
    ```
  ````

#### Response: `200 OK` (when `format=json`)

- **Headers**:
  ```http
  Content-Type: application/json; charset=utf-8
  Content-Disposition: attachment; filename="conversation-00fa6d72-f252-4240-9a4c-29efc53835a2.json"
  ```
- **Body Sample**:
  ```json
  {
    "version": "1.0",
    "exported_at": "2026-11-13T01:50:00.000Z",
    "metadata": {
      "conversation_id": "00fa6d72-f252-4240-9a4c-29efc53835a2",
      "title": "Update Readme And Add Links",
      "preview": "I want to use /documenting-codebase-jsdoc...",
      "step_count": 50,
      "project_name": "The-Uniques-Portal",
      "project_id": "proj-uniques-portal",
      "workspace_path": "/run/media/jimfleax/DEV/Projects/The-Uniques-Portal",
      "last_modified_time": "2026-10-17 20:05:00+00:00",
      "source": "cli",
      "resume_command": "agy --conversation 00fa6d72-f252-4240-9a4c-29efc53835a2",
      "deep_link": "conversation://00fa6d72-f252-4240-9a4c-29efc53835a2"
    },
    "turns": [
      {
        "step_index": 0,
        "role": "user",
        "created_at": "2026-10-17T13:18:36Z",
        "content": "I want to use /documenting-codebase-jsdoc in this project...",
        "raw_content": "<USER_REQUEST>\nI want to use..."
      },
      {
        "step_index": 6,
        "role": "assistant",
        "created_at": "2026-10-17T13:18:40Z",
        "thinking": "Checking repository layout...",
        "content": "I have examined the repository structure...",
        "tool_calls": [
          {
            "name": "run_command",
            "args": {
              "CommandLine": "ls -la ...",
              "toolSummary": "Check doc skills"
            }
          }
        ]
      }
    ]
  }
  ```

#### Error Responses

- `400 Bad Request`: Unsupported format parameter (`code: "INVALID_EXPORT_FORMAT"`).
- `404 Not Found`: Conversation does not exist (`code: "CONVERSATION_NOT_FOUND"`), or transcript log files are missing (`code: "TRANSCRIPT_NOT_FOUND"`).

---

### 2.3 `POST /api/conversations/:id/launch`

Launches or generates the resume instruction for the Antigravity conversation in the local terminal.

#### Request Parameters

- **Path Parameter**: `id` (string, required): Conversation UUID.
- **Request Body (JSON, optional)**:
  ```json
  {
    "terminalCommand": "ptyxis --"
  }
  ```

#### Response: `200 OK`

```json
{
  "success": true,
  "conversation_id": "00fa6d72-f252-4240-9a4c-29efc53835a2",
  "command": "agy --conversation 00fa6d72-f252-4240-9a4c-29efc53835a2",
  "uri": "conversation://00fa6d72-f252-4240-9a4c-29efc53835a2",
  "spawned": true,
  "pid": 64821,
  "terminal": "ptyxis"
}
```

_(In headless or CI environments where no terminal emulator binary can be spawned, `spawned: false` is returned alongside `command` and `uri` without throwing an error)._

#### Error Responses

- `400 Bad Request`: Malformed conversation ID.
- `404 Not Found`: Conversation does not exist in summaries.

---

### 2.4 `DELETE /api/conversations/:id`

Safely removes a conversation by executing an atomic SQLite transaction across all database tables and purging all associated filesystem artifacts.

#### Request Parameters

- **Path Parameter**: `id` (string, required): Conversation UUID.
- **Query Parameter / JSON Body**:
  - `force` (boolean, optional, default: `false`): If `true`, permits deletion even when an active presence lock (`presence/<id>.lock`) is detected.

#### Response: `200 OK`

```json
{
  "success": true,
  "conversation_id": "conv-root-1",
  "deleted": {
    "database": {
      "conversation_summaries": 1,
      "conversations_fts": 1,
      "conversation_parents": 1
    },
    "files": [
      "/home/jimfleax/.gemini/antigravity-cli/conversations/conv-root-1.db",
      "/home/jimfleax/.gemini/antigravity-cli/annotations/conv-root-1.pbtxt",
      "/home/jimfleax/.gemini/antigravity-cli/presence/conv-root-1.lock"
    ],
    "directories": ["/home/jimfleax/.gemini/antigravity-cli/brain/conv-root-1"]
  }
}
```

#### Error Responses

- `400 Bad Request`: Malformed conversation ID (`code: "INVALID_CONVERSATION_ID"`).
- `404 Not Found`: Conversation does not exist in SQLite index or filesystem (`code: "CONVERSATION_NOT_FOUND"`).
- `409 Conflict`: Conversation is actively running with a presence lock and `force: true` was not provided (`code: "PRESENCE_LOCKED"`).
  ```json
  {
    "error": {
      "message": "Conversation is actively running with a presence lock. Pass force: true to delete.",
      "code": "PRESENCE_LOCKED"
    }
  }
  ```

---

## 3. Detailed Service Design: `operationsService.js`

`operationsService.js` coordinates all operational tasks. It is implemented as a pure, dependency-injected module.

### 3.1 CLI Resume & Deep Link Generator

```javascript
export function generateResumeCommand(conversationId) {
  return `agy --conversation ${conversationId}`;
}

export function generateDeepLink(conversationId) {
  return `conversation://${conversationId}`;
}
```

### 3.2 Terminal Process Launcher

The launcher intelligently detects available terminal emulators depending on the host platform:

1. Custom command passed via `options.terminalCommand`.
2. Environment variable: `process.env.TERMINAL`.
3. Linux auto-detection: checks for binaries in PATH (`ptyxis`, `gnome-terminal`, `x-terminal-emulator`, `konsole`, `kitty`, `alacritty`, `xterm`).
4. macOS: `open -a Terminal`.
5. Windows: `cmd.exe /c start cmd.exe /k agy --conversation <id>` or `wt.exe`.
6. Spawns detached process:
   ```javascript
   const child = spawn(termBin, termArgs, {
     detached: true,
     stdio: "ignore",
     cwd: workspacePath || process.cwd(),
   });
   child.unref();
   ```
7. Fallback: if no graphical terminal is available, returns `{ spawned: false, message: 'Terminal emulator not detected' }` rather than crashing.

### 3.3 Transcript Parsing & Hydration Engine

The parser reads JSONL log lines from the conversation's brain workspace:

1. Resolves paths to `transcript.jsonl` and `transcript_full.jsonl`.
2. Reads `transcript_full.jsonl` if it exists to ensure full un-truncated content; otherwise falls back to `transcript.jsonl`.
3. Normalizes steps into standardized turns:
   - Filters/cleans `USER_INPUT`: extracts text within `<USER_REQUEST>...</USER_REQUEST>` if present; removes `<ADDITIONAL_METADATA>` and `<USER_SETTINGS_CHANGE>`.
   - Structures `PLANNER_RESPONSE`: extracts markdown `content`, `thinking` traces, and `tool_calls` array (name, args, output).

### 3.4 Markdown & JSON Serialization

- **`formatMarkdownExport(metadata, turns, options)`**:
  - Emits YAML/Markdown header with Conversation ID, Project, Workspace, Last Modified, and CLI resume command.
  - Formats user turns with clean blockquotes or markdown headers.
  - Formats assistant turns with `<details><summary>Thinking Process</summary>` collapsible blocks and nested JSON codeblocks for tool calls.
- **`formatJsonExport(metadata, turns, options)`**:
  - Emits versioned JSON payload (`version: "1.0"`) with `metadata` and structured `turns` array.

### 3.5 Safe Multi-Location Deletion Engine

Deletion must satisfy four safety criteria:

1. **Presence Lock Gate**:
   - Checks `options.presenceLocks` (for in-memory test overrides) and filesystem presence at `resolvePresenceLockPath(conversationId)`.
   - If present and `options.force !== true`, raises an error with `.status = 409` and `.code = 'PRESENCE_LOCKED'`.
2. **Conversation Existence Check**:
   - Validates that `conversation_id` exists in `conversation_summaries`. If absent, raises an error with `.status = 404` and `.code = 'CONVERSATION_NOT_FOUND'`.
3. **Atomic SQLite Transaction**:
   - Executes inside `db.transaction(...)`:
     ```sql
     DELETE FROM conversation_summaries WHERE conversation_id = ?;
     DELETE FROM conversations_fts WHERE conversation_id = ?; -- (if table exists)
     DELETE FROM conversation_parents WHERE conversation_id = ? OR parent_id = ?;
     ```
4. **Filesystem Purge**:
   - Removes binary trajectory database: `<conversationsDir>/<id>.db`
   - Recursively deletes brain workspace: `<brainDir>/<id>` (`fs.rmSync(path, { recursive: true, force: true })`)
   - Removes annotation protobuf: `<annotationsDir>/<id>.pbtxt`
   - Removes presence lock: `<presenceDir>/<id>.lock` (if forced)
   - Checks both `antigravity-cli` and `antigravity` (IDE) directories to prevent leftover traces.

---

## 4. TDD Implementation Workflow & Test Specifications

We strictly apply Test-Driven Development (Red-Green-Refactor).

```
┌────────────────────────────────────────┐
│ 1. Write failing unit test in          │
│    `server/tests/operations.test.js`   │
└──────────────────┬─────────────────────┘
                   │
                   ▼
┌────────────────────────────────────────┐
│ 2. Implement minimal service logic in  │
│    `server/src/services/operations...` │
└──────────────────┬─────────────────────┘
                   │
                   ▼
┌────────────────────────────────────────┐
│ 3. Run unit tests -> GREEN             │
└──────────────────┬─────────────────────┘
                   │
                   ▼
┌────────────────────────────────────────┐
│ 4. Write failing API integration test  │
│    in `tests/phase4.integration.test`  │
└──────────────────┬─────────────────────┘
                   │
                   ▼
┌────────────────────────────────────────┐
│ 5. Implement controller & mount route  │
│    in `server/src/controllers/...`     │
└──────────────────┬─────────────────────┘
                   │
                   ▼
┌────────────────────────────────────────┐
│ 6. Run full test suite -> GREEN (100%) │
└────────────────────────────────────────┘
```

### 4.1 Test Fixture Updates (`server/tests/helpers/testDb.js`)

Update `createTestDb()` to:

1. Create `conversations_fts` FTS5 virtual table.
2. Insert sample FTS rows matching seed conversations (`conv-root-1`, `conv-child-1a`, `conv-root-2`, `conv-root-3`).
3. Insert parent-child relationship in `conversation_parents` (`conv-child-1a` -> `conv-root-1`).

### 4.2 Unit Tests (`server/tests/operations.test.js`)

Create unit test suite covering:

1. **Command Generation**:
   - `generateResumeCommand('test-123')` returns `'agy --conversation test-123'`.
   - `generateDeepLink('test-123')` returns `'conversation://test-123'`.
2. **Transcript Turn Parsing**:
   - Parses `USER_INPUT` turn and cleans `<USER_REQUEST>` XML tags.
   - Parses `PLANNER_RESPONSE` turn with thinking and tool calls.
   - Hydrates truncated fields from `transcript_full.jsonl` when present.
3. **Markdown Export**:
   - Outputs valid Markdown document containing header metadata, user turn, and assistant turn.
   - Honors `includeThinking: false` and `includeToolCalls: false` options.
4. **JSON Export**:
   - Outputs valid JSON matching version `1.0` schema.
5. **Safe Deletion**:
   - Rejects deletion with 409 error if presence lock file exists and `force: false`.
   - Succeeds when presence lock exists and `force: true`, deleting lock file.
   - Deletes rows from `conversation_summaries`, `conversations_fts`, and `conversation_parents`.
   - Removes files on disk (`<id>.db`, `<id>.pbtxt`, `brain/<id>/`).
   - Throws 404 error if conversation does not exist.

### 4.3 Integration Tests (`server/tests/phase4.integration.test.js`)

Create Supertest suite against `createApp({ db, presenceLocks })`:

1. `GET /api/conversations/:id`:
   - Returns 200 with metadata and `operations` links.
   - Returns 404 for unknown ID.
   - Returns 400 for path-traversal ID (`../bad`).
2. `GET /api/conversations/:id/export?format=markdown`:
   - Returns 200 with `Content-Type: text/markdown` and `Content-Disposition: attachment`.
   - Body contains formatted Markdown.
3. `GET /api/conversations/:id/export?format=json`:
   - Returns 200 with `Content-Type: application/json`.
   - Body contains valid JSON object with `metadata` and `turns`.
4. `GET /api/conversations/:id/export?format=invalid`:
   - Returns 400 with `code: "INVALID_EXPORT_FORMAT"`.
5. `POST /api/conversations/:id/launch`:
   - Returns 200 with `command`, `uri`, and `success: true`.
   - Returns 404 for unknown conversation ID.
6. `DELETE /api/conversations/:id`:
   - Returns 409 Conflict if conversation is in `presenceLocks` and `force` is not specified.
   - Returns 200 OK with `force=true`, purges SQLite tables and removes disk files.
   - Returns 404 if conversation ID does not exist.

---

## 5. Edge Cases, Failure Modes & Security Safeguards

| Risk / Edge Case                        | Failure Mode                                                                                              | Mitigation / Safeguard                                                                                                                                                                                |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Path Traversal Attack**               | Attacker requests `DELETE /api/conversations/../../etc/passwd`                                            | Regex check `/^[a-zA-Z0-9_-]+$/` on `:id` parameter; returns HTTP 400 if invalid characters are present.                                                                                              |
| **Accidental Deletion of Live Session** | Deleting a conversation while an Antigravity agent process is writing steps corrupts the session database | Strict check against `presence/<id>.lock`. Fails immediately with HTTP 409 Conflict unless `force: true` is explicitly passed.                                                                        |
| **Partial Deletion Failure**            | DB deletion succeeds but file deletion fails (or vice versa), leaving orphaned records                    | SQLite deletion is performed inside an immediate atomic transaction (`db.transaction`). File deletion uses `fs.rmSync(..., { recursive: true, force: true })` which gracefully handles missing files. |
| **Missing Transcript File**             | Conversation summary exists in SQLite index but user pruned `brain/<id>`                                  | Export service detects missing transcript and returns HTTP 404 `TRANSCRIPT_NOT_FOUND` with informative error message.                                                                                 |
| **Database Readonly Lock**              | Production database opened in readonly mode rejects delete statement                                      | Connection manager provides `getWritableDb()` / `executeWriteTransaction()` using `walMode: true` and `busyTimeout: 5000` to prevent SQLITE_BUSY deadlocks.                                           |
| **Headless Server Spawning**            | Attempting to launch a GUI terminal in headless CI/Docker throws unhandled spawn error                    | `launchTerminalSession` checks terminal binary availability. If unavailable, sets `spawned: false` and provides the exact CLI command without throwing.                                               |
| **Parent/Child Cascades**               | Deleting a parent conversation leaves orphaned child references in `conversation_parents`                 | `DELETE FROM conversation_parents WHERE conversation_id = ? OR parent_id = ?` cleans both incoming and outgoing tree links.                                                                           |

---

## 6. Phase 4 Verification Criteria Checklist

- [ ] `server/src/services/operationsService.js` created and exports:
  - `generateResumeCommand(conversationId)`
  - `generateDeepLink(conversationId)`
  - `launchTerminalSession(conversationId, options)`
  - `parseTranscriptTurns(conversationId, options)`
  - `exportConversation(db, conversationId, format, options)`
  - `deleteConversation(db, conversationId, options)`
- [ ] `server/src/controllers/operationsController.js` created and exports:
  - `getConversation(req, res, next)`
  - `exportConversation(req, res, next)`
  - `launchConversation(req, res, next)`
  - `deleteConversation(req, res, next)`
- [ ] `server/src/routes/api.js` updated with mounted Phase 4 operations endpoints.
- [ ] `server/tests/helpers/testDb.js` updated with `conversations_fts` virtual table and parent-child relations.
- [ ] `server/tests/operations.test.js` passes 100% of unit tests for all operations.
- [ ] `server/tests/phase4.integration.test.js` passes 100% of integration tests across all status codes (200, 400, 404, 409).
- [ ] All previous test suites pass without regression (`npm test` passes 100%).
