import path from "node:path";
import os from "node:os";
import fs from "node:fs";

function resolveGeminiHomeSubdir(rawHome) {
  const trimmed = typeof rawHome === "string" ? rawHome.trim() : "";
  if (!trimmed) return null;
  const resolved = path.resolve(trimmed);
  return path.basename(resolved) === ".gemini"
    ? resolved
    : path.join(resolved, ".gemini");
}

function buildIdeStateDbCandidates({
  platform = process.platform,
  homeDir = os.homedir(),
  env = process.env,
} = {}) {
  const pathImpl = platform === "win32" ? path.win32 : path;
  const appNames = ["Antigravity", "Antigravity IDE"];

  if (platform === "win32") {
    const appData =
      env.APPDATA || pathImpl.join(homeDir, "AppData", "Roaming");
    return appNames.map((name) =>
      pathImpl.join(appData, name, "User", "globalStorage", "state.vscdb"),
    );
  }

  if (platform === "darwin") {
    const appSupport = pathImpl.join(homeDir, "Library", "Application Support");
    return appNames.map((name) =>
      pathImpl.join(appSupport, name, "User", "globalStorage", "state.vscdb"),
    );
  }

  const xdgConfig = env.XDG_CONFIG_HOME || pathImpl.join(homeDir, ".config");
  return appNames.map((name) =>
    pathImpl.join(xdgConfig, name, "User", "globalStorage", "state.vscdb"),
  );
}

function resolveGeminiRoot(customRootDir, options = {}) {
  const env = options.env || process.env;
  const homeDir = options.homeDir || os.homedir();

  if (customRootDir && typeof customRootDir === "string" && customRootDir.trim()) {
    return {
      geminiRoot: path.resolve(customRootDir.trim()),
      rootSource: "explicit",
    };
  }
  if (env.ANTIGRAVITY_DATA_DIR && env.ANTIGRAVITY_DATA_DIR.trim()) {
    return {
      geminiRoot: path.resolve(env.ANTIGRAVITY_DATA_DIR.trim()),
      rootSource: "env:ANTIGRAVITY_DATA_DIR",
    };
  }
  const fromCliHome = resolveGeminiHomeSubdir(env.GEMINI_CLI_HOME);
  if (fromCliHome) {
    return {
      geminiRoot: fromCliHome,
      rootSource: "env:GEMINI_CLI_HOME",
    };
  }
  const fromGeminiHome = resolveGeminiHomeSubdir(env.GEMINI_HOME);
  if (fromGeminiHome) {
    return {
      geminiRoot: fromGeminiHome,
      rootSource: "env:GEMINI_HOME",
    };
  }
  return {
    geminiRoot: path.resolve(path.join(homeDir, ".gemini")),
    rootSource: "default-home",
  };
}

function buildSurfaceHierarchy(normalizedRoot, dirName) {
  const root = path.join(normalizedRoot, dirName);
  return {
    root,
    conversationsDir: path.join(root, "conversations"),
    brainDir: path.join(root, "brain"),
    annotationsDir: path.join(root, "annotations"),
    implicitDir: path.join(root, "implicit"),
    skillsDir: path.join(root, "skills"),
    knowledgeDir: path.join(root, "knowledge"),
  };
}

/**
 * Returns complete path hierarchy for Antigravity storage.
 * @param {string} [customRootDir]
 * @param {{ env?: NodeJS.ProcessEnv, homeDir?: string, platform?: string }} [options]
 * @returns {object}
 */
