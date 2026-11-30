# Phase 3 Implementation Plan: Full-Text Search (FTS5) & Transcript Streaming Engine

**Goal:** Implement instantaneous full-text search across all conversation turns and workspaces using SQLite FTS5 with BM25 ranking and highlighted snippet generation, accompanied by a streaming JSONL parser that reconstructs raw execution steps into structured conversational turns, hydrates truncated payloads from `transcript_full.jsonl`, and discovers session artifacts/scratch files.

**Architecture:** A layered backend service architecture integrated into Express and Node 22:

1. `searchService.js`: Queries the native SQLite `conversations_fts` virtual table using parameterized Common Table Expressions (CTE), BM25 ranking, dynamic `<mark>` snippet extraction, query sanitization, and graceful fallback to LIKE matching on `conversation_summaries`.
2. `transcriptService.js`: High-throughput streaming parser for `brain/<id>/.system_generated/logs/transcript.jsonl`. Employs lockstep / on-demand hydration from `transcript_full.jsonl` when `truncated_fields` is present, correlates tool execution calls with their corresponding outputs, and packages raw logs into typed turns (`user`, `assistant`, `system`, `tool_call`).
3. `artifactService.js` (or integrated in `transcriptService.js`): Scans `brain/<id>` and `brain/<id>/scratch/` for generated markdown plans, walkthroughs, images, code files, and parses associated `<name>.metadata.json` descriptors.
4. `searchController.js` & `transcriptController.js`: Express controllers handling request parameter validation, standard pagination envelopes, error mappings, and route dispatching.

**Tech Stack:** Node.js (ESM), Express 4.x, `better-sqlite3` / `node:sqlite`, Vitest 3.x, Supertest 7.x.

---

## 1. System Architecture & Component Seams

