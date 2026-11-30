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

    CREATE VIRTUAL TABLE IF NOT EXISTS conversations_fts USING fts5(
      conversation_id UNINDEXED,
      chunk_index UNINDEXED,
      chunk_first_step UNINDEXED,
      chunk_last_step UNINDEXED,
      last_modified_time UNINDEXED,
      step_count UNINDEXED,
      last_step_created_at UNINDEXED,
      archived UNINDEXED,
      user_step_byte_offsets UNINDEXED,
      agent_step_byte_offsets UNINDEXED,
      title,
      workspace,
      project,
      user_body,
      agent_body,
      tokenize = 'unicode61 remove_diacritics 2',
      prefix = '1 2 3'
    );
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

  db.prepare(
    "INSERT INTO conversation_parents (conversation_id, parent_id) VALUES (?, ?)",
  ).run("conv-child-1a", "conv-root-1");

  const insertFts = db.prepare(`
    INSERT INTO conversations_fts (
      conversation_id, chunk_index, title, workspace, project, user_body, agent_body
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  insertFts.run(
    "conv-root-1",
    -1,
    "Fix auth middleware bug",
    "/home/user/projects/EmitDocs",
    "proj-emitdocs",
    "Check JWT token expiry in auth middleware",
    "Verified token",
  );
  insertFts.run(
    "conv-child-1a",
    -1,
    "Subagent unit tests",
    "/home/user/.gemini/antigravity-cli/worktrees/subagent-tests",
    "proj-emitdocs",
    "Write vitest tests for auth middleware",
    "Tests written",
  );
  insertFts.run(
    "conv-root-2",
    -1,
    "Build landing page",
    "/home/user/projects/Nexus",
    "proj-nexus",
    "Create modern React landing page with Tailwind",
    "Landing page built",
  );
  insertFts.run(
    "conv-root-3",
    -1,
    "Obsolete experiment",
    "/home/user/projects/EmitDocs",
    "proj-emitdocs",
    "Run benchmark tests on parser",
    "Benchmark complete",
  );

  return db;
}