export function getAntigravityPaths(customRootDir, options = {}) {
  const env = options.env || process.env;
  const homeDir = options.homeDir || os.homedir();
  const platform = options.platform || process.platform;
  const { geminiRoot: normalizedRoot, rootSource } = resolveGeminiRoot(
    customRootDir,
    { env, homeDir },
  );

  return {
    geminiRoot: normalizedRoot,
    rootSource,
    projectsJson: path.join(normalizedRoot, "projects.json"),
    settingsJson: path.join(normalizedRoot, "settings.json"),
    stateJson: path.join(normalizedRoot, "state.json"),
    trustedFoldersJson: path.join(normalizedRoot, "trustedFolders.json"),
    configDir: path.join(normalizedRoot, "config"),
    historyDir: path.join(normalizedRoot, "history"),
    tmpDir: path.join(normalizedRoot, "tmp"),
    skillsDir: path.join(normalizedRoot, "skills"),
    ideStateDbCandidates: buildIdeStateDbCandidates({
      platform,
      homeDir,
      env,
    }),
    cli: {
      ...buildSurfaceHierarchy(normalizedRoot, "antigravity-cli"),
      summariesDb: path.join(
        normalizedRoot,
        "antigravity-cli",
        "conversation_summaries.db",
      ),
      presenceDir: path.join(normalizedRoot, "antigravity-cli", "presence"),
      worktreesDir: path.join(normalizedRoot, "antigravity-cli", "worktrees"),
      logDir: path.join(normalizedRoot, "antigravity-cli", "log"),
      cacheDir: path.join(normalizedRoot, "antigravity-cli", "cache"),
      crashesDir: path.join(normalizedRoot, "antigravity-cli", "crashes"),
      historyJsonl: path.join(
        normalizedRoot,
        "antigravity-cli",
        "history.jsonl",
      ),
      hubConfigJson: path.join(
        normalizedRoot,
        "antigravity-cli",
        "hub-config.json",
      ),
    },
    ide: buildSurfaceHierarchy(normalizedRoot, "antigravity"),
    ideLegacy: buildSurfaceHierarchy(normalizedRoot, "antigravity-ide"),
    backup: buildSurfaceHierarchy(normalizedRoot, "antigravity-backup"),
    hub: {
      root: path.join(normalizedRoot, "antigravity-hub"),
      hubDb: path.join(normalizedRoot, "antigravity-hub", "hub.db"),
      masterKey: path.join(normalizedRoot, "antigravity-hub", "master.key"),
      secretsSafe: path.join(normalizedRoot, "antigravity-hub", "secrets.safe"),
      rollbackDir: path.join(normalizedRoot, "antigravity-hub", "rollback"),
      stagingDir: path.join(normalizedRoot, "antigravity-hub", "staging"),
    },
  };
}

export const PATHS = getAntigravityPaths();

export function resolveConversationDbPath(
  conversationId,
  appDataDir = "antigravity-cli",
  rootDir,
) {
  const paths = getAntigravityPaths(rootDir);
  const targetDir =
    appDataDir === "antigravity"
      ? paths.ide.conversationsDir
      : paths.cli.conversationsDir;
  return path.join(targetDir, `${conversationId}.db`);
}

export function resolveBrainDirPath(
  conversationId,
  appDataDir = "antigravity-cli",
  rootDir,
) {
  const paths = getAntigravityPaths(rootDir);
  const targetDir =
    appDataDir === "antigravity" ? paths.ide.brainDir : paths.cli.brainDir;
  return path.join(targetDir, conversationId);
}

export function resolveTranscriptPath(conversationId, options = {}) {
  const { full = false, appDataDir = "antigravity-cli", rootDir } = options;
  const brainDir = resolveBrainDirPath(conversationId, appDataDir, rootDir);
  const fileName = full ? "transcript_full.jsonl" : "transcript.jsonl";
  return path.join(brainDir, ".system_generated", "logs", fileName);
}

export function resolvePresenceLockPath(conversationId, rootDir) {
  const paths = getAntigravityPaths(rootDir);
  return path.join(paths.cli.presenceDir, `${conversationId}.lock`);
}

export function resolveAnnotationsPath(
  conversationId,
  appDataDir = "antigravity-cli",
  rootDir,
) {
  const paths = getAntigravityPaths(rootDir);
  const targetDir =
    appDataDir === "antigravity"
      ? paths.ide.annotationsDir
      : paths.cli.annotationsDir;
  return path.join(targetDir, `${conversationId}.pbtxt`);
}

export function resolveImplicitPath(
  conversationId,
  appDataDir = "antigravity-cli",
  rootDir,
) {
  const paths = getAntigravityPaths(rootDir);
  const targetDir =
    appDataDir === "antigravity"
      ? paths.ide.implicitDir
      : paths.cli.implicitDir;
  return path.join(targetDir, `${conversationId}.pb`);
}