```
HTTP Client (Web Dashboard / API / cURL)
                     │
                     ▼
          Express (`server/src/app.js`)
                     │
                     ▼
        API Router (`server/src/routes/api.js`)
         ├── GET /api/search?q=:query
         ├── GET /api/conversations/:id/transcript
         └── GET /api/conversations/:id/artifacts
                     │
         ┌───────────┴──────────────────────────────┐
         ▼                                          ▼
   Search Controller                      Transcript Controller
(`searchController.js`)                 (`transcriptController.js`)
 [Param validation, FTS dispatch,       [Validates UUIDs, format toggles,
  pagination envelope, error mapping]    HTTP 404 on missing brain/files]
         │                                          │
         ▼                                          ▼
   Search Service                         Transcript Service
 (`searchService.js`)                   (`transcriptService.js`)
  - Query sanitizer & tokenizer          - Stream reader (`transcript.jsonl`)
  - FTS5 BM25 ranking CTE query          - Hydration from `transcript_full.jsonl`
  - Dynamic snippet generator            - Turn aggregator & tool output linker
  - Fallback LIKE search                 - Artifact & scratch scanner
         │                                          │
         ▼                                          ▼
SQLite Database (`conversations_fts`)   Brain Workspace (`~/.gemini/.../brain/<id>`)
  - Tokenizer: unicode61                 - `.system_generated/logs/transcript.jsonl`
  - Unindexed metadata + indexed body    - `.system_generated/logs/transcript_full.jsonl`
  - Join with `conversation_summaries`   - `*.md`, `*.metadata.json`, `scratch/*`
```

---

## 2. Storage & Schema Anatomy

### 2.1 SQLite FTS5 Virtual Table: `conversations_fts`

From empirical analysis of `~/.gemini/antigravity-cli/conversation_summaries.db`:

```sql
CREATE VIRTUAL TABLE conversations_fts USING fts5(
  conversation_id UNINDEXED,         -- Column 0: Conversation UUID
  chunk_index UNINDEXED,             -- Column 1: -1 for summary, >= 0 for transcript chunks
  chunk_first_step UNINDEXED,        -- Column 2: First turn step in chunk
  chunk_last_step UNINDEXED,         -- Column 3: Last turn step in chunk
  last_modified_time UNINDEXED,      -- Column 4: Timestamp string
  step_count UNINDEXED,              -- Column 5: Total steps
  last_step_created_at UNINDEXED,    -- Column 6: Step timestamp
  archived UNINDEXED,                -- Column 7: Archived flag
  user_step_byte_offsets UNINDEXED,  -- Column 8: Byte offsets in transcript
  agent_step_byte_offsets UNINDEXED, -- Column 9: Byte offsets in transcript
  title,                             -- Column 10: Indexed conversation title
  workspace,                         -- Column 11: Indexed workspace path/slug
  project,                           -- Column 12: Indexed project name
  user_body,                         -- Column 13: Indexed user prompt text
  agent_body,                        -- Column 14: Indexed agent response text
  tokenize = 'unicode61 remove_diacritics 2',
  prefix = '1 2 3'
);
```

#### Chunking Topology

- `chunk_index = -1`: Represents conversation metadata (`title`, `workspace`, `project`).
- `chunk_index >= 0`: Segments of the conversation turns (`user_body`, `agent_body`), spanning step intervals (e.g., steps 0 to 201).
- Because a search term may match across multiple chunks of the same conversation, queries must rank and partition by `conversation_id` so each conversation appears once with its highest-scoring snippet.

### 2.2 Transcript Log Formats: `transcript.jsonl` & `transcript_full.jsonl`

Located at `~/.gemini/antigravity-cli/brain/<conversation_id>/.system_generated/logs/`:

- **Line 1:1 Mapping**: Line $N$ in `transcript.jsonl` corresponds directly to Line $N$ in `transcript_full.jsonl`.
- **Truncation Signal**: When a step in `transcript.jsonl` contains `"truncated_fields": ["content"]` (or `thinking`, `tool_calls`), the complete unabridged payload is retrieved from Line $N$ in `transcript_full.jsonl`.
- **Step Types**:
  - `USER_INPUT`: User prompt (frequently wrapped in `<USER_REQUEST>...</USER_REQUEST>`).
  - `PLANNER_RESPONSE`: Assistant output containing `thinking` trace, `content`, and `tool_calls: [{ name, args }]`.
  - `GENERIC`: Follows `PLANNER_RESPONSE` and contains the execution output of the preceding tool call.
  - `SYSTEM_MESSAGE`: System notifications, subagent completion broadcasts, checkpoints, errors.

### 2.3 Artifacts Storage Topology

Located directly under `~/.gemini/antigravity-cli/brain/<conversation_id>/`:

- **Artifact Files**: `[name].md` (e.g. `implementation_plan.md`, `walkthrough.md`, `report.md`).
- **Metadata Descriptors**: `[name].md.metadata.json` containing:
  ```json
  {
    "summary": "Detailed summary of artifact contents",
    "updatedAt": "2026-10-21T12:35:29.365Z",
    "requestFeedback": true,
    "userFacing": true
  }
  ```
- **Scratch Directory**: `<brain_id>/scratch/` containing scripts (`.js`, `.py`, `.sh`), images (`.png`, `.svg`), or configuration blobs (`.json`, `.css`).

---

## 3. API Contracts & Specifications

### 3.1 `GET /api/search`

Executes full-text search across all conversation turns, titles, workspaces, and user requests.

#### Request Query Parameters

| Parameter  | Type    | Default     | Constraints         | Description                                   |
| ---------- | ------- | ----------- | ------------------- | --------------------------------------------- |
| `q`        | string  | _required_  | Non-empty string    | The search phrase or keywords                 |
| `page`     | integer | `1`         | `≥ 1`               | 1-based page number                           |
| `pageSize` | integer | `20`        | `1 .. 100`          | Max items per page                            |
| `project`  | string  | `undefined` | String              | Filter matching results to a specific project |
| `source`   | string  | `all`       | `all`, `cli`, `ide` | Filter by agent client source                 |

#### Response Schema (HTTP 200 OK)

```json
{
  "data": [
    {
      "conversation_id": "8b7dd1b7-52a2-4874-9401-91e2902c0082",
      "title": "Database User Coordinator Audit",
      "preview": "Database User Coordinator Audit",
      "step_count": 326,
      "last_modified_time": "2026-11-03 10:35:12.130425476+00:00",
      "project_name": "The-Uniques-Portal",
      "project_id": "default-cli-project",
      "source": "cli",
      "rank": -4.444685,
      "snippet": "Audit the db and fine how to make an user <mark>coordinator</mark>. Find all the logic and places that will be..."
    }
  ],
  "pagination": {
    "total": 38,
    "page": 1,
    "pageSize": 20,
    "totalPages": 2,
    "hasMore": true
  },
  "query": "coordinator",
  "executionTimeMs": 9.2
}
```

#### Error Responses

- **HTTP 400 Bad Request** if `q` is missing or whitespace:
  ```json
  {
    "error": {
      "message": "Query parameter 'q' is required and cannot be empty",
      "code": "INVALID_QUERY_PARAMS"
    }
  }
  ```

---

### 3.2 `GET /api/conversations/:id/transcript`

Fetches and structures the event stream for a specific conversation.

#### Request Parameters & Query Options

| Parameter | In    | Type    | Default     | Description                                                                 |
| --------- | ----- | ------- | ----------- | --------------------------------------------------------------------------- |
| `id`      | Path  | string  | _required_  | Conversation UUID                                                           |
| `format`  | Query | string  | `turns`     | `turns` (structured conversational turns) or `raw` (array of raw step logs) |
| `limit`   | Query | integer | `undefined` | Optional limit of turns to return                                           |
| `offset`  | Query | integer | `0`         | Optional turn offset                                                        |

#### Response Schema (HTTP 200 OK - `format=turns`)

```json
{
  "conversation_id": "0212f9b1-a187-45e2-883b-bc89cf639990",
  "total_turns": 59,
  "summary": {
    "user_messages_count": 6,
    "assistant_messages_count": 52,
    "tool_calls_count": 78,
    "total_raw_steps": 767,
    "total_input_tokens": 128450,
    "total_output_tokens": 24920,
    "total_cache_read_tokens": 850200
  },
  "turns": [
    {
      "id": "turn-0",
      "step_index": 0,
      "role": "user",
      "type": "user",
      "timestamp": "2026-10-21T12:15:19Z",
      "content": "<USER_REQUEST>\n/plan You are a senior web developer...",
      "clean_prompt": "/plan You are a senior web developer in charge of making my website faster...",
      "status": "DONE"
    },
    {
      "id": "turn-1",
      "step_index": 1,
      "role": "assistant",
      "type": "assistant",
      "timestamp": "2026-10-21T12:15:19Z",
      "thinking": [
        "Auditing will begin by systematically identifying all frontend data fetching points..."
      ],
      "content": "I am beginning the audit to improve site performance and UX through pagination...",
      "tool_calls": [
        {
          "id": "tc-0",
          "name": "run_command",
          "args": {
            "CommandLine": "ls -la",
            "WaitMsBeforeAsync": 5000,
            "toolSummary": "List repository root files"
          },
          "output": "total 520\ndrwxr-xr-x. 11 jimfleax jimfleax 4096 Oct 19 15:04 .\n...",
          "status": "DONE"
        }
      ],
      "tokens": {
        "input": 23145,
        "output": 590,
        "cache_read": 0
      }
    }
  ]
}
```

#### Error Responses

- **HTTP 404 Not Found** if the conversation or transcript file does not exist:
  ```json
  {
    "error": {
      "message": "Transcript not found for conversation 00000000-0000-0000-0000-000000000000",
      "code": "TRANSCRIPT_NOT_FOUND"
    }
  }
  ```

---

### 3.3 `GET /api/conversations/:id/artifacts`

Scans the conversation brain workspace for generated artifacts, markdown plans, walkthroughs, images, and scratch scripts.

#### Request Parameters & Query Options

| Parameter  | In    | Type   | Default    | Description                                                               |
| ---------- | ----- | ------ | ---------- | ------------------------------------------------------------------------- |
| `id`       | Path  | string | _required_ | Conversation UUID                                                         |
| `category` | Query | string | `all`      | Filter by category: `all`, `plan`, `code`, `scratch`, `image`, `document` |

#### Response Schema (HTTP 200 OK)

```json
{
  "conversation_id": "ca61f9c9-d187-4225-9aeb-b5e34a80844f",
  "total": 14,
  "artifacts": [
    {
      "name": "integrate_specular_button_plan.md",
      "path": "/home/user/.gemini/antigravity-cli/brain/ca61f9c9-d187-4225-9aeb-b5e34a80844f/integrate_specular_button_plan.md",
      "category": "plan",
      "size": 7968,
      "modified_at": "2026-10-11T09:58:20.940Z",
      "extension": "md",
      "metadata": {
        "summary": "Implementation plan for integrating the React Bits SpecularButton component using pure Tailwind CSS...",
        "updatedAt": "2026-10-11T09:58:20.940Z",
        "requestFeedback": true,
        "userFacing": true
      }
    },
    {
      "name": "figma_cover.png",
      "path": "/home/user/.gemini/antigravity-cli/brain/ca61f9c9-d187-4225-9aeb-b5e34a80844f/scratch/figma_cover.png",
      "category": "scratch",
      "size": 174650,
      "modified_at": "2026-10-11T20:16:03.078Z",
      "extension": "png",
      "metadata": null
    }
  ]
}
```

---

## 4. Detailed Component Designs

### 4.1 Search Service (`server/src/services/searchService.js`)

#### Query Sanitization & Prefix Matcher

SQLite FTS5 will throw a syntax exception if user queries contain unclosed quotes, colons, parentheses, asterisks, or FTS keywords (`NOT`, `AND`, `OR`, `NEAR`).
The sanitizer:

1. Strips dangerous punctuation characters: `["'\*\^\:\(\)\{\}\~]`.
2. Splits input on whitespace into clean alphanumeric tokens.
3. Formats tokens into safe quoted string literals or prefix wildcards:
   - For a query like `audit coord`, it produces `"audit" "coord"*`.
4. If sanitization yields zero valid tokens, falls back to empty or wildcard matching.

#### CTE Search Execution

```javascript
export function searchConversations(db, rawQuery, options = {}) {
  const startTime = performance.now();
  const {
    page = 1,
    pageSize = 20,
    project,
    source,
    snippetLength = 20,
  } = options;

  const sanitized = sanitizeFtsQuery(rawQuery);
  if (!sanitized) {
    return {
      data: [],
      pagination: {
        total: 0,
        page: Number(page),
        pageSize: Number(pageSize),
        totalPages: 0,
        hasMore: false,
      },
      query: rawQuery,
      executionTimeMs: 0,
    };
  }

  // Attempt FTS5 CTE query
  try {
    const ftsAvailable = checkFtsTableExists(db);
    if (!ftsAvailable) {
      return searchFallbackLike(db, rawQuery, options, startTime);
    }

    const countSql = `
      SELECT COUNT(DISTINCT f.conversation_id) AS total
      FROM conversations_fts f
      JOIN conversation_summaries cs ON cs.conversation_id = f.conversation_id
      WHERE conversations_fts MATCH ?
      ${project ? "AND (cs.project_id = ? OR cs.workspace_uris LIKE ?)" : ""}
      ${source && source !== "all" ? "AND cs.app_data_dir = ?" : ""}
    `;

    // Construct params for count query
    // ...

    const querySql = `
      WITH matches AS (
        SELECT 
          conversation_id,
          chunk_index,
          bm25(conversations_fts) AS rank,
          snippet(conversations_fts, -1, '<mark>', '</mark>', '...', ?) AS snippet
        FROM conversations_fts
        WHERE conversations_fts MATCH ?
      ),
      ranked AS (
        SELECT 
          conversation_id,
          chunk_index,
          rank,
          snippet,
          ROW_NUMBER() OVER (PARTITION BY conversation_id ORDER BY rank ASC) AS rn
        FROM matches
      )
      SELECT 
        cs.conversation_id,
        cs.title,
        cs.preview,
        cs.step_count,
        cs.last_modified_time,
        cs.project_id,
        cs.workspace_uris,
        cs.app_data_dir,
        r.rank,
        r.snippet
      FROM ranked r
      JOIN conversation_summaries cs ON cs.conversation_id = r.conversation_id
      WHERE r.rn = 1
      ${project ? "AND (cs.project_id = ? OR cs.workspace_uris LIKE ?)" : ""}
      ${source && source !== "all" ? "AND cs.app_data_dir = ?" : ""}
      ORDER BY r.rank ASC
      LIMIT ? OFFSET ?
    `;

    // Execute and return formatted results
  } catch (err) {
    // If FTS query throws (e.g. malformed MATCH or corrupt index), fall back to LIKE search
    return searchFallbackLike(db, rawQuery, options, startTime);
  }
}
```

#### Fallback Search (`searchFallbackLike`)

When FTS5 is missing or fails:

```sql
SELECT
  cs.conversation_id,
  cs.title,
  cs.preview,
  cs.step_count,
  cs.last_modified_time,
  cs.project_id,
  cs.workspace_uris,
  cs.app_data_dir,
  0 AS rank,
  cs.preview AS snippet
FROM conversation_summaries cs
WHERE (cs.title LIKE ? OR cs.preview LIKE ?)
ORDER BY cs.last_modified_time DESC
LIMIT ? OFFSET ?
```

---

### 4.2 Transcript Service (`server/src/services/transcriptService.js`)

#### Path Resolution & Existence Checking

1. Checks if `brain/<id>` exists in `antigravity-cli/brain` or `antigravity/brain`.
2. Locates `.system_generated/logs/transcript.jsonl`.
3. If not found, throws a descriptive `TranscriptNotFoundError` with code `'TRANSCRIPT_NOT_FOUND'`.

#### Stream Parsing & Hydration Strategy

```javascript
export async function getConversationTranscript(conversationId, options = {}) {
  const { format = "turns", limit, offset = 0, rootDir } = options;
  const brainDir = findBrainDir(conversationId, rootDir);
  if (!brainDir) {
    const error = new Error(
      `Transcript not found for conversation ${conversationId}`,
    );
    error.code = "TRANSCRIPT_NOT_FOUND";
    error.status = 404;
    throw error;
  }

  const transcriptPath = path.join(
    brainDir,
    ".system_generated",
    "logs",
    "transcript.jsonl",
  );
  const fullTranscriptPath = path.join(
    brainDir,
    ".system_generated",
    "logs",
    "transcript_full.jsonl",
  );

  if (!fs.existsSync(transcriptPath)) {
    const error = new Error(
      `Transcript file missing for conversation ${conversationId}`,
    );
    error.code = "TRANSCRIPT_NOT_FOUND";
    error.status = 404;
    throw error;
  }

  // Check if companion full file exists
  const hasFull = fs.existsSync(fullTranscriptPath);
  let fullLines = null;
  // If file exists, read lines or create companion stream
  if (hasFull) {
    fullLines = fs.readFileSync(fullTranscriptPath, "utf8").split("\n");
  }

  const rawSteps = [];
  const fileStream = fs.createReadStream(transcriptPath);
  const rl = readline.createInterface({
    input: fileStream,
    crlfDelay: Infinity,
  });

  let lineIdx = 0;
  for await (const line of rl) {
    if (!line.trim()) continue;
    let stepObj;
    try {
      stepObj = JSON.parse(line);
    } catch {
      continue;
    }

    // Hydration check
    if (
      stepObj.truncated_fields &&
      Array.isArray(stepObj.truncated_fields) &&
      fullLines &&
      fullLines[lineIdx]
    ) {
      try {
        const fullObj = JSON.parse(fullLines[lineIdx]);
        for (const field of stepObj.truncated_fields) {
          if (fullObj[field] !== undefined) {
            stepObj[field] = fullObj[field];
          }
        }
        delete stepObj.truncated_fields;
      } catch {
        // preserve compact field if full JSON line parsing fails
      }
    }

    rawSteps.push(stepObj);
    lineIdx++;
  }

  if (format === "raw") {
    return {
      conversation_id: conversationId,
      total_steps: rawSteps.length,
      steps: limit
        ? rawSteps.slice(offset, offset + limit)
        : rawSteps.slice(offset),
    };
  }

  // Structure turns
  return structureTurns(conversationId, rawSteps, { limit, offset });
}
```

#### Turn Aggregation & Tool Correlation

Steps are aggregated into logical conversational turns:

1. `USER_INPUT`:
   - Emits a `{ role: 'user', type: 'user', content, clean_prompt }` turn.
   - Strips `<USER_REQUEST>` tags for `clean_prompt`.
2. `PLANNER_RESPONSE`:
   - Emits or appends to current assistant turn.
   - Collects `thinking` reasoning blocks.
   - Appends text `content`.
   - Accumulates token metrics (`input_tokens`, `output_tokens`, `cache_read_tokens`).
   - For every tool call in `tool_calls`:
     - Checks subsequent steps for a `GENERIC` step to associate tool output content.
     - Stores `{ name, args, output, status }`.
3. `SYSTEM_MESSAGE`:
   - Emits `{ role: 'system', type: 'system', content }`.

---

### 4.3 Artifacts Scanner (`server/src/services/artifactService.js`)

```javascript
export function getConversationArtifacts(conversationId, options = {}) {
  const { category = "all", rootDir } = options;
  const brainDir = findBrainDir(conversationId, rootDir);
  if (!brainDir) {
    const error = new Error(
      `Brain directory not found for conversation ${conversationId}`,
    );
    error.code = "CONVERSATION_NOT_FOUND";
    error.status = 404;
    throw error;
  }

  const entries = fs.readdirSync(brainDir, { withFileTypes: true });
  const artifacts = [];

  for (const ent of entries) {
    if (ent.name.startsWith(".")) continue; // ignore .system_generated, .user_uploaded, etc.

    if (ent.isDirectory() && ent.name === "scratch") {
      const scratchDir = path.join(brainDir, "scratch");
      if (fs.existsSync(scratchDir)) {
        const scratchFiles = fs.readdirSync(scratchDir, {
          withFileTypes: true,
        });
        for (const sf of scratchFiles) {
          if (sf.isFile() && !sf.name.startsWith(".")) {
            const filePath = path.join(scratchDir, sf.name);
            const stat = fs.statSync(filePath);
            artifacts.push({
              name: sf.name,
              path: filePath,
              category: "scratch",
              size: stat.size,
              modified_at: stat.mtime.toISOString(),
              extension: path.extname(sf.name).replace(".", "").toLowerCase(),
              metadata: null,
            });
          }
        }
      }
      continue;
    }

    if (ent.isFile()) {
      if (ent.name.endsWith(".metadata.json")) continue; // parsed alongside primary file

      const filePath = path.join(brainDir, ent.name);
      const stat = fs.statSync(filePath);
      const metaPath = path.join(brainDir, `${ent.name}.metadata.json`);
      let metadata = null;
      if (fs.existsSync(metaPath)) {
        try {
          metadata = JSON.parse(fs.readFileSync(metaPath, "utf8"));
        } catch {
          // ignore corrupted metadata
        }
      }

      const ext = path.extname(ent.name).replace(".", "").toLowerCase();
      let fileCategory = "document";
      if (["png", "jpg", "jpeg", "gif", "svg", "webp"].includes(ext)) {
        fileCategory = "image";
      } else if (
        ent.name.includes("plan") ||
        ent.name.includes("walkthrough")
      ) {
        fileCategory = "plan";
      } else if (
        ["js", "ts", "jsx", "tsx", "py", "sh", "json", "css", "html"].includes(
          ext,
        )
      ) {
        fileCategory = "code";
      }

      artifacts.push({
        name: ent.name,
        path: filePath,
        category: fileCategory,
        size: stat.size,
        modified_at: stat.mtime.toISOString(),
        extension: ext,
        metadata,
      });
    }
  }

  const filtered =
    category === "all"
      ? artifacts
      : artifacts.filter((a) => a.category === category);

  return {
    conversation_id: conversationId,
    total: filtered.length,
    artifacts: filtered,
  };
}
```

---

## 5. Controllers & Routes Design

### 5.1 Route Mapping (`server/src/routes/api.js`)

```javascript
import { searchConversations } from "../controllers/searchController.js";
import {
  getTranscript,
  getArtifacts,
} from "../controllers/transcriptController.js";

// Search endpoint
router.get("/search", searchConversations);

// Transcript & Artifacts endpoints
router.get("/conversations/:id/transcript", getTranscript);
router.get("/conversations/:id/artifacts", getArtifacts);
```

### 5.2 Search Controller (`server/src/controllers/searchController.js`)

- Validates query param `q`.
- Validates `page` and `pageSize`.
- Dispatches to `searchConversations(db, q, options)`.
- Handles timing and error formatting.

### 5.3 Transcript Controller (`server/src/controllers/transcriptController.js`)

- Validates UUID format of `:id`.
- Validates query options `format`, `limit`, `offset`, `category`.
- Calls `transcriptService.getConversationTranscript(id, options)` and `artifactService.getConversationArtifacts(id, options)`.
- Catches `TRANSCRIPT_NOT_FOUND` / `CONVERSATION_NOT_FOUND` errors and renders HTTP 404 JSON response.

---

## 6. Step-by-Step TDD Implementation Plan

### Task 3.1: Full-Text Search Engine & Unit Tests

- **Target File**: `server/src/services/searchService.js`
- **Test File**: `server/tests/search.test.js`
- **Seams**:
  - `sanitizeFtsQuery(query)`: Pure string function returning safe FTS token query.
  - `searchConversations(db, query, options)`: Queries FTS table or falls back to LIKE.
  - `searchFallbackLike(db, query, options, startTime)`: LIKE query on `conversation_summaries`.
- **Failing Tests to Write First**:
  1. `sanitizeFtsQuery`: Cleans unsafe characters (`"`, `:`, `*`, `()`, `-`) and wraps tokens in quotes.
  2. `searchConversations`: Returns empty result when `q` is blank without running query.
  3. `searchConversations`: Executes CTE query on in-memory SQLite table containing `conversations_fts` and returns matches ordered by BM25 rank ascending.
  4. `searchConversations`: Generates `<mark>` tags around matched tokens in snippets.
  5. `searchConversations`: Groups matches by `conversation_id` so duplicate chunk hits return single conversation with best rank.
  6. `searchConversations`: Applies `pageSize` and `page` pagination correctly.
  7. `searchConversations`: Gracefully falls back to `conversation_summaries` when `conversations_fts` is missing or invalid.
- **Verification**: `npm test server/tests/search.test.js` passes 100%.

### Task 3.2: Transcript Streaming Engine & Unit Tests

- **Target File**: `server/src/services/transcriptService.js`
- **Test File**: `server/tests/transcript.test.js`
- **Seams**:
  - `getConversationTranscript(conversationId, options)`: Main streaming & turns assembler.
  - `structureTurns(conversationId, rawSteps, options)`: Aggregates raw step objects into turns.
  - `cleanUserPrompt(content)`: Extracts text from `<USER_REQUEST>` block.
- **Failing Tests to Write First**:
  1. `getConversationTranscript`: Throws HTTP 404 / `TRANSCRIPT_NOT_FOUND` when brain directory does not exist.
  2. `getConversationTranscript`: Streams and parses valid JSONL file line-by-line.
  3. `getConversationTranscript`: Hydrates `truncated_fields` using matching line from companion `transcript_full.jsonl`.
  4. `getConversationTranscript`: Preserves truncated field gracefully if companion full file is absent.
  5. `structureTurns`: Converts raw step 0 `USER_INPUT` into typed `user` turn with cleaned prompt.
  6. `structureTurns`: Collects `thinking` traces and merges assistant messages into typed `assistant` turn.
  7. `structureTurns`: Links `tool_calls` in step $N$ with tool output in subsequent `GENERIC` step $N+1$.
  8. `structureTurns`: Calculates aggregate tokens (`input`, `output`, `cache_read`) and summary counts.
  9. `getConversationTranscript`: Returns raw steps when `format=raw` query parameter is supplied.
- **Verification**: `npm test server/tests/transcript.test.js` passes 100%.

### Task 3.3: Artifacts Scanner & Unit Tests

- **Target File**: `server/src/services/artifactService.js` (or within `transcriptService.js`)
- **Test File**: `server/tests/transcript.test.js` (or `server/tests/artifacts.test.js`)
- **Seams**:
  - `getConversationArtifacts(conversationId, options)`: Scans brain dir and scratch dir.
- **Failing Tests to Write First**:
  1. `getConversationArtifacts`: Throws 404 when brain directory is missing.
  2. `getConversationArtifacts`: Scans `.md` plan files and attaches matching `.metadata.json` attributes.
  3. `getConversationArtifacts`: Discovers files located in `scratch/` subfolder with category `scratch`.
  4. `getConversationArtifacts`: Correctly categorizes files by extension (`plan`, `image`, `code`, `document`).
  5. `getConversationArtifacts`: Filters results by `category` option (`?category=plan`).
- **Verification**: All artifact scanner tests pass.

### Task 3.4: REST API Controllers & Endpoints

- **Target Files**:
  - `server/src/controllers/searchController.js`
  - `server/src/controllers/transcriptController.js`
  - `server/src/routes/api.js`
- **Failing Tests to Write First**:
  1. `GET /api/search`: Returns 400 when `q` is missing or empty.
  2. `GET /api/search?q=test`: Returns 200 with schema `{ data, pagination, query, executionTimeMs }`.
  3. `GET /api/conversations/:id/transcript`: Returns 200 with `{ total_turns, summary, turns }`.
  4. `GET /api/conversations/:id/transcript`: Returns 404 for nonexistent conversation.
  5. `GET /api/conversations/:id/artifacts`: Returns 200 with `{ conversation_id, total, artifacts }`.
- **Verification**: All Supertest endpoint tests pass.

### Task 3.5: Live Integration Tests & Performance Verification

- **Target File**: `server/tests/phase3.integration.test.js`
- **Verifications against Real ~/.gemini Storage**:
  1. `GET /api/search?q=coordinator`: Executes in < 50ms against live 1,460+ sessions in `conversation_summaries.db`, returns ranked results with `<mark>` snippets.
  2. `GET /api/conversations/:id/transcript`: Fetches real multi-turn session (e.g. `0212f9b1-a187-45e2-883b-bc89cf639990`), verifies turn structuring and hydration of truncated steps.
  3. `GET /api/conversations/:id/artifacts`: Fetches real session artifacts (e.g. `ca61f9c9-d187-4225-9aeb-b5e34a80844f`), verifies markdown plan metadata and scratch files.
- **Verification**: `npm test` runs all suites with zero failures.

---

## 7. Verification Criteria & Test Matrix

| Test Suite                                | Purpose                                                                                         | Target Criteria                                                                      |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `server/tests/search.test.js`             | Unit test search service, query sanitizer, CTE ranking, snippet generation, and fallback        | 100% pass, covers empty query, quotes, syntax errors, pagination                     |
| `server/tests/transcript.test.js`         | Unit test JSONL streaming parser, hydration from full log, turn structure, tool link, artifacts | 100% pass, covers missing file, hydration, tool outputs, scratch scan                |
| `server/tests/phase3.integration.test.js` | Live Supertest integration test on real `~/.gemini` data                                        | Search execution < 50ms, live transcript turns structured, live artifacts discovered |
| Full Regression Suite (`npm test`)        | Verify all Phase 1, Phase 2, and Phase 3 suites pass simultaneously                             | 75+ tests passing across 13 suites, 0 regressions                                    |
