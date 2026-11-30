import { describe, it, expect, beforeEach, afterEach } from "vitest";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import {
  getAntigravityPaths,
  resolveConversationDbPath,
  resolveBrainDirPath,
  resolveTranscriptPath,
  resolvePresenceLockPath,
  resolveAnnotationsPath,
  verifyPaths,
} from "../src/config/paths.js";

describe("Paths Configuration (server/src/config/paths.js)", () => {
  const originalEnv = process.env.ANTIGRAVITY_DATA_DIR;
  const tempTestDir = path.join(os.tmpdir(), `agy-test-paths-${Date.now()}`);

  beforeEach(() => {
    delete process.env.ANTIGRAVITY_DATA_DIR;
  });

  afterEach(() => {
    if (originalEnv) {
      process.env.ANTIGRAVITY_DATA_DIR = originalEnv;
    } else {
      delete process.env.ANTIGRAVITY_DATA_DIR;
    }
    if (fs.existsSync(tempTestDir)) {
      fs.rmSync(tempTestDir, { recursive: true, force: true });
    }
  });

  it("should resolve default ~/.gemini paths when no override is provided", () => {
    const defaultPaths = getAntigravityPaths();
    const expectedRoot = path.join(os.homedir(), ".gemini");

    expect(defaultPaths.geminiRoot).toBe(expectedRoot);
    expect(defaultPaths.projectsJson).toBe(
      path.join(expectedRoot, "projects.json"),
    );
    expect(defaultPaths.cli.root).toBe(
      path.join(expectedRoot, "antigravity-cli"),
    );
    expect(defaultPaths.cli.summariesDb).toBe(
      path.join(expectedRoot, "antigravity-cli", "conversation_summaries.db"),
    );
    expect(defaultPaths.cli.conversationsDir).toBe(
      path.join(expectedRoot, "antigravity-cli", "conversations"),
    );
    expect(defaultPaths.cli.brainDir).toBe(
      path.join(expectedRoot, "antigravity-cli", "brain"),
    );
    expect(defaultPaths.cli.presenceDir).toBe(
      path.join(expectedRoot, "antigravity-cli", "presence"),
    );
    expect(defaultPaths.cli.annotationsDir).toBe(
      path.join(expectedRoot, "antigravity-cli", "annotations"),
    );

    expect(defaultPaths.ide.root).toBe(path.join(expectedRoot, "antigravity"));
    expect(defaultPaths.ide.conversationsDir).toBe(
      path.join(expectedRoot, "antigravity", "conversations"),
    );
    expect(defaultPaths.ide.brainDir).toBe(
      path.join(expectedRoot, "antigravity", "brain"),
    );
  });

  it("should respect ANTIGRAVITY_DATA_DIR environment variable", () => {
    const customRoot = "/var/custom/antigravity";
    process.env.ANTIGRAVITY_DATA_DIR = customRoot;

    const paths = getAntigravityPaths();
    expect(paths.geminiRoot).toBe(customRoot);
    expect(paths.cli.summariesDb).toBe(
      path.join(customRoot, "antigravity-cli", "conversation_summaries.db"),
    );
  });

  it("should respect explicit rootDir argument over environment variable", () => {
    process.env.ANTIGRAVITY_DATA_DIR = "/var/env-override";
    const explicitRoot = "/var/explicit-override";

    const paths = getAntigravityPaths(explicitRoot);
    expect(paths.geminiRoot).toBe(explicitRoot);
  });

  it("should correctly resolve conversation file subpaths", () => {
    const id = "test-conv-1234";
    const cliDb = resolveConversationDbPath(id, "antigravity-cli");
    const ideDb = resolveConversationDbPath(id, "antigravity");

    expect(cliDb).toMatch(
      new RegExp(`antigravity-cli[\\/\\\\]conversations[\\/\\\\]${id}\\.db$`),
    );
    expect(ideDb).toMatch(
      new RegExp(`antigravity[\\/\\\\]conversations[\\/\\\\]${id}\\.db$`),
    );

    const brainDir = resolveBrainDirPath(id, "antigravity-cli");
    expect(brainDir).toMatch(
      new RegExp(`antigravity-cli[\\/\\\\]brain[\\/\\\\]${id}$`),
    );

    const transcript = resolveTranscriptPath(id, { full: false });
    expect(transcript).toMatch(new RegExp(`transcript\\.jsonl$`));

    const transcriptFull = resolveTranscriptPath(id, { full: true });
    expect(transcriptFull).toMatch(new RegExp(`transcript_full\\.jsonl$`));

    const lockPath = resolvePresenceLockPath(id);
    expect(lockPath).toMatch(new RegExp(`presence[\\/\\\\]${id}\\.lock$`));

    const annotPathCli = resolveAnnotationsPath(id, "antigravity-cli");
    expect(annotPathCli).toMatch(
      new RegExp(`antigravity-cli[\\/\\\\]annotations[\\/\\\\]${id}\\.pbtxt$`),
    );

    const annotPathIde = resolveAnnotationsPath(id, "antigravity");
    expect(annotPathIde).toMatch(
      new RegExp(`antigravity[\\/\\\\]annotations[\\/\\\\]${id}\\.pbtxt$`),
    );
  });

  it("should audit path verification accurately", () => {
    fs.mkdirSync(path.join(tempTestDir, "antigravity-cli"), {
      recursive: true,
    });
    fs.writeFileSync(path.join(tempTestDir, "projects.json"), "{}");

    const testPaths = getAntigravityPaths(tempTestDir);
    const audit = verifyPaths(testPaths);

    expect(audit.rootExists).toBe(true);
    expect(audit.projectsJsonExists).toBe(true);
    expect(audit.summariesDbExists).toBe(false);
    expect(audit.valid).toBe(false);
    expect(audit.missing).toContain(testPaths.cli.summariesDb);
  });
});
