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
} from "../../src/config/paths.js";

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
    const resolvedCustomRoot = path.resolve(customRoot);
    process.env.ANTIGRAVITY_DATA_DIR = customRoot;

    const paths = getAntigravityPaths();
    expect(paths.geminiRoot).toBe(resolvedCustomRoot);
    expect(paths.cli.summariesDb).toBe(
      path.join(
        resolvedCustomRoot,
        "antigravity-cli",
        "conversation_summaries.db",
      ),
    );
  });

  it("should respect explicit rootDir argument over environment variable", () => {
    process.env.ANTIGRAVITY_DATA_DIR = "/var/env-override";
    const explicitRoot = "/var/explicit-override";

    const paths = getAntigravityPaths(explicitRoot);
    expect(paths.geminiRoot).toBe(path.resolve(explicitRoot));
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

  it("should respect GEMINI_CLI_HOME and GEMINI_HOME precedence without doubling .gemini", () => {
    const cliHome = path.resolve("/tmp/gemini-cli-home");
    const pathsFromCliHome = getAntigravityPaths(undefined, {
      env: { GEMINI_CLI_HOME: cliHome, GEMINI_HOME: "/tmp/ignored" },
      homeDir: "/tmp/default-home",
    });
    expect(pathsFromCliHome.geminiRoot).toBe(path.join(cliHome, ".gemini"));
    expect(pathsFromCliHome.rootSource).toBe("env:GEMINI_CLI_HOME");

    const alreadyDotGemini = path.resolve("/tmp/custom/.gemini");
    const pathsNoDouble = getAntigravityPaths(undefined, {
      env: { GEMINI_CLI_HOME: alreadyDotGemini },
    });
    expect(pathsNoDouble.geminiRoot).toBe(alreadyDotGemini);

    const pathsFromGeminiHome = getAntigravityPaths(undefined, {
      env: { GEMINI_HOME: "/tmp/gemini-home" },
      homeDir: "/tmp/default-home",
    });
    expect(pathsFromGeminiHome.geminiRoot).toBe(
      path.resolve("/tmp/gemini-home/.gemini"),
    );
    expect(pathsFromGeminiHome.rootSource).toBe("env:GEMINI_HOME");

    const pathsFromAgyEnv = getAntigravityPaths(undefined, {
      env: {
        ANTIGRAVITY_DATA_DIR: "/tmp/agy-data",
        GEMINI_CLI_HOME: "/tmp/ignored-cli-home",
      },
    });
    expect(pathsFromAgyEnv.geminiRoot).toBe(path.resolve("/tmp/agy-data"));
    expect(pathsFromAgyEnv.rootSource).toBe("env:ANTIGRAVITY_DATA_DIR");

    const pathsExplicit = getAntigravityPaths("/tmp/explicit-dir", {
      env: { ANTIGRAVITY_DATA_DIR: "/tmp/ignored" },
    });
    expect(pathsExplicit.geminiRoot).toBe(path.resolve("/tmp/explicit-dir"));
    expect(pathsExplicit.rootSource).toBe("explicit");
  });

  it("should expose multi-surface paths and OS-specific state.vscdb candidates", () => {
    const linuxPaths = getAntigravityPaths(tempTestDir, {
      platform: "linux",
      homeDir: "/home/alice",
      env: { XDG_CONFIG_HOME: "/home/alice/.xdg-cfg" },
    });
    expect(linuxPaths.ideLegacy.root).toBe(
      path.join(path.resolve(tempTestDir), "antigravity-ide"),
    );
    expect(linuxPaths.backup.root).toBe(
      path.join(path.resolve(tempTestDir), "antigravity-backup"),
    );
    expect(linuxPaths.historyDir).toBe(
      path.join(path.resolve(tempTestDir), "history"),
    );
    expect(linuxPaths.configDir).toBe(
      path.join(path.resolve(tempTestDir), "config"),
    );
    expect(linuxPaths.ideStateDbCandidates).toContain(
      path.join(
        "/home/alice/.xdg-cfg",
        "Antigravity",
        "User",
        "globalStorage",
        "state.vscdb",
      ),
    );
    expect(linuxPaths.ideStateDbCandidates).toContain(
      path.join(
        "/home/alice/.xdg-cfg",
        "Antigravity IDE",
        "User",
        "globalStorage",
        "state.vscdb",
      ),
    );

    const macPaths = getAntigravityPaths(tempTestDir, {
      platform: "darwin",
      homeDir: "/Users/alice",
    });
    expect(macPaths.ideStateDbCandidates[0]).toContain("Application Support");
    expect(macPaths.ideStateDbCandidates.some((p) => p.includes("Antigravity IDE"))).toBe(
      true,
    );

    const winPaths = getAntigravityPaths(tempTestDir, {
      platform: "win32",
      homeDir: "C:\\Users\\alice",
      env: { APPDATA: "C:\\Users\\alice\\AppData\\Roaming" },
    });
    expect(
      winPaths.ideStateDbCandidates.some((p) =>
        p.includes("Antigravity IDE"),
      ),
    ).toBe(true);
  });

  it("should detect IDE-only surface and existing state.vscdb in verifyPaths", () => {
    fs.mkdirSync(path.join(tempTestDir, "antigravity", "conversations"), {
      recursive: true,
    });
    fs.mkdirSync(path.join(tempTestDir, "antigravity", "brain"), {
      recursive: true,
    });
    const fakeStateVscdb = path.join(
      tempTestDir,
      "fake-xdg",
      "Antigravity",
      "User",
      "globalStorage",
      "state.vscdb",
    );
    fs.mkdirSync(path.dirname(fakeStateVscdb), { recursive: true });
    fs.writeFileSync(fakeStateVscdb, "");

    const testPaths = getAntigravityPaths(tempTestDir, {
      platform: "linux",
      env: { XDG_CONFIG_HOME: path.join(tempTestDir, "fake-xdg") },
    });
    const audit = verifyPaths(testPaths);

    expect(audit.rootExists).toBe(true);
    expect(audit.surfaces.cli.exists).toBe(false);
    expect(audit.surfaces.ide.exists).toBe(true);
    expect(audit.hasAnySurface).toBe(true);
    expect(audit.cliBrainExists).toBe(false);
    expect(audit.cliPresenceExists).toBe(false);
    expect(audit.ideConversationsExists).toBe(true);
    expect(audit.ideBrainExists).toBe(true);
    expect(audit.ideStateVscdb).toBe(fakeStateVscdb);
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
