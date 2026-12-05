import { describe, it, expect, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createTestDb } from "../helpers/testDb.js";
import {
  getConversationStats,
  getConversationTree,
} from "../../src/services/conversationService.js";
import {
  validateCliResumeTemplate,
  spawnDetachedProcess,
} from "../../src/utils/commandSecurity.js";
import {
  launchTerminalSession,
  openDirectoryInTerminal,
} from "../../src/services/operationsService.js";
import { tableExists } from "../../src/db/sqliteHelpers.js";
import { ALLOWED_ARTIFACT_CATEGORIES } from "../../src/config/constants.js";
import {
  buildRootWorkspaceMap,
  resolveConversationWorkspace,
} from "../../src/services/shared/workspaceResolution.js";
import { pruneStaleRollbackDirs } from "../../src/services/restore/restoreRollback.js";

function createCustomSummaryDb(rows) {
  const testDb = createTestDb();
  testDb.exec("DELETE FROM conversation_summaries;");
  const insert = testDb.prepare(`
    INSERT INTO conversation_summaries (
      conversation_id, title, preview, step_count, last_modified_time,
      workspace_uris, status, source, project_id, agent_name,
      parent_conversation_id, nesting_depth, battle_id, winning_conversation_id,
      not_fully_idle, killed, last_user_input_time, app_data_dir
    ) VALUES (?, ?, '', ?, '2026-12-01 00:00:00+00:00', ?, '', '', ?, '', ?, ?, '', '', 0, 0, '2026-12-01 00:00:00+00:00', 'antigravity-cli')
  `);
  for (const r of rows) {
    insert.run(
      r.conversation_id,
      r.title,
      r.step_count ?? 0,
      r.workspace_uris,
      r.project_id ?? "",
      r.parent_conversation_id ?? "",
      r.nesting_depth ?? 0,
    );
  }
  return testDb;
}