/**
 * Returns the 4 user skill roots for backup/inventory (excluding builtin/skills/).
 * Isolates ~/.agents/skills when rootDir or ANTIGRAVITY_DATA_DIR is overridden.
 * @param {{ rootDir?: string, homeDir?: string, agentsSkillsDir?: string }} [options]
 * @returns {Array<{ sourceRoot: string, dir: string }>}
 */
export function getBackupSkillRoots(options = {}) {
  const { rootDir, homeDir, agentsSkillsDir } = options;
  const paths = getAntigravityPaths(rootDir);
  const hasCustomRoot = Boolean(rootDir || process.env.ANTIGRAVITY_DATA_DIR);
  const resolvedAgentsDir = agentsSkillsDir
    ? path.resolve(agentsSkillsDir)
    : hasCustomRoot
      ? path.join(paths.geminiRoot, ".agents", "skills")
      : path.join(homeDir || os.homedir(), ".agents", "skills");

  return [
    {
      sourceRoot: "config-skills",
      dir: path.join(paths.geminiRoot, "config", "skills"),
    },
    { sourceRoot: "skills", dir: path.join(paths.geminiRoot, "skills") },
    { sourceRoot: "ide-skills", dir: paths.ide.skillsDir },
    { sourceRoot: "agents-skills", dir: resolvedAgentsDir },
  ];
}

export function verifyPaths(paths = PATHS) {
  const rootExists = fs.existsSync(paths.geminiRoot);
  const summariesDbExists = fs.existsSync(paths.cli.summariesDb);
  const projectsJsonExists = fs.existsSync(paths.projectsJson);
  const cliConvsExists = fs.existsSync(paths.cli.conversationsDir);
  const cliBrainExists = fs.existsSync(paths.cli.brainDir);
  const cliPresenceExists = fs.existsSync(paths.cli.presenceDir);
  const ideConvsExists = fs.existsSync(paths.ide.conversationsDir);
  const ideBrainExists = fs.existsSync(paths.ide.brainDir);

  const surfaces = {
    cli: {
      exists: fs.existsSync(paths.cli.root),
      root: paths.cli.root,
      summariesDbExists,
      conversationsExists: cliConvsExists,
      brainExists: cliBrainExists,
      presenceExists: cliPresenceExists,
    },
    ide: {
      exists: fs.existsSync(paths.ide.root),
      root: paths.ide.root,
      conversationsExists: ideConvsExists,
      brainExists: ideBrainExists,
    },
    ideLegacy: {
      exists: Boolean(paths.ideLegacy?.root && fs.existsSync(paths.ideLegacy.root)),
      root: paths.ideLegacy?.root || null,
    },
    backup: {
      exists: Boolean(paths.backup?.root && fs.existsSync(paths.backup.root)),
      root: paths.backup?.root || null,
    },
    hub: {
      exists: fs.existsSync(paths.hub.root),
      root: paths.hub.root,
      hubDbExists: fs.existsSync(paths.hub.hubDb),
    },
    config: {
      exists: Boolean(paths.configDir && fs.existsSync(paths.configDir)),
      root: paths.configDir || null,
    },
    history: {
      exists: Boolean(paths.historyDir && fs.existsSync(paths.historyDir)),
      root: paths.historyDir || null,
    },
  };

  const hasAnySurface =
    surfaces.cli.exists ||
    surfaces.ide.exists ||
    surfaces.ideLegacy.exists ||
    surfaces.history.exists;

  const ideStateVscdb =
    (paths.ideStateDbCandidates || []).find((candidate) =>
      fs.existsSync(candidate),
    ) || null;

  const missing = [];
  if (!rootExists) missing.push(paths.geminiRoot);
  if (!summariesDbExists) missing.push(paths.cli.summariesDb);
  if (!projectsJsonExists) missing.push(paths.projectsJson);
  if (!cliConvsExists) missing.push(paths.cli.conversationsDir);
  if (!cliBrainExists) missing.push(paths.cli.brainDir);

  return {
    valid: missing.length === 0,
    rootExists,
    rootSource: paths.rootSource || "default-home",
    summariesDbExists,
    projectsJsonExists,
    cliConversationsExists: cliConvsExists,
    cliBrainExists,
    cliPresenceExists,
    ideConversationsExists: ideConvsExists,
    ideBrainExists,
    ideStateVscdb,
    hasAnySurface,
    surfaces,
    missing,
  };
}
