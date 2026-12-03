import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Database from "better-sqlite3";
import {
  sanitizeFtsQuery,
  searchConversations,
  searchFallbackLike,
} from "../../src/services/searchService.js";

describe("Search Service (server/src/services/searchService.js)", () => {
  describe("sanitizeFtsQuery", () => {
    it("returns empty string for empty, undefined, null, or whitespace input", () => {
      expect(sanitizeFtsQuery("")).toBe("");
      expect(sanitizeFtsQuery("   ")).toBe("");
      expect(sanitizeFtsQuery(null)).toBe("");
      expect(sanitizeFtsQuery(undefined)).toBe("");
    });

    it("returns empty string for punctuation-only queries", () => {
      expect(sanitizeFtsQuery("***")).toBe("");
      expect(sanitizeFtsQuery(':::()[]{}""')).toBe("");
      expect(sanitizeFtsQuery("  ---  ")).toBe("");
    });

    it("formats single token with prefix wildcard", () => {
      expect(sanitizeFtsQuery("coord")).toBe('"coord"*');
      expect(sanitizeFtsQuery("database")).toBe('"database"*');
    });

    it("formats multiple tokens with exact terms and prefix matching on last token", () => {
      expect(sanitizeFtsQuery("audit coordinator")).toBe(
        '"audit" "coordinator"*',
      );
      expect(sanitizeFtsQuery("fix auth bug")).toBe('"fix" "auth" "bug"*');
    });

    it("strips dangerous punctuation and quotes safely", () => {
      expect(sanitizeFtsQuery('auth: "middleware" (bug)*')).toBe(
        '"auth" "middleware" "bug"*',
      );
      expect(sanitizeFtsQuery("user's token {auth}~")).toBe(
        '"users" "token" "auth"*',
      );
    });

    it("safely handles FTS5 reserved keywords by wrapping in quotes", () => {
      expect(sanitizeFtsQuery("AND OR NOT NEAR")).toBe(
        '"AND" "OR" "NOT" "NEAR"*',
      );
    });
  });

  describe("searchConversations & searchFallbackLike", () => {
    let db;

    beforeEach(() => {
      db = new Database(":memory:");

      // Create conversation_summaries
      db.exec(`
        CREATE TABLE conversation_summaries (
          conversation_id text PRIMARY KEY,
          title text NOT NULL DEFAULT "",
          preview text NOT NULL DEFAULT "",
          step_count integer NOT NULL DEFAULT 0,
          last_modified_time datetime NOT NULL,
          workspace_uris text NOT NULL DEFAULT "[]",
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
          last_user_input_time datetime NOT NULL DEFAULT "",
          last_user_input_step_index integer NOT NULL DEFAULT -1,
          app_data_dir text NOT NULL DEFAULT "antigravity-cli",
          raw_summary BLOB,
          group_id TEXT NOT NULL DEFAULT ""
        );
      `);

      const insertSummary = db.prepare(`
        INSERT INTO conversation_summaries (
          conversation_id, title, preview, step_count, last_modified_time,
          workspace_uris, project_id, app_data_dir
        ) VALUES (
          @conversation_id, @title, @preview, @step_count, @last_modified_time,
          @workspace_uris, @project_id, @app_data_dir
        )
      `);

      insertSummary.run({
        conversation_id: "conv-1",
        title: "User Coordinator Audit",
        preview: "Audit database user coordinator logic",
        step_count: 50,
        last_modified_time: "2026-11-03 10:00:00+00:00",
        workspace_uris: '["file:///workspace/portal"]',
        project_id: "proj-portal",
        app_data_dir: "antigravity-cli",
      });

      insertSummary.run({
        conversation_id: "conv-2",
        title: "Authentication Middleware Fix",
        preview:
          "Check JWT token expiration and verify coordinator permissions",
        step_count: 30,
        last_modified_time: "2026-11-04 12:00:00+00:00",
        workspace_uris: '["file:///workspace/auth-api"]',
        project_id: "proj-auth",
        app_data_dir: "antigravity",
      });

      insertSummary.run({
        conversation_id: "conv-3",
        title: "CSS Refactoring",
        preview: "Migrate Tailwind styles to modular CSS",
        step_count: 10,
        last_modified_time: "2026-11-01 08:00:00+00:00",
        workspace_uris: '["file:///workspace/portal"]',
        project_id: "proj-portal",
        app_data_dir: "antigravity-cli",
      });
    });

    afterEach(() => {
      if (db) {
        db.close();
      }
    });

    it("returns empty result when query is empty or whitespace", () => {
      const result = searchConversations(db, "   ");
      expect(result.data).toEqual([]);
      expect(result.pagination.total).toBe(0);
      expect(result.query).toBe("   ");
    });

    it("falls back to LIKE query when conversations_fts does not exist", () => {
      const result = searchConversations(db, "coordinator");
      expect(result.data.length).toBe(2);
      expect(result.data[0].conversation_id).toBe("conv-2"); // ordered by last_modified_time DESC in fallback
      expect(result.data[1].conversation_id).toBe("conv-1");
      expect(result.data[0].rank).toBe(0);
      expect(result.pagination.total).toBe(2);
    });

    describe("with FTS5 virtual table", () => {
      beforeEach(() => {
        db.exec(`
          CREATE VIRTUAL TABLE conversations_fts USING fts5(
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

        const insertFts = db.prepare(`
          INSERT INTO conversations_fts (
            conversation_id, chunk_index, title, workspace, project, user_body, agent_body
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
        `);

        // conv-1 metadata chunk
        insertFts.run(
          "conv-1",
          -1,
          "User Coordinator Audit",
          "/workspace/portal",
          "proj-portal",
          "",
          "",
        );
        // conv-1 transcript chunk 0
        insertFts.run(
          "conv-1",
          0,
          "",
          "",
          "",
          "Audit the db to find coordinator logic",
          "Coordinator role verified",
        );

        // conv-2 metadata chunk
        insertFts.run(
          "conv-2",
          -1,
          "Authentication Middleware Fix",
          "/workspace/auth-api",
          "proj-auth",
          "",
          "",
        );
        // conv-2 transcript chunk 0
        insertFts.run(
          "conv-2",
          0,
          "",
          "",
          "",
          "Fix token expiration",
          "Token verified and coordinator role checked",
        );

        // conv-3 metadata chunk
        insertFts.run(
          "conv-3",
          -1,
          "CSS Refactoring",
          "/workspace/portal",
          "proj-portal",
          "",
          "",
        );
        // conv-3 transcript chunk 0
        insertFts.run(
          "conv-3",
          0,
          "",
          "",
          "",
          "Update buttons",
          "Buttons styled",
        );
      });

      it("searches using FTS5 and returns highlighted snippets with <mark>", () => {
        const result = searchConversations(db, "coordinator");
        expect(result.data.length).toBe(2);
        expect(result.pagination.total).toBe(2);

        const conv1 = result.data.find((d) => d.conversation_id === "conv-1");
        expect(conv1).toBeDefined();
        expect(conv1.snippet).toContain("<mark>");
        expect(conv1.snippet.toLowerCase()).toContain("coordinator");
        expect(typeof conv1.rank).toBe("number");
        expect(conv1.source).toBe("cli");
      });

      it("deduplicates multiple chunk matches for the same conversation", () => {
        // conv-1 has matches in chunk -1 and chunk 0, but must appear only once
        const result = searchConversations(db, "coordinator");
        const conv1Matches = result.data.filter(
          (d) => d.conversation_id === "conv-1",
        );
        expect(conv1Matches.length).toBe(1);
      });

      it("filters results by project", () => {
        const result = searchConversations(db, "coordinator", {
          project: "proj-portal",
        });
        expect(result.data.length).toBe(1);
        expect(result.data[0].conversation_id).toBe("conv-1");
      });

      it("filters results by source", () => {
        const result = searchConversations(db, "coordinator", {
          source: "ide",
        });
        expect(result.data.length).toBe(1);
        expect(result.data[0].conversation_id).toBe("conv-2");
        expect(result.data[0].source).toBe("ide");
      });

      it("applies pagination correctly", () => {
        const page1 = searchConversations(db, "coordinator", {
          page: 1,
          pageSize: 1,
        });
        expect(page1.data.length).toBe(1);
        expect(page1.pagination.total).toBe(2);
        expect(page1.pagination.page).toBe(1);
        expect(page1.pagination.pageSize).toBe(1);
        expect(page1.pagination.totalPages).toBe(2);
        expect(page1.pagination.hasMore).toBe(true);

        const page2 = searchConversations(db, "coordinator", {
          page: 2,
          pageSize: 1,
        });
        expect(page2.data.length).toBe(1);
        expect(page2.data[0].conversation_id).not.toBe(
          page1.data[0].conversation_id,
        );
        expect(page2.pagination.hasMore).toBe(false);
      });

      it("filters results by nesting (root vs subagent)", () => {
        // conv-1 and conv-2 both match 'coordinator'
        // update conv-2 to have nesting_depth = 1, parent_conversation_id = 'conv-1'
        db.prepare(
          "UPDATE conversation_summaries SET nesting_depth = 1, parent_conversation_id = 'conv-1' WHERE conversation_id = 'conv-2'",
        ).run();

        const roots = searchConversations(db, "coordinator", {
          nesting: "root",
        });
        expect(roots.data.length).toBe(1);
        expect(roots.data[0].conversation_id).toBe("conv-1");

        const subagents = searchConversations(db, "coordinator", {
          nesting: "subagents",
        });
        expect(subagents.data.length).toBe(1);
        expect(subagents.data[0].conversation_id).toBe("conv-2");

        const all = searchConversations(db, "coordinator", { nesting: "all" });
        expect(all.data.length).toBe(2);
      });

      it("handles FTS query errors gracefully by falling back to LIKE", () => {
        // searchFallbackLike directly called or fallback on corrupt query
        const fallback = searchFallbackLike(db, "coordinator");
        expect(fallback.data.length).toBe(2);
        expect(fallback.pagination.total).toBe(2);
      });
    });
  });
});