describe("Server Structural Seams & Bugfixes", () => {
  let db;
  let tempDirs = [];

  afterEach(() => {
    try {
      db?.close();
    } catch {
      // ignore
    }
    db = null;
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    tempDirs = [];
  });

  it("getConversationStats attributes subagent /worktrees/ conversations to root parent project", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-stats-"));
    tempDirs.push(tmpRoot);
    fs.writeFileSync(
      path.join(tmpRoot, "projects.json"),
      JSON.stringify({ projects: { "/home/dev/my-repo": "my-repo" } }),
    );

    db = createCustomSummaryDb([
      {
        conversation_id: "root-conv-1",
        title: "Root Conv",
        workspace_uris: JSON.stringify(["file:///home/dev/my-repo"]),
        project_id: "my-repo",
        nesting_depth: 0,
        parent_conversation_id: "",
        step_count: 4,
      },
      {
        conversation_id: "child-conv-1",
        title: "Child Worktree Conv",
        workspace_uris: JSON.stringify([
          "file:///home/dev/.gemini/antigravity-cli/worktrees/wt-1",
        ]),
        project_id: "wt-1",
        nesting_depth: 1,
        parent_conversation_id: "root-conv-1",
        step_count: 2,
      },
    ]);

    const stats = await getConversationStats(db, { rootDir: tmpRoot });
    expect(stats.top_projects).toEqual([{ name: "my-repo", count: 2 }]);
  });

  it("getConversationTree forwards options.rootDir recursively to nested child nodes", () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-tree-"));
    tempDirs.push(tmpRoot);
    fs.writeFileSync(
      path.join(tmpRoot, "projects.json"),
      JSON.stringify({
        projects: {
          "/tmp/custom-alpha": "Custom Alpha Label",
          "/tmp/custom-beta": "Custom Beta Label",
        },
      }),
    );

    db = createCustomSummaryDb([
      {
        conversation_id: "root-1",
        title: "Root",
        workspace_uris: JSON.stringify(["file:///tmp/custom-alpha"]),
        nesting_depth: 0,
        parent_conversation_id: "",
      },
      {
        conversation_id: "child-1",
        title: "Child",
        workspace_uris: JSON.stringify(["file:///tmp/custom-alpha"]),
        nesting_depth: 1,
        parent_conversation_id: "root-1",
      },
      {
        conversation_id: "grandchild-1",
        title: "Grandchild",
        workspace_uris: JSON.stringify(["file:///tmp/custom-beta"]),
        nesting_depth: 2,
        parent_conversation_id: "child-1",
      },
    ]);

    const tree = getConversationTree(db, "root-1", { rootDir: tmpRoot });
    expect(tree.project_name).toBe("Custom Alpha Label");
    expect(tree.children[0].children[0].project_name).toBe(
      "Custom Beta Label",
    );
  });

  it("sqliteHelpers.tableExists reports true for existing tables and false otherwise", () => {
    db = createTestDb();
    expect(tableExists(db, "conversation_summaries")).toBe(true);
    expect(tableExists(db, "missing_table_xyz")).toBe(false);
  });

  it("workspaceResolution maps /worktrees/ and /brain/ child workspaces back to parent root workspace", () => {
    const rows = [
      {
        conversation_id: "p1",
        nesting_depth: 0,
        workspace_uris: JSON.stringify(["file:///workspace/core"]),
      },
      {
        conversation_id: "c1",
        nesting_depth: 1,
        parent_conversation_id: "p1",
        workspace_uris: JSON.stringify(["file:///workspace/core/worktrees/x"]),
      },
    ];
    const rootMap = buildRootWorkspaceMap(rows);
    expect(resolveConversationWorkspace(rows[1], rootMap)).toBe(
      "/workspace/core",
    );

    const winRows = [
      {
        conversation_id: "p2",
        nesting_depth: 0,
        workspace_uris: JSON.stringify(["file:///C:/workspace/core"]),
      },
      {
        conversation_id: "c2",
        nesting_depth: 1,
        parent_conversation_id: "p2",
        workspace_uris: JSON.stringify([
          "file:///C:/workspace/core/worktrees/x",
        ]),
      },
    ];
    const winRootMap = buildRootWorkspaceMap(winRows);
    expect(resolveConversationWorkspace(winRows[1], winRootMap)).toBe(
      "C:\\workspace\\core",
    );
  });

  it("ALLOWED_ARTIFACT_CATEGORIES exposes all 6 canonical categories", () => {
    expect([...ALLOWED_ARTIFACT_CATEGORIES]).toEqual([
      "all",
      "plan",
      "code",
      "scratch",
      "image",
      "document",
    ]);
  });

  it("validateCliResumeTemplate error lists all permitted CLI binaries including gemini", () => {
    expect(() => validateCliResumeTemplate("bash -c id")).toThrow(/gemini/i);
  });

  it("restoreRollback.pruneStaleRollbackDirs prunes expired rollbacks beyond keepLastN", () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-rb-"));
    tempDirs.push(tmpRoot);
    const rbRoot = path.join(tmpRoot, "antigravity-hub", "rollback");
    fs.mkdirSync(rbRoot, { recursive: true });

    const nowMs = Date.now();
    const oldMs = nowMs - 10 * 24 * 3600 * 1000;
    const dirs = ["rb-new", "rb-old-1", "rb-old-2"];
    dirs.forEach((name, idx) => {
      const dirPath = path.join(rbRoot, name);
      fs.mkdirSync(dirPath);
      const ts = (idx === 0 ? nowMs : oldMs - idx * 1000) / 1000;
      fs.utimesSync(dirPath, ts, ts);
    });

    const pruned = pruneStaleRollbackDirs({
      rootDir: tmpRoot,
      maxAgeDays: 7,
      keepLastN: 1,
      nowMs,
    });
    expect(pruned.sort()).toEqual(["rb-old-1", "rb-old-2"]);
    expect(fs.existsSync(path.join(rbRoot, "rb-new"))).toBe(true);
  });

  it("spawnDetachedProcess locks shell: false even when callers pass shell: true", () => {
    const mockSpawn = vi.fn(() => ({ unref: vi.fn(), on: vi.fn(), pid: 123 }));
    spawnDetachedProcess(mockSpawn, "kitty", ["--directory", "/tmp"], {
      shell: true,
    });
    expect(mockSpawn).toHaveBeenCalledTimes(1);
    expect(mockSpawn.mock.calls[0][2]).toMatchObject({
      detached: true,
      stdio: "ignore",
      shell: false,
    });
  });

  it("win32 cmd.exe terminal launch rejects %/^/!/&/| metacharacters in workspacePath and dirPath", () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-win-cmd-"));
    tempDirs.push(tmpRoot);
    const mockSpawn = vi.fn(() => ({ unref: vi.fn(), on: vi.fn(), pid: 456 }));

    expect(() =>
      launchTerminalSession("conv-win-1", {
        platform: "win32",
        rootDir: tmpRoot,
        workspacePath: "C:\\work%COMSPEC%&calc",
        env: {},
        spawnFn: mockSpawn,
      }),
    ).toThrow(/unsafe/i);

    const badDir = path.join(os.tmpdir(), `agy-bad-%TEMP%-^dir-${Date.now()}`);
    fs.mkdirSync(badDir, { recursive: true });
    tempDirs.push(badDir);

    expect(() =>
      openDirectoryInTerminal(badDir, {
        platform: "win32",
        rootDir: tmpRoot,
        env: {},
        spawnFn: mockSpawn,
      }),
    ).toThrow(/unsafe/i);

    expect(mockSpawn).not.toHaveBeenCalled();
  });
});
