import { describe, it, expect, afterAll } from "vitest";
import fs from "node:fs";
import { PATHS, verifyPaths } from "../../src/config/paths.js";
import { getSummariesDb, closeAllConnections } from "../../src/db/connection.js";
import { resolveProject } from "../../src/services/projectService.js";
import {
  auditConversations,
  getActiveLocks,
} from "../../src/services/discoveryService.js";

describe("Phase 1 Live Environment Integration Test", () => {
  afterAll(() => {
    closeAllConnections();
  });

  it("should verify live ~/.gemini storage root health", () => {
    const audit = verifyPaths(PATHS);
    expect(audit.rootExists).toBe(true);
    expect(audit.summariesDbExists).toBe(true);
  });

  it("should read real conversations from conversation_summaries.db in read-only mode", () => {
    if (fs.existsSync(PATHS.cli.summariesDb)) {
      const db = getSummariesDb();
      const countRow = db.get(
        "SELECT count(*) as total FROM conversation_summaries",
      );
      expect(countRow.total).toBeGreaterThanOrEqual(1400);

      const sample = db.get(
        "SELECT conversation_id, workspace_uris, project_id FROM conversation_summaries WHERE workspace_uris IS NOT NULL LIMIT 1",
      );
      expect(sample.conversation_id).toBeDefined();

      const resolved = resolveProject(sample.workspace_uris, {
        projectIdFallback: sample.project_id,
      });
      expect(resolved.slug).toBeDefined();
      expect(typeof resolved.slug).toBe("string");
    }
  });

  it("should successfully run audit on actual Antigravity data without errors", async () => {
    if (fs.existsSync(PATHS.cli.summariesDb)) {
      const audit = await auditConversations();
      expect(audit.summary.totalIndexedInDb).toBeGreaterThan(0);
      expect(audit.summary.totalUniqueOnDisk).toBeGreaterThan(0);
      expect(Array.isArray(audit.orphanedOnDisk)).toBe(true);
      expect(Array.isArray(audit.missingOnDisk)).toBe(true);

      const locks = await getActiveLocks();
      expect(Array.isArray(locks)).toBe(true);
    }
  });
});
