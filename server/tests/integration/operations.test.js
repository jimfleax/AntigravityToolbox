import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createTestDb } from "../helpers/testDb.js";
import {
  generateResumeCommand,
  generateDeepLink,
  getConversationDetails,
  formatMarkdownExport,
  formatJsonExport,
  exportConversation,
  deleteConversation,
  launchTerminalSession,
  openDirectoryInTerminal,
  isConversationLocked,
} from "../../src/services/operationsService.js";

describe("Operations Service (server/src/services/operationsService.js)", () => {
  let db;
  let tempDir;

  beforeEach(() => {
    db = createTestDb();
    tempDir = path.join(
      os.tmpdir(),
      `agy-ops-test-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    );
    fs.mkdirSync(tempDir, { recursive: true });
  });

  afterEach(() => {
    if (db && db.close) {
      try {
        db.close();
      } catch {}
    }
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe("Resume Command & Deep Link Generation", () => {
    it("generates correct CLI resume command", () => {
      expect(generateResumeCommand("conv-abc-123")).toBe(
        "agy --conversation conv-abc-123",
      );
    });

    it("generates correct deep link URI", () => {
      expect(generateDeepLink("conv-abc-123")).toBe(
        "conversation://conv-abc-123",
      );
    });
  });

  describe("getConversationDetails", () => {
    it("returns full conversation details with operational links", () => {
      const details = getConversationDetails(db, "conv-root-1", {
        presenceLocks: new Set(["conv-root-1"]),
      });
      expect(details).toBeDefined();
      expect(details.conversation_id).toBe("conv-root-1");
      expect(details.title).toBe("Fix auth middleware bug");
      expect(details.has_presence_lock).toBe(true);
      expect(details.child_count).toBe(1);
      expect(details.operations).toEqual({
        resume_command: "agy --conversation conv-root-1",
        deep_link: "conversation://conv-root-1",
        export_urls: {
          markdown: "/api/conversations/conv-root-1/export?format=markdown",
          json: "/api/conversations/conv-root-1/export?format=json",
        },
      });
    });

    it("returns null when conversation is not found", () => {
      const details = getConversationDetails(db, "unknown-conv-id");
      expect(details).toBeNull();
    });

    it("rejects invalid conversationId with 400 INVALID_CONVERSATION_ID", () => {
      expect(() => getConversationDetails(db, "../../evil")).toThrow();
      try {
        getConversationDetails(db, "../../evil");
      } catch (err) {
        expect(err.status).toBe(400);
        expect(err.code).toBe("INVALID_CONVERSATION_ID");
      }
    });
  });

  describe("Transcript Turn Parsing & Export Formatters", () => {
    const sampleMetadata = {
      conversation_id: "test-conv-1",
      title: "Fix Auth Bug",
      preview: "Check JWT token expiry",
      step_count: 2,
      last_modified_time: "2026-11-12 18:00:00+00:00",
      workspace_path: "/projects/my-app",
      project_name: "my-app",
      project_id: "proj-1",
      source: "cli",
      operations: {
        resume_command: "agy --conversation test-conv-1",
        deep_link: "conversation://test-conv-1",
      },
    };

    const sampleTurns = [
      {
        id: "turn-0",
        step_index: 0,
        role: "user",
        created_at: "2026-11-12T17:55:00Z",
        timestamp: "2026-11-12T17:55:00Z",
        clean_prompt: "Please check auth token expiry",
        content:
          "<USER_REQUEST>\nPlease check auth token expiry\n</USER_REQUEST>",
      },
      {
        id: "turn-1",
        step_index: 1,
        role: "assistant",
        created_at: "2026-11-12T17:56:00Z",
        timestamp: "2026-11-12T17:56:00Z",
        thinking: [
          "Analyzing token validator...",
          "Found edge case in expiry.",
        ],
        content: "I have analyzed the token validator and identified the bug.",
        tool_calls: [
          {
            name: "run_command",
            args: { CommandLine: "npm test" },
            output: "PASS auth.test.js",
          },
        ],
      },
    ];

    it("formatMarkdownExport formats valid Markdown with metadata, turns, collapsible thinking, and tool calls", () => {
      const md = formatMarkdownExport(sampleMetadata, sampleTurns);
      expect(md).toContain("# Fix Auth Bug");
      expect(md).toContain("**Conversation ID:** `test-conv-1`");
      expect(md).toContain(
        "**Resume Command:** `agy --conversation test-conv-1`",
      );
      expect(md).toContain("### Turn 1 • User");
      expect(md).toContain("Please check auth token expiry");
      expect(md).toContain("### Turn 2 • Assistant");
      expect(md).toContain("<details>");
      expect(md).toContain("<summary>Thinking Process</summary>");
      expect(md).toContain("Analyzing token validator...");
      expect(md).toContain("#### Tool Calls:");
      expect(md).toContain("**`run_command`**");
      expect(md).toContain('"CommandLine": "npm test"');
    });

    it("formatMarkdownExport respects includeThinking: false and includeToolCalls: false", () => {
      const md = formatMarkdownExport(sampleMetadata, sampleTurns, {
        includeThinking: false,
        includeToolCalls: false,
      });
      expect(md).not.toContain("Thinking Process");
      expect(md).not.toContain("#### Tool Calls:");
      expect(md).toContain("I have analyzed the token validator");
    });

    it("formatJsonExport formats valid versioned JSON matching export schema", () => {
      const json = formatJsonExport(sampleMetadata, sampleTurns);
      expect(json.version).toBe("1.0");
      expect(json.metadata.conversation_id).toBe("test-conv-1");
      expect(json.metadata.resume_command).toBe(
        "agy --conversation test-conv-1",
      );
      expect(json.turns).toHaveLength(2);
      expect(json.turns[0].role).toBe("user");
      expect(json.turns[0].content).toBe("Please check auth token expiry");
      expect(json.turns[1].role).toBe("assistant");
      expect(json.turns[1].thinking).toContain("Analyzing token validator...");
      expect(json.turns[1].tool_calls).toHaveLength(1);
      expect(json.turns[1].tool_calls[0].name).toBe("run_command");
    });

    it("formatJsonExport respects includeThinking: false and includeToolCalls: false", () => {
      const json = formatJsonExport(sampleMetadata, sampleTurns, {
        includeThinking: false,
        includeToolCalls: false,
      });
      expect(json.turns[1].thinking).toBeUndefined();
      expect(json.turns[1].tool_calls).toBeUndefined();
    });
  });

  describe("parseTranscriptTurns & exportConversation", () => {
    it("throws TRANSCRIPT_NOT_FOUND when transcript files do not exist", async () => {
      await expect(
        exportConversation(db, "conv-root-1", "markdown", {
          rootDir: tempDir,
        }),
      ).rejects.toThrow();
    });

    it("exports conversation as markdown when transcript exists", async () => {
      const brainDir = path.join(
        tempDir,
        "antigravity-cli",
        "brain",
        "conv-root-1",
        ".system_generated",
        "logs",
      );
      fs.mkdirSync(brainDir, { recursive: true });
      fs.writeFileSync(
        path.join(brainDir, "transcript.jsonl"),
        [
          JSON.stringify({
            type: "USER_INPUT",
            content: "<USER_REQUEST>Fix bug</USER_REQUEST>",
            created_at: "2026-11-12T17:00:00Z",
          }),
          JSON.stringify({
            type: "PLANNER_RESPONSE",
            content: "Fixed bug",
            thinking: "Thought...",
            created_at: "2026-11-12T17:01:00Z",
          }),
        ].join("\n"),
      );

      const md = await exportConversation(db, "conv-root-1", "markdown", {
        rootDir: tempDir,
      });
      expect(typeof md).toBe("string");
      expect(md).toContain("# Fix auth middleware bug");
      expect(md).toContain("Fix bug");
      expect(md).toContain("Fixed bug");
    });

    it("exports conversation as JSON when format=json", async () => {
      const brainDir = path.join(
        tempDir,
        "antigravity-cli",
        "brain",
        "conv-root-1",
        ".system_generated",
        "logs",
      );
      fs.mkdirSync(brainDir, { recursive: true });
      fs.writeFileSync(
        path.join(brainDir, "transcript.jsonl"),
        [
          JSON.stringify({
            type: "USER_INPUT",
            content: "<USER_REQUEST>Fix bug</USER_REQUEST>",
            created_at: "2026-11-12T17:00:00Z",
          }),
        ].join("\n"),
      );

      const json = await exportConversation(db, "conv-root-1", "json", {
        rootDir: tempDir,
      });
      expect(json.version).toBe("1.0");
      expect(json.metadata.conversation_id).toBe("conv-root-1");
      expect(json.turns).toHaveLength(1);
    });

    it("rejects unsupported export formats with INVALID_EXPORT_FORMAT", async () => {
      await expect(
        exportConversation(db, "conv-root-1", "pdf", { rootDir: tempDir }),
      ).rejects.toMatchObject({ code: "INVALID_EXPORT_FORMAT", status: 400 });
    });

    it("throws CONVERSATION_NOT_FOUND if conversation is not in database", async () => {
      await expect(
        exportConversation(db, "non-existent", "markdown", {
          rootDir: tempDir,
        }),
      ).rejects.toMatchObject({ code: "CONVERSATION_NOT_FOUND", status: 404 });
    });
  });

  describe("Safe Cascade Deletion Engine", () => {
    it("throws 409 PRESENCE_LOCKED if active presence lock exists and force is false", () => {
      const lockPath = path.join(
        tempDir,
        "antigravity-cli",
        "presence",
        "conv-root-1.lock",
      );
      fs.mkdirSync(path.dirname(lockPath), { recursive: true });
      fs.writeFileSync(lockPath, "active");

      expect(() => {
        deleteConversation(db, "conv-root-1", {
          rootDir: tempDir,
          verifyLive: false,
          force: false,
        });
      }).toThrow();

      try {
        deleteConversation(db, "conv-root-1", {
          rootDir: tempDir,
          verifyLive: false,
          force: false,
        });
      } catch (err) {
        expect(err.code).toBe("PRESENCE_LOCKED");
        expect(err.status).toBe(409);
      }
    });

    it("permits deletion without force if lock file exists but is stale (not held)", () => {
      const lockPath = path.join(
        tempDir,
        "antigravity-cli",
        "presence",
        "conv-root-1.lock",
      );
      fs.mkdirSync(path.dirname(lockPath), { recursive: true });
      fs.writeFileSync(lockPath, "");

      // heldInodes does NOT include the lock file's inode -> stale lock
      const heldInodes = new Set([888888]);

      expect(
        isConversationLocked("conv-root-1", {
          rootDir: tempDir,
          verifyLive: true,
          heldInodes,
        }),
      ).toBe(false);

      const result = deleteConversation(db, "conv-root-1", {
        rootDir: tempDir,
        verifyLive: true,
        heldInodes,
        force: false,
      });

      expect(result.success).toBe(true);
      expect(result.conversation_id).toBe("conv-root-1");
      expect(fs.existsSync(lockPath)).toBe(false);
    });

    it("throws 409 PRESENCE_LOCKED if presenceLocks Set has ID and force is false", () => {
      expect(() => {
        deleteConversation(db, "conv-root-1", {
          presenceLocks: new Set(["conv-root-1"]),
          force: false,
        });
      }).toThrow();

      try {
        deleteConversation(db, "conv-root-1", {
          presenceLocks: new Set(["conv-root-1"]),
          force: false,
        });
      } catch (err) {
        expect(err.code).toBe("PRESENCE_LOCKED");
        expect(err.status).toBe(409);
      }
    });

    it("throws 404 CONVERSATION_NOT_FOUND when deleting non-existent conversation", () => {
      expect(() => {
        deleteConversation(db, "non-existent-conv");
      }).toThrow();

      try {
        deleteConversation(db, "non-existent-conv");
      } catch (err) {
        expect(err.code).toBe("CONVERSATION_NOT_FOUND");
        expect(err.status).toBe(404);
      }
    });

    it("deletes conversation atomically from SQLite and purges all disk artifacts", () => {
      // Create mock disk files
      const convDbPath = path.join(
        tempDir,
        "antigravity-cli",
        "conversations",
        "conv-root-1.db",
      );
      const brainDirPath = path.join(
        tempDir,
        "antigravity-cli",
        "brain",
        "conv-root-1",
      );
      const annotPath = path.join(
        tempDir,
        "antigravity-cli",
        "annotations",
        "conv-root-1.pbtxt",
      );
      const lockPath = path.join(
        tempDir,
        "antigravity-cli",
        "presence",
        "conv-root-1.lock",
      );

      fs.mkdirSync(path.dirname(convDbPath), { recursive: true });
      fs.writeFileSync(convDbPath, "dummy db");
      fs.mkdirSync(brainDirPath, { recursive: true });
      fs.writeFileSync(path.join(brainDirPath, "file.txt"), "hello");
      fs.mkdirSync(path.dirname(annotPath), { recursive: true });
      fs.writeFileSync(annotPath, "dummy annot");
      fs.mkdirSync(path.dirname(lockPath), { recursive: true });
      fs.writeFileSync(lockPath, "active");

      const result = deleteConversation(db, "conv-root-1", {
        rootDir: tempDir,
        force: true,
      });

      expect(result.success).toBe(true);
      expect(result.conversation_id).toBe("conv-root-1");
      expect(result.deleted.database.conversation_summaries).toBe(1);
      expect(result.deleted.database.conversations_fts).toBeGreaterThanOrEqual(
        1,
      );
      expect(
        result.deleted.database.conversation_parents,
      ).toBeGreaterThanOrEqual(1);

      // Verify DB removal
      const checkSummary = db
        .prepare(
          "SELECT 1 FROM conversation_summaries WHERE conversation_id = ?",
        )
        .get("conv-root-1");
      expect(checkSummary).toBeUndefined();

      const checkFts = db
        .prepare("SELECT 1 FROM conversations_fts WHERE conversation_id = ?")
        .get("conv-root-1");
      expect(checkFts).toBeUndefined();

      const checkParents = db
        .prepare(
          "SELECT 1 FROM conversation_parents WHERE conversation_id = ? OR parent_id = ?",
        )
        .get("conv-root-1", "conv-root-1");
      expect(checkParents).toBeUndefined();

      // Verify filesystem removal
      expect(fs.existsSync(convDbPath)).toBe(false);
      expect(fs.existsSync(brainDirPath)).toBe(false);
      expect(fs.existsSync(annotPath)).toBe(false);
      expect(fs.existsSync(lockPath)).toBe(false);
    });

    it("rejects escaping symlink in isConversationLocked with 403 PATH_TRAVERSAL", () => {
      const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-ops-out-"));
      try {
        const outsideTarget = path.join(outsideDir, "secret.lock");
        fs.writeFileSync(outsideTarget, "outside");

        const presenceDir = path.join(tempDir, "antigravity-cli", "presence");
        fs.mkdirSync(presenceDir, { recursive: true });
        fs.symlinkSync(
          outsideTarget,
          path.join(presenceDir, "conv-root-1.lock"),
        );

        expect(() =>
          isConversationLocked("conv-root-1", {
            rootDir: tempDir,
            verifyLive: false,
          }),
        ).toThrow();

        try {
          isConversationLocked("conv-root-1", {
            rootDir: tempDir,
            verifyLive: false,
          });
        } catch (err) {
          expect(err.status).toBe(403);
          expect(err.code).toBe("PATH_TRAVERSAL");
        }
      } finally {
        fs.rmSync(outsideDir, { recursive: true, force: true });
      }
    });

    it("blocks escaping symlink in brain/<id> or .lock during deleteConversation with 403 PATH_TRAVERSAL", () => {
      const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-ops-out-"));
      try {
        const outsideSecret = path.join(outsideDir, "keep-me.txt");
        fs.writeFileSync(outsideSecret, "IMPORTANT");

        const brainParent = path.join(tempDir, "antigravity-cli", "brain");
        fs.mkdirSync(brainParent, { recursive: true });
        fs.symlinkSync(outsideDir, path.join(brainParent, "conv-root-1"), "dir");

        expect(() =>
          deleteConversation(db, "conv-root-1", {
            rootDir: tempDir,
            force: true,
          }),
        ).toThrow();

        try {
          deleteConversation(db, "conv-root-1", {
            rootDir: tempDir,
            force: true,
          });
        } catch (err) {
          expect(err.status).toBe(403);
          expect(err.code).toBe("PATH_TRAVERSAL");
        }

        expect(fs.existsSync(outsideSecret)).toBe(true);
        const stillInDb = db
          .prepare(
            "SELECT 1 FROM conversation_summaries WHERE conversation_id = ?",
          )
          .get("conv-root-1");
        expect(stillInDb).toBeDefined();

        // Also test escaping .lock symlink
        fs.rmSync(path.join(brainParent, "conv-root-1"), { force: true });
        const presenceDir = path.join(tempDir, "antigravity-cli", "presence");
        fs.mkdirSync(presenceDir, { recursive: true });
        fs.symlinkSync(
          outsideSecret,
          path.join(presenceDir, "conv-root-1.lock"),
        );

        try {
          deleteConversation(db, "conv-root-1", {
            rootDir: tempDir,
            force: true,
          });
          expect.fail("Expected PATH_TRAVERSAL");
        } catch (err) {
          expect(err.status).toBe(403);
          expect(err.code).toBe("PATH_TRAVERSAL");
        }
      } finally {
        fs.rmSync(outsideDir, { recursive: true, force: true });
      }
    });
  });

  describe("launchTerminalSession", () => {
    it("returns resume command and deep link", () => {
      const result = launchTerminalSession("conv-root-1", {
        detectTerminal: false, // headless fallback
      });
      expect(result.success).toBe(true);
      expect(result.conversation_id).toBe("conv-root-1");
      expect(result.command).toBe("agy --conversation conv-root-1");
      expect(result.uri).toBe("conversation://conv-root-1");
      expect(result.spawned).toBe(false);
    });

    it("spawns terminal process with custom spawnFn mock", () => {
      const mockSpawn = vi.fn().mockReturnValue({
        pid: 99999,
        unref: vi.fn(),
      });

      const result = launchTerminalSession("conv-root-1", {
        terminalCommand: "ptyxis --",
        spawnFn: mockSpawn,
        workspacePath: "/projects/test",
      });

      expect(result.success).toBe(true);
      expect(result.spawned).toBe(true);
      expect(result.pid).toBe(99999);
      expect(mockSpawn).toHaveBeenCalled();
      const [cmd, , opts] = mockSpawn.mock.calls[0];
      expect(cmd).toBe("ptyxis");
      expect(opts.detached).toBe(true);
      expect(opts.cwd).toBe("/projects/test");
    });

    it("spawns ghostty with --working-directory and discrete -e argv tokens", () => {
      const mockSpawn = vi.fn().mockReturnValue({
        pid: 88888,
        unref: vi.fn(),
      });

      const result = launchTerminalSession("conv-root-1", {
        terminalCommand: "ghostty",
        spawnFn: mockSpawn,
        workspacePath: "/projects/test",
      });

      expect(result.success).toBe(true);
      expect(result.spawned).toBe(true);
      const [cmd, args, opts] = mockSpawn.mock.calls[0];
      expect(cmd).toBe("ghostty");
      expect(args).toEqual([
        "--working-directory=/projects/test",
        "-e",
        "agy",
        "--conversation",
        "conv-root-1",
      ]);
      expect(opts.cwd).toBe("/projects/test");
    });

    it("appends discrete cliTokens when custom terminalCommand ends with -e", () => {
      const mockSpawn = vi.fn().mockReturnValue({
        pid: 77777,
        unref: vi.fn(),
      });

      const result = launchTerminalSession("conv-root-1", {
        terminalCommand: "ghostty +new-window -e",
        spawnFn: mockSpawn,
        workspacePath: "/projects/test",
      });

      expect(result.success).toBe(true);
      expect(result.spawned).toBe(true);
      const [cmd, args] = mockSpawn.mock.calls[0];
      expect(cmd).toBe("ghostty");
      expect(args).toEqual([
        "+new-window",
        "-e",
        "agy",
        "--conversation",
        "conv-root-1",
      ]);
    });

    it("builds accurate working-directory and exec flags for kitty, foot, konsole, ptyxis, and xdg-terminal-exec", () => {
      const mockSpawn = vi.fn().mockReturnValue({
        pid: 10101,
        unref: vi.fn(),
        on: vi.fn(),
      });

      // kitty: uses --directory and positional command tokens (NO -e)
      launchTerminalSession("conv-root-1", {
        terminalCommand: "kitty",
        spawnFn: mockSpawn,
        workspacePath: "/projects/test",
      });
      expect(mockSpawn.mock.calls[0][1]).toEqual([
        "--directory",
        "/projects/test",
        "agy",
        "--conversation",
        "conv-root-1",
      ]);

      // foot: uses --working-directory=<dir> and --
      launchTerminalSession("conv-root-1", {
        terminalCommand: "foot",
        spawnFn: mockSpawn,
        workspacePath: "/projects/test",
      });
      expect(mockSpawn.mock.calls[1][1]).toEqual([
        "--working-directory=/projects/test",
        "--",
        "agy",
        "--conversation",
        "conv-root-1",
      ]);

      // konsole: uses --workdir <dir> and -e
      launchTerminalSession("conv-root-1", {
        terminalCommand: "konsole",
        spawnFn: mockSpawn,
        workspacePath: "/projects/test",
      });
      expect(mockSpawn.mock.calls[2][1]).toEqual([
        "--workdir",
        "/projects/test",
        "-e",
        "agy",
        "--conversation",
        "conv-root-1",
      ]);

      // xdg-terminal-exec: uses --dir=<dir>
      launchTerminalSession("conv-root-1", {
        terminalCommand: "xdg-terminal-exec",
        spawnFn: mockSpawn,
        workspacePath: "/projects/test",
      });
      expect(mockSpawn.mock.calls[3][1]).toEqual([
        "--dir=/projects/test",
        "agy",
        "--conversation",
        "conv-root-1",
      ]);

      // openDirectoryInTerminal passes working directory flag for daemonized terminals like ptyxis
      openDirectoryInTerminal(tempDir, {
        rootDir: tempDir,
        terminalCommand: "ptyxis",
        spawnFn: mockSpawn,
        platform: "linux",
      });
      expect(mockSpawn.mock.calls[4][1]).toEqual([
        `--working-directory=${fs.realpathSync(tempDir)}`,
      ]);
    });
  });
});
