import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "../helpers/testDb.js";
import {
  listConversations,
  getConversationStats,
  getConversationTree,
  getPresenceLocks,
} from "../../src/services/conversationService.js";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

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

    const activeResult = listConversations(
      db,
      { status: "active" },
      {},
      mockPresenceLocks,
    );
    // conv-root-1 has presence lock, conv-root-2 has status CASCADE_RUN_STATUS_RUNNING
    expect(activeResult.data.length).toBe(2);
    expect(activeResult.data.map((c) => c.conversation_id).sort()).toEqual([
      "conv-root-1",
      "conv-root-2",
    ]);

    const completedResult = listConversations(
      db,
      { status: "completed" },
      {},
      mockPresenceLocks,
    );
    // conv-child-1a is idle and not killed and not locked
    expect(completedResult.data.length).toBe(1);
    expect(completedResult.data[0].conversation_id).toBe("conv-child-1a");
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
    const subagentSingular = listConversations(
      db,
      { nesting: "subagent" },
      {},
      mockPresenceLocks,
    );
    expect(subagentSingular.data.every((c) => c.nesting_depth > 0)).toBe(true);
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

  it("ignores untrusted SQL sort/order expressions and falls back to safe defaults", () => {
    const injected = listConversations(
      db,
      { sort: "step_count; DROP TABLE conversation_summaries;--", order: "DESC; SELECT 1" },
      {},
      mockPresenceLocks,
    );
    const baseline = listConversations(db, {}, {}, mockPresenceLocks);
    expect(injected.data.map((c) => c.conversation_id)).toEqual(
      baseline.data.map((c) => c.conversation_id),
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

  it("filters by search term in title or preview", () => {
    const titleResult = listConversations(
      db,
      { search: "auth middleware" },
      {},
      mockPresenceLocks,
    );
    expect(titleResult.data.length).toBeGreaterThan(0);
    expect(titleResult.data[0].title).toContain("auth middleware");

    const nonExistent = listConversations(
      db,
      { search: "nonexistent-query-xyz-123" },
      {},
      mockPresenceLocks,
    );
    expect(nonExistent.data.length).toBe(0);
    expect(nonExistent.pagination.total).toBe(0);
  });

  it("builds recursive subagent hierarchy tree", () => {
    const tree = getConversationTree(db, "conv-root-1");
    expect(tree).toBeDefined();
    expect(tree.conversation_id).toBe("conv-root-1");
    expect(tree.children.length).toBe(1);
    expect(tree.children[0].conversation_id).toBe("conv-child-1a");
  });

  it("filters out stale unheld presence locks using kernel awareness", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-conv-lock-"));
    const activeLock = path.join(tempDir, "active-conv.lock");
    const staleLock = path.join(tempDir, "stale-conv.lock");
    fs.writeFileSync(activeLock, "");
    fs.writeFileSync(staleLock, "");

    const activeStat = fs.statSync(activeLock);
    const heldInodes = new Set([activeStat.ino]);

    const locks = getPresenceLocks(tempDir, { heldInodes });
    expect(locks.has("active-conv")).toBe(true);
    expect(locks.has("stale-conv")).toBe(false);
    expect(locks.size).toBe(1);

    fs.rmSync(tempDir, { recursive: true, force: true });
  });
});
