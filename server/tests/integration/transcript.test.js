import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  cleanUserPrompt,
  structureTurns,
  getConversationTranscript,
  clearTranscriptCache,
} from "../../src/services/transcriptService.js";
import { getConversationArtifacts } from "../../src/services/artifactService.js";

describe("Transcript & Artifact Services", () => {
  let tempDir;
  let cliBrainDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-transcript-test-"));
    cliBrainDir = path.join(tempDir, "antigravity-cli", "brain");
    fs.mkdirSync(cliBrainDir, { recursive: true });
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {}
  });

  describe("cleanUserPrompt", () => {
    it("extracts prompt from <USER_REQUEST> blocks and strips metadata", () => {
      const raw = `<USER_REQUEST>\n/plan Fix login bug\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\ntime is 12:00\n</ADDITIONAL_METADATA>`;
      expect(cleanUserPrompt(raw)).toBe("/plan Fix login bug");
    });

    it("strips <ADDITIONAL_METADATA> and <USER_SETTINGS_CHANGE> even if no USER_REQUEST tag", () => {
      const raw = `Help me test\n<USER_SETTINGS_CHANGE>model changed</USER_SETTINGS_CHANGE>`;
      expect(cleanUserPrompt(raw)).toBe("Help me test");
    });

    it("handles empty or non-string input safely", () => {
      expect(cleanUserPrompt("")).toBe("");
      expect(cleanUserPrompt(null)).toBe("");
      expect(cleanUserPrompt(undefined)).toBe("");
    });
  });

  describe("structureTurns", () => {
    it("aggregates raw steps into user and assistant turns with tool outputs", () => {
      const rawSteps = [
        {
          step_index: 0,
          type: "USER_INPUT",
          created_at: "2026-10-21T12:00:00Z",
          content: "<USER_REQUEST>\nBuild navigation bar\n</USER_REQUEST>",
        },
        {
          step_index: 1,
          type: "PLANNER_RESPONSE",
          created_at: "2026-10-21T12:00:05Z",
          thinking: "Planning the component structure...",
          content: "I will list the directory first.",
          input_tokens: 100,
          output_tokens: 50,
          cache_read_tokens: 200,
          tool_calls: [
            {
              name: "run_command",
              args: { CommandLine: '"ls -la"', WaitMsBeforeAsync: "5000" },
            },
          ],
        },
        {
          step_index: 2,
          type: "GENERIC",
          created_at: "2026-10-21T12:00:10Z",
          content: "total 10\n-rw-r--r-- index.js",
        },
        {
          step_index: 3,
          type: "SYSTEM_MESSAGE",
          created_at: "2026-10-21T12:00:12Z",
          content: "Task completed successfully",
        },
      ];

      const result = structureTurns("conv-test-1", rawSteps);
      expect(result.conversation_id).toBe("conv-test-1");
      expect(result.total_turns).toBe(3); // User, Assistant, System (Generic merged into Assistant)
      expect(result.turns.length).toBe(3);

      // User turn
      const userTurn = result.turns[0];
      expect(userTurn.role).toBe("user");
      expect(userTurn.clean_prompt).toBe("Build navigation bar");
      expect(userTurn.content).toContain("<USER_REQUEST>");

      // Assistant turn
      const assistantTurn = result.turns[1];
      expect(assistantTurn.role).toBe("assistant");
      expect(assistantTurn.thinking).toEqual([
        "Planning the component structure...",
      ]);
      expect(assistantTurn.content).toBe("I will list the directory first.");
      expect(assistantTurn.tool_calls.length).toBe(1);
      expect(assistantTurn.tool_calls[0].name).toBe("run_command");
      expect(assistantTurn.tool_calls[0].args.CommandLine).toBe("ls -la");
      expect(assistantTurn.tool_calls[0].args.WaitMsBeforeAsync).toBe(5000);
      expect(assistantTurn.tool_calls[0].output).toBe(
        "total 10\n-rw-r--r-- index.js",
      );
      expect(assistantTurn.tokens).toEqual({
        input: 100,
        output: 50,
        cache_read: 200,
      });

      // System turn
      const systemTurn = result.turns[2];
      expect(systemTurn.role).toBe("system");
      expect(systemTurn.content).toBe("Task completed successfully");

      // Summary metrics
      expect(result.summary).toEqual({
        user_messages_count: 1,
        assistant_messages_count: 1,
        tool_calls_count: 1,
        total_raw_steps: 4,
        total_input_tokens: 100,
        total_output_tokens: 50,
        total_cache_read_tokens: 200,
      });
    });

    it("handles multiple consecutive tool calls linked with consecutive GENERIC steps", () => {
      const rawSteps = [
        {
          step_index: 0,
          type: "PLANNER_RESPONSE",
          tool_calls: [
            { name: "read_file", args: { Path: "a.txt" } },
            { name: "read_file", args: { Path: "b.txt" } },
          ],
        },
        {
          step_index: 1,
          type: "GENERIC",
          content: "content of a",
        },
        {
          step_index: 2,
          type: "GENERIC",
          content: "content of b",
        },
      ];

      const result = structureTurns("conv-multi-tc", rawSteps);
      expect(result.turns.length).toBe(1);
      const tc = result.turns[0].tool_calls;
      expect(tc.length).toBe(2);
      expect(tc[0].output).toBe("content of a");
      expect(tc[1].output).toBe("content of b");
    });

    it("supports pagination with offset and limit", () => {
      const rawSteps = [
        { step_index: 0, type: "USER_INPUT", content: "Turn 1" },
        { step_index: 1, type: "USER_INPUT", content: "Turn 2" },
        { step_index: 2, type: "USER_INPUT", content: "Turn 3" },
      ];

      const result = structureTurns("conv-pag", rawSteps, {
        offset: 1,
        limit: 1,
      });
      expect(result.total_turns).toBe(3);
      expect(result.turns.length).toBe(1);
      expect(result.turns[0].content).toBe("Turn 2");
    });
  });

  describe("getConversationTranscript", () => {
    it("throws 404 TRANSCRIPT_NOT_FOUND when brain directory does not exist", async () => {
      await expect(
        getConversationTranscript("nonexistent-uuid", { rootDir: tempDir }),
      ).rejects.toThrow(
        "Transcript not found for conversation nonexistent-uuid",
      );
    });

    it("throws 404 TRANSCRIPT_NOT_FOUND when transcript.jsonl file is missing", async () => {
      const convId = "conv-no-log";
      fs.mkdirSync(path.join(cliBrainDir, convId), { recursive: true });

      await expect(
        getConversationTranscript(convId, { rootDir: tempDir }),
      ).rejects.toThrow(`Transcript file missing for conversation ${convId}`);
    });

    it("returns raw steps array when format=raw", async () => {
      const convId = "conv-raw-test";
      const logDir = path.join(
        cliBrainDir,
        convId,
        ".system_generated",
        "logs",
      );
      fs.mkdirSync(logDir, { recursive: true });

      const logFile = path.join(logDir, "transcript.jsonl");
      fs.writeFileSync(
        logFile,
        JSON.stringify({
          step_index: 0,
          type: "USER_INPUT",
          content: "Hello",
        }) +
          "\n" +
          JSON.stringify({
            step_index: 1,
            type: "SYSTEM_MESSAGE",
            content: "Ready",
          }) +
          "\n",
      );

      const res = await getConversationTranscript(convId, {
        format: "raw",
        rootDir: tempDir,
      });
      expect(res.conversation_id).toBe(convId);
      expect(res.total_steps).toBe(2);
      expect(res.steps.length).toBe(2);
      expect(res.steps[0].content).toBe("Hello");
    });

    it("hydrates truncated_fields from transcript_full.jsonl line-by-line", async () => {
      const convId = "conv-hydrate-test";
      const logDir = path.join(
        cliBrainDir,
        convId,
        ".system_generated",
        "logs",
      );
      fs.mkdirSync(logDir, { recursive: true });

      const transcriptPath = path.join(logDir, "transcript.jsonl");
      const fullTranscriptPath = path.join(logDir, "transcript_full.jsonl");

      // Step 0 truncated in transcript.jsonl
      fs.writeFileSync(
        transcriptPath,
        JSON.stringify({
          step_index: 0,
          type: "USER_INPUT",
          content: "truncated...",
          truncated_fields: ["content"],
        }) + "\n",
      );

      // Step 0 complete in transcript_full.jsonl
      fs.writeFileSync(
        fullTranscriptPath,
        JSON.stringify({
          step_index: 0,
          type: "USER_INPUT",
          content: "Full unabridged user request content here",
        }) + "\n",
      );

      const res = await getConversationTranscript(convId, { rootDir: tempDir });
      expect(res.turns[0].content).toBe(
        "Full unabridged user request content here",
      );
      expect(res.turns[0].clean_prompt).toBe(
        "Full unabridged user request content here",
      );
    });

    it("preserves truncated payload gracefully when transcript_full.jsonl is missing", async () => {
      const convId = "conv-hydrate-nofull";
      const logDir = path.join(
        cliBrainDir,
        convId,
        ".system_generated",
        "logs",
      );
      fs.mkdirSync(logDir, { recursive: true });

      const transcriptPath = path.join(logDir, "transcript.jsonl");
      fs.writeFileSync(
        transcriptPath,
        JSON.stringify({
          step_index: 0,
          type: "USER_INPUT",
          content: "compact content",
          truncated_fields: ["content"],
        }) + "\n",
      );

      const res = await getConversationTranscript(convId, { rootDir: tempDir });
      expect(res.turns[0].content).toBe("compact content");
    });
  });

  describe("getConversationArtifacts", () => {
    it("throws 404 CONVERSATION_NOT_FOUND when brain directory does not exist", () => {
      expect(() => {
        getConversationArtifacts("missing-brain", { rootDir: tempDir });
      }).toThrow("Brain directory not found for conversation missing-brain");
    });

    it("scans plan files with metadata and scratch directory files", () => {
      const convId = "conv-artifacts-test";
      const brainDir = path.join(cliBrainDir, convId);
      const scratchDir = path.join(brainDir, "scratch");
      fs.mkdirSync(scratchDir, { recursive: true });

      // Plan file + companion metadata
      fs.writeFileSync(
        path.join(brainDir, "implementation_plan.md"),
        "# Implementation Plan\nSteps...",
      );
      fs.writeFileSync(
        path.join(brainDir, "implementation_plan.md.metadata.json"),
        JSON.stringify({
          summary: "Detailed implementation plan",
          updatedAt: "2026-10-21T12:00:00Z",
          requestFeedback: true,
          userFacing: true,
        }),
      );

      // Scratch files
      fs.writeFileSync(path.join(scratchDir, "diagram.png"), "fake-png-bytes");
      fs.writeFileSync(path.join(scratchDir, "helper.js"), "console.log(1);");

      const res = getConversationArtifacts(convId, { rootDir: tempDir });
      expect(res.conversation_id).toBe(convId);
      expect(res.total).toBe(3);

      const plan = res.artifacts.find(
        (a) => a.name === "implementation_plan.md",
      );
      expect(plan).toBeDefined();
      expect(plan.category).toBe("plan");
      expect(plan.metadata.summary).toBe("Detailed implementation plan");
      expect(plan.extension).toBe("md");

      const scratchImg = res.artifacts.find((a) => a.name === "diagram.png");
      expect(scratchImg).toBeDefined();
      expect(scratchImg.category).toBe("scratch");
      expect(scratchImg.extension).toBe("png");
      expect(scratchImg.metadata).toBeNull();
    });

    it("filters artifacts by category", () => {
      const convId = "conv-filter-test";
      const brainDir = path.join(cliBrainDir, convId);
      fs.mkdirSync(brainDir, { recursive: true });

      fs.writeFileSync(path.join(brainDir, "test_plan.md"), "# Plan");
      fs.writeFileSync(path.join(brainDir, "notes.txt"), "notes");

      const planRes = getConversationArtifacts(convId, {
        category: "plan",
        rootDir: tempDir,
      });
      expect(planRes.total).toBe(1);
      expect(planRes.artifacts[0].name).toBe("test_plan.md");

      const docRes = getConversationArtifacts(convId, {
        category: "document",
        rootDir: tempDir,
      });
      expect(docRes.total).toBe(1);
      expect(docRes.artifacts[0].name).toBe("notes.txt");
    });
  });

  describe("Transcript Streaming Hydration, Cache, and Pagination", () => {
    it("returns pagination metadata with hasMore and nextOffset for chunked turn reads", async () => {
      clearTranscriptCache();
      const convId = "conv-paginated-turns";
      const logsDir = path.join(
        cliBrainDir,
        convId,
        ".system_generated",
        "logs",
      );
      fs.mkdirSync(logsDir, { recursive: true });

      const lines = [
        JSON.stringify({
          step_index: 0,
          type: "USER_INPUT",
          timestamp: "2026-11-29T10:00:00Z",
          content: "Turn 1 prompt",
        }),
        JSON.stringify({
          step_index: 1,
          type: "PLANNER_RESPONSE",
          timestamp: "2026-11-29T10:00:05Z",
          content: "Turn 1 answer",
        }),
        JSON.stringify({
          step_index: 2,
          type: "USER_INPUT",
          timestamp: "2026-11-29T10:01:00Z",
          content: "Turn 2 prompt",
        }),
        JSON.stringify({
          step_index: 3,
          type: "PLANNER_RESPONSE",
          timestamp: "2026-11-29T10:01:05Z",
          content: "Turn 2 answer",
        }),
      ].join("\n");
      fs.writeFileSync(path.join(logsDir, "transcript.jsonl"), lines);

      const page1 = await getConversationTranscript(convId, {
        rootDir: tempDir,
        limit: 2,
        offset: 0,
      });
      expect(page1.turns).toHaveLength(2);
      expect(page1.total_turns).toBe(4);
      expect(page1.pagination).toEqual({
        offset: 0,
        limit: 2,
        total: 4,
        hasMore: true,
        nextOffset: 2,
      });

      const page2 = await getConversationTranscript(convId, {
        rootDir: tempDir,
        limit: 2,
        offset: 2,
      });
      expect(page2.turns).toHaveLength(2);
      expect(page2.turns[0].clean_prompt).toBe("Turn 2 prompt");
      expect(page2.pagination).toEqual({
        offset: 2,
        limit: 2,
        total: 4,
        hasMore: false,
        nextOffset: null,
      });
    });

    it("hydrates truncated fields by streaming transcript_full.jsonl without synchronous full-file readFileSync", async () => {
      clearTranscriptCache();
      const convId = "conv-streaming-hydration";
      const logsDir = path.join(
        cliBrainDir,
        convId,
        ".system_generated",
        "logs",
      );
      fs.mkdirSync(logsDir, { recursive: true });

      const compactPath = path.join(logsDir, "transcript.jsonl");
      const fullPath = path.join(logsDir, "transcript_full.jsonl");

      fs.writeFileSync(
        compactPath,
        [
          JSON.stringify({
            step_index: 0,
            type: "USER_INPUT",
            content: "Ask question",
          }),
          JSON.stringify({
            step_index: 1,
            type: "PLANNER_RESPONSE",
            content: "short...",
            truncated_fields: ["content"],
          }),
        ].join("\n"),
      );
      fs.writeFileSync(
        fullPath,
        [
          JSON.stringify({
            step_index: 0,
            type: "USER_INPUT",
            content: "Ask question",
          }),
          JSON.stringify({
            step_index: 1,
            type: "PLANNER_RESPONSE",
            content: "hydrated full content from stream",
          }),
        ].join("\n"),
      );

      const readSpy = vi.spyOn(fs, "readFileSync");
      try {
        const res = await getConversationTranscript(convId, {
          rootDir: tempDir,
        });
        expect(res.turns[1].content).toBe("hydrated full content from stream");
        const fullReadCalls = readSpy.mock.calls.filter(([target]) =>
          String(target).includes("transcript_full.jsonl"),
        );
        expect(fullReadCalls).toHaveLength(0);
      } finally {
        readSpy.mockRestore();
      }
    });

    it("reuses LRU cache on identical file mtime and invalidates on file update", async () => {
      clearTranscriptCache();
      const convId = "conv-cache-test";
      const logsDir = path.join(
        cliBrainDir,
        convId,
        ".system_generated",
        "logs",
      );
      fs.mkdirSync(logsDir, { recursive: true });

      const compactPath = path.join(logsDir, "transcript.jsonl");
      fs.writeFileSync(
        compactPath,
        JSON.stringify({
          step_index: 0,
          type: "USER_INPUT",
          timestamp: "2026-11-29T10:00:00Z",
          content: "Initial prompt",
        }) + "\n",
      );

      const first = await getConversationTranscript(convId, {
        rootDir: tempDir,
      });
      expect(first.total_turns).toBe(1);

      const createStreamSpy = vi.spyOn(fs, "createReadStream");
      try {
        const cached = await getConversationTranscript(convId, {
          rootDir: tempDir,
        });
        expect(cached.turns[0].clean_prompt).toBe("Initial prompt");
        expect(createStreamSpy).not.toHaveBeenCalled();
      } finally {
        createStreamSpy.mockRestore();
      }

      // Append a new turn and bump mtime explicitly to invalidate cache key
      fs.appendFileSync(
        compactPath,
        JSON.stringify({
          step_index: 1,
          type: "USER_INPUT",
          timestamp: "2026-11-29T10:02:00Z",
          content: "Second prompt",
        }) + "\n",
      );
      const future = new Date(Date.now() + 5000);
      fs.utimesSync(compactPath, future, future);

      const updated = await getConversationTranscript(convId, {
        rootDir: tempDir,
      });
      expect(updated.total_turns).toBe(2);
      expect(updated.turns[1].clean_prompt).toBe("Second prompt");
    });

    it("rejects symlinked logs directory and symlinked transcript_full.jsonl escaping brainDir with 403 PATH_TRAVERSAL", async () => {
      clearTranscriptCache();
      const outsideDir = fs.mkdtempSync(
        path.join(os.tmpdir(), "agy-transcript-out-"),
      );
      try {
        // 1. Symlinked logs directory pointing outside brainDir
        const convSymlinkLogs = "conv-symlink-logs";
        const sysGenDir = path.join(
          cliBrainDir,
          convSymlinkLogs,
          ".system_generated",
        );
        fs.mkdirSync(sysGenDir, { recursive: true });
        fs.writeFileSync(
          path.join(outsideDir, "transcript.jsonl"),
          JSON.stringify({ step_index: 0, type: "USER_INPUT", content: "hi" }) +
            "\n",
        );
        fs.symlinkSync(outsideDir, path.join(sysGenDir, "logs"), "dir");

        await expect(
          getConversationTranscript(convSymlinkLogs, { rootDir: tempDir }),
        ).rejects.toMatchObject({
          status: 403,
          code: "PATH_TRAVERSAL",
        });

        // 2. Valid logs dir with symlinked transcript_full.jsonl pointing outside
        const convSymlinkFull = "conv-symlink-full";
        const logsDir = path.join(
          cliBrainDir,
          convSymlinkFull,
          ".system_generated",
          "logs",
        );
        fs.mkdirSync(logsDir, { recursive: true });
        fs.writeFileSync(
          path.join(logsDir, "transcript.jsonl"),
          JSON.stringify({
            step_index: 0,
            type: "USER_INPUT",
            content: "short...",
            truncated_fields: ["content"],
          }) + "\n",
        );
        const outsideFull = path.join(outsideDir, "secret_full.jsonl");
        fs.writeFileSync(
          outsideFull,
          JSON.stringify({
            step_index: 0,
            type: "USER_INPUT",
            content: "LEAKED",
          }) + "\n",
        );
        fs.symlinkSync(outsideFull, path.join(logsDir, "transcript_full.jsonl"));

        await expect(
          getConversationTranscript(convSymlinkFull, { rootDir: tempDir }),
        ).rejects.toMatchObject({
          status: 403,
          code: "PATH_TRAVERSAL",
        });
      } finally {
        fs.rmSync(outsideDir, { recursive: true, force: true });
      }
    });
  });
});
