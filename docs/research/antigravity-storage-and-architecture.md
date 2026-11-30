# Antigravity Conversations Storage & Architecture Research

## 1. Overview

Google Antigravity stores runtime agent states, conversation trajectories, full-text search indexes, lock files, and session artifacts under reserved locations in the user's home directory (`~/.gemini`).

This research document details the storage anatomy, database schemas, and protocols required to build an independent, reliable Conversation Manager across all projects and workspaces.

---

## 2. Directory Layout & Storage Topology

```
~/.gemini/
├── projects.json                      # Map of filesystem paths to project slugs
├── antigravity-cli/                   # CLI agent storage root (used by `agy`)
│   ├── conversation_summaries.db      # Central SQLite index with FTS5 virtual tables
│   ├── conversation_summaries.db-wal  # SQLite Write-Ahead Log
│   ├── conversation_summaries.db-shm  # SQLite Shared Memory
│   ├── conversations/                 # Individual binary conversation trajectories
│   │   └── <conversation_id>.db       # Steps, trajectory metadata blobs, permissions
│   ├── brain/                         # Conversation workspace & execution logs
│   │   └── <conversation_id>/
│   │       ├── .system_generated/
│   │       │   └── logs/
│   │       │       ├── transcript.jsonl      # Compact turn-by-turn event stream
│   │       │       ├── transcript_full.jsonl # Complete un-truncated turn payloads
│   │       │       └── chunks/               # Chunked transcript segments
│   │       ├── scratch/               # Ephemeral scratch scripts
│   │       └── .user_uploaded/        # Files provided by user
│   ├── annotations/                   # User-assigned metadata & custom titles
│   │   └── <conversation_id>.pbtxt    # Protobuf text format (e.g. `title: "..."`)
│   └── presence/                      # Active process lock files
│       └── <conversation_id>.lock     # Zero-byte lock file indicating live session
└── antigravity/                       # GUI IDE agent storage root
    ├── conversations/                 # Trajectory databases from IDE sessions
    ├── brain/                         # IDE brain workspaces and transcripts
    └── annotations/                   # IDE annotation files
```

---

## 3. SQLite Database Anatomy: `conversation_summaries.db`

The database contains over 1,460 indexed conversations across both CLI and IDE modalities.

### 3.1 Primary Table: `conversation_summaries`

| Column                    | Type      | Description                                 |
| ------------------------- | --------- | ------------------------------------------- |
| `conversation_id`         | TEXT (PK) | UUID identifying the conversation.          |
| `title`                   | TEXT      | Auto-generated or annotated title.          |
| `preview`                 | TEXT      | Snippet of the initial user request.        |
| `step_count`              | INTEGER   | Total step/turn count in trajectory.        |
| `last_modified_time`      | DATETIME  | ISO 8601 timestamp of last activity.        |
| `workspace_uris`          | TEXT      | JSON array of `file:///` URIs.              |
| `status`                  | TEXT      | Status string.                              |
| `project_id`              | TEXT      | Project slug (e.g., `default-cli-project`). |
| `agent_name`              | TEXT      | Name of assigned agent.                     |
| `parent_conversation_id`  | TEXT      | Parent UUID if forked or subagent.          |
| `nesting_depth`           | INTEGER   | 0 for root, ≥1 for subagents.               |
| `battle_id`               | TEXT      | Identifier if spawned during battle mode.   |
| `winning_conversation_id` | TEXT      | Winning branch in competitive evaluations.  |
| `killed`                  | BOOLEAN   | Whether session was terminated.             |
| `last_user_input_time`    | DATETIME  | Timestamp of last user prompt.              |
| `app_data_dir`            | TEXT      | `"antigravity-cli"` or `"antigravity"`.     |

### 3.2 Full-Text Search: `conversations_fts`

An SQLite `fts5` virtual table indexing:

- `conversation_id`
- `title`
- `workspace`
- `project`
- `user_body`
- `agent_body`

Supports near-instant query matching via `conversations_fts MATCH ?`.

### 3.3 Trajectory Hierarchy: `conversation_parents`

Maps child conversations to parent conversation IDs for tree rendering:

- `conversation_id` (TEXT PK)
- `parent_id` (TEXT)

---

## 4. Transcript JSONL Stream Format

Located at `brain/<id>/.system_generated/logs/transcript.jsonl`.
Each line is a valid JSON document with the following schema:

- `step_index` (int): Sequential turn index.
- `source` (string): `"USER_EXPLICIT"`, `"MODEL"`, or `"SYSTEM"`.
- `type` (string): `"USER_INPUT"`, `"PLANNER_RESPONSE"`.
- `status` (string): `"DONE"`, `"ERROR"`.
- `created_at` (ISO timestamp): Timestamp of step.
- `content` (string): Markdown content of the message or prompt.
- `thinking` (string): Hidden chain-of-thought / reasoning traces.
- `tool_calls` (array): Tool name and parameter objects invoked during turn.
- `truncated_fields` (array): When present, indicates fields truncated in `transcript.jsonl` which can be fetched from `transcript_full.jsonl`.

---

## 5. Operations & Integrations

### 5.1 Reopening / Resuming Sessions

- **CLI Mode**: `agy --conversation <conversation_id>` resumes the exact context in the terminal.
- **Recent Session**: `agy --continue` / `agy -c`.
- **Deep Links**: `conversation://<conversation_id>`.

### 5.2 Safe Deletion & Cascade Purge

Removing a conversation must synchronize both SQLite tables and the filesystem to avoid orphaned entries:

1. Delete from `conversation_summaries WHERE conversation_id = ?`
2. Delete from `conversations_fts WHERE conversation_id = ?`
3. Delete from `conversation_parents WHERE conversation_id = ?`
4. Remove `conversations/<conversation_id>.db`
5. Recursively remove `brain/<conversation_id>/`
6. Remove `annotations/<conversation_id>.pbtxt` (if present)
7. Remove `presence/<conversation_id>.lock` (if present)
