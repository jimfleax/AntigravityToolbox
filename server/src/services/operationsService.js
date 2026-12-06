import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { PATHS, getAntigravityPaths } from "../config/paths.js";
import {
  resolveWorkspacePath,
  resolveProjectName,
  loadProjectsJson,
  loadProjectsMap,
} from "./projectService.js";
import { getConversationTranscript } from "./transcriptService.js";
import { isLockFileHeld } from "./presenceLockService.js";
import { getSystemConfig } from "./systemService.js";
import {
  buildTerminalArgs,
  detectTerminalsSync,
  findExecutableInPathSync,
} from "../config/terminalRegistry.js";
import { executeWriteTransaction } from "../db/connection.js";
import { tableExists } from "../db/sqliteHelpers.js";
import {
  assertCanonicalContainment,
  assertValidConversationId,
  resolveExistingEntryInDir,
} from "../utils/pathSecurity.js";
import { createHttpError } from "../utils/httpError.js";
import {
  ALLOWED_TERMINALS,
  ALLOWED_CLI_BINARIES,
  SHELL_METACHARS_REGEX,
  assertSafeWin32CmdValue,
  validateTerminalCommand,
  validateCliResumeTemplate,
  spawnDetachedProcess,
} from "../utils/commandSecurity.js";

export {
  ALLOWED_TERMINALS,
  ALLOWED_CLI_BINARIES,
  validateTerminalCommand,
  validateCliResumeTemplate,
};

/**
 * Generates the CLI resume command for a conversation ID.
 * @param {string} conversationId
 * @returns {string}
 */
export function generateResumeCommand(conversationId) {
  return `agy --conversation ${conversationId}`;
}

/**
 * Generates the deep link URI for a conversation ID.
 * @param {string} conversationId
 * @returns {string}
 */
export function generateDeepLink(conversationId) {
  return `conversation://${conversationId}`;
}

/**
 * Checks if a conversation is presence locked.
 * @param {string} conversationId
 * @param {object} options
 * @returns {boolean}
 */
export function isConversationLocked(conversationId, options = {}) {
  const safeId = assertValidConversationId(conversationId);
  if (
    options.presenceLocks &&
    typeof options.presenceLocks.has === "function"
  ) {
    return options.presenceLocks.has(safeId);
  }
  const paths = getAntigravityPaths(options.rootDir);
  const lockPath = resolveExistingEntryInDir(
    paths.cli.presenceDir,
    `${safeId}.lock`,
  );
  if (!lockPath) {
    return false;
  }

  let canonicalPresenceDir;
  try {
    canonicalPresenceDir = fs.realpathSync(paths.cli.presenceDir);
  } catch {
    return false;
  }
  const presencePrefix = canonicalPresenceDir.endsWith(path.sep)
    ? canonicalPresenceDir
    : canonicalPresenceDir + path.sep;
  if (!lockPath.startsWith(presencePrefix)) {
    throw createHttpError(
      403,
      "PATH_TRAVERSAL",
      "Access denied: presence lock path resolves outside allowed directory",
    );
  }
  if (!fs.existsSync(lockPath)) {
    return false;
  }

  const verifyLive = options.verifyLive !== false;
  if (!verifyLive) {
    return true;
  }
  return isLockFileHeld(lockPath, {
    allowedRoots: [paths.cli.presenceDir],
    heldInodes: options.heldInodes,
    procLocksPath: options.procLocksPath,
  });
}

/**
 * Retrieves full details for a single conversation.
 * @param {object} db
 * @param {string} conversationId
 * @param {object} [options]
 * @returns {object|null}
 */
export function getConversationDetails(db, conversationId, options = {}) {
  const safeId = assertValidConversationId(conversationId);
  const query = `
    SELECT 
      c.conversation_id, c.title, c.preview, c.step_count, c.last_modified_time,
      c.workspace_uris, c.status, c.project_id, c.agent_name, c.parent_conversation_id,
      c.nesting_depth, c.killed, c.not_fully_idle, c.last_user_input_time, c.app_data_dir, c.group_id,
      COALESCE(cc.child_count, 0) as child_count
    FROM conversation_summaries c
    LEFT JOIN (
      SELECT parent_conversation_id, COUNT(*) as child_count 
      FROM conversation_summaries 
      WHERE parent_conversation_id != '' 
      GROUP BY parent_conversation_id
    ) cc ON c.conversation_id = cc.parent_conversation_id
    WHERE c.conversation_id = ?
  `;

  const row = db.prepare(query).get(safeId);
  if (!row) {
    return null;
  }

  const projectsJsonPath = options.rootDir
    ? getAntigravityPaths(options.rootDir).projectsJson
    : PATHS.projectsJson;
  const projectsJson = loadProjectsJson(projectsJsonPath);
  const wsPath = resolveWorkspacePath(row.workspace_uris);
  const projectName = resolveProjectName(wsPath, row.project_id, projectsJson);
  const hasLock = isConversationLocked(safeId, options);

  let parsedUris;
  try {
    parsedUris = JSON.parse(row.workspace_uris || "[]");
  } catch {
    parsedUris = [];
  }

  return {
    conversation_id: row.conversation_id,
    title: row.title || row.preview || "Untitled Conversation",
    preview: row.preview || "",
    step_count: row.step_count,
    last_modified_time: row.last_modified_time,
    last_user_input_time: row.last_user_input_time,
    workspace_uris: parsedUris,
    workspace_path: wsPath,
    project_name: projectName,
    project_id: row.project_id,
    app_data_dir: row.app_data_dir,
    source: row.app_data_dir === "antigravity-cli" ? "cli" : "ide",
    status: row.status,
    killed: Boolean(row.killed),
    not_fully_idle: Boolean(row.not_fully_idle),
    nesting_depth: row.nesting_depth,
    parent_conversation_id: row.parent_conversation_id,
    child_count: row.child_count,
    has_presence_lock: hasLock,
    operations: {
      resume_command: generateResumeCommand(row.conversation_id),
      deep_link: generateDeepLink(row.conversation_id),
      export_urls: {
        markdown: `/api/conversations/${row.conversation_id}/export?format=markdown`,
        json: `/api/conversations/${row.conversation_id}/export?format=json`,
      },
    },
  };
}

/**
 * Parses transcript turns from disk logs.
 * @param {string} conversationId
 * @param {object} [options]
 * @returns {Promise<object>}
 */
export async function parseTranscriptTurns(conversationId, options = {}) {
  return getConversationTranscript(conversationId, {
    format: "turns",
    ...options,
  });
}

/**
 * Formats transcript into GitHub Flavored Markdown.
 * @param {object} metadata
 * @param {Array<object>} turns
 * @param {object} [options]
 * @returns {string}
 */
export function formatMarkdownExport(metadata, turns = [], options = {}) {
  const { includeThinking = true, includeToolCalls = true } = options;

  const header = [
    `# ${metadata.title || "Antigravity Conversation"}`,
    "",
    `- **Conversation ID:** \`${metadata.conversation_id}\``,
    `- **Project:** ${metadata.project_name || "Unknown"}`,
    `- **Workspace:** \`${metadata.workspace_path || "Unknown"}\``,
    `- **Last Modified:** ${metadata.last_modified_time || "Unknown"}`,
    `- **Turn Count:** ${metadata.step_count ?? turns.length}`,
    `- **Resume Command:** \`${metadata.operations?.resume_command || generateResumeCommand(metadata.conversation_id)}\``,
    "",
    "---",
    "",
  ].join("\n");

  const turnSections = turns.map((turn, idx) => {
    const turnNum = idx + 1;
    const roleCapitalized = turn.role
      ? turn.role.charAt(0).toUpperCase() + turn.role.slice(1)
      : "Turn";
    const timestamp = turn.timestamp || turn.created_at;
    const title = timestamp
      ? `### Turn ${turnNum} • ${roleCapitalized} (${timestamp})`
      : `### Turn ${turnNum} • ${roleCapitalized}`;

    const parts = [title, ""];

    if (turn.role === "user") {
      const prompt = (turn.clean_prompt || turn.content || "").trim();
      parts.push(prompt);
    } else if (turn.role === "assistant") {
      if (includeThinking && turn.thinking) {
        const thinkingText = Array.isArray(turn.thinking)
          ? turn.thinking.join("\n\n").trim()
          : String(turn.thinking).trim();

        if (thinkingText) {
          parts.push("<details>");
          parts.push("<summary>Thinking Process</summary>");
          parts.push("");
          parts.push(thinkingText);
          parts.push("");
          parts.push("</details>");
          parts.push("");
        }
      }

      if (turn.content) {
        parts.push(turn.content.trim());
      }

      if (includeToolCalls && turn.tool_calls && turn.tool_calls.length > 0) {
        parts.push("");
        parts.push("#### Tool Calls:");
        for (const tc of turn.tool_calls) {
          parts.push(`- **\`${tc.name}\`**`);
          parts.push("  ```json");
          const jsonStr = JSON.stringify(tc.args || {}, null, 2);
          const indented = jsonStr
            .split("\n")
            .map((l) => `  ${l}`)
            .join("\n");
          parts.push(indented);
          parts.push("  ```");
        }
      }
    } else {
      if (turn.content) {
        parts.push(turn.content.trim());
      }
    }

    return parts.join("\n");
  });

  return `${header}${turnSections.join("\n\n---\n\n")}\n`;
}

/**
 * Formats transcript into versioned JSON export payload.
 * @param {object} metadata
 * @param {Array<object>} turns
 * @param {object} [options]
 * @returns {object}
 */
export function formatJsonExport(metadata, turns = [], options = {}) {
  const {
    includeThinking = true,
    includeToolCalls = true,
    exportedAt,
  } = options;

  return {
    version: "1.0",
    exported_at: exportedAt || new Date().toISOString(),
    metadata: {
      conversation_id: metadata.conversation_id,
      title: metadata.title || "",
      preview: metadata.preview || "",
      step_count: metadata.step_count ?? turns.length,
      project_name: metadata.project_name || "",
      project_id: metadata.project_id || "",
      workspace_path: metadata.workspace_path || "",
      last_modified_time: metadata.last_modified_time || "",
      source: metadata.source || "cli",
      resume_command:
        metadata.operations?.resume_command ||
        generateResumeCommand(metadata.conversation_id),
      deep_link:
        metadata.operations?.deep_link ||
        generateDeepLink(metadata.conversation_id),
    },
    turns: turns.map((t, idx) => {
      if (t.role === "user") {
        return {
          step_index: t.step_index ?? idx,
          role: "user",
          created_at: t.timestamp || t.created_at || "",
          content: (t.clean_prompt || t.content || "").trim(),
          raw_content: t.content || "",
        };
      }

      if (t.role === "assistant") {
        const turnObj = {
          step_index: t.step_index ?? idx,
          role: "assistant",
          created_at: t.timestamp || t.created_at || "",
        };

        if (includeThinking && t.thinking) {
          const thinkingText = Array.isArray(t.thinking)
            ? t.thinking.join("\n")
            : String(t.thinking);
          if (thinkingText) {
            turnObj.thinking = thinkingText;
          }
        }

        turnObj.content = t.content || "";

        if (includeToolCalls && t.tool_calls && t.tool_calls.length > 0) {
          turnObj.tool_calls = t.tool_calls.map((tc) => ({
            name: tc.name,
            args: tc.args,
          }));
        }

        return turnObj;
      }

      return {
        step_index: t.step_index ?? idx,
        role: t.role || "system",
        created_at: t.timestamp || t.created_at || "",
        content: t.content || "",
      };
    }),
  };
}

/**
 * Exports a conversation in markdown or json format.
 * @param {object} db
 * @param {string} conversationId
 * @param {string} format
 * @param {object} [options]
 * @returns {Promise<string|object>}
 */
export async function exportConversation(
  db,
  conversationId,
  format = "markdown",
  options = {},
) {
  const normFormat = (format || "markdown").toLowerCase();
  if (normFormat !== "markdown" && normFormat !== "json") {
    const error = new Error(
      `Unsupported export format: "${format}". Allowed formats: markdown, json`,
    );
    error.code = "INVALID_EXPORT_FORMAT";
    error.status = 400;
    throw error;
  }

  const metadata = getConversationDetails(db, conversationId, options);
  if (!metadata) {
    const error = new Error(`Conversation ${conversationId} not found`);
    error.code = "CONVERSATION_NOT_FOUND";
    error.status = 404;
    throw error;
  }

  let transcript;
  try {
    transcript = await getConversationTranscript(conversationId, options);
  } catch (err) {
    if (err.code === "TRANSCRIPT_NOT_FOUND" || err.status === 404) {
      const error = new Error(
        `Transcript not found for conversation ${conversationId}`,
      );
      error.code = "TRANSCRIPT_NOT_FOUND";
      error.status = 404;
      throw error;
    }
    throw err;
  }

  const turns = transcript?.turns || [];

  if (normFormat === "json") {
    return formatJsonExport(metadata, turns, options);
  }

  return formatMarkdownExport(metadata, turns, options);
}

/**
 * Safely cascades deletion of a conversation across SQLite and filesystem.
 * @param {object} db
 * @param {string} conversationId
 * @param {object} [options]
 * @returns {object}
 */
export function deleteConversation(db, conversationId, options = {}) {
  const safeId = assertValidConversationId(conversationId);
  // 1. Verify conversation existence
  const existing = db
    .prepare(
      "SELECT conversation_id FROM conversation_summaries WHERE conversation_id = ?",
    )
    .get(safeId);
  if (!existing) {
    const error = new Error(`Conversation ${safeId} not found`);
    error.code = "CONVERSATION_NOT_FOUND";
    error.status = 404;
    throw error;
  }
  const verifiedId = assertValidConversationId(existing.conversation_id);

  // 2. Presence lock check
  const locked = isConversationLocked(verifiedId, options);
  if (locked && options.force !== true) {
    const error = new Error(
      "Conversation is actively running with a presence lock. Pass force: true to delete.",
    );
    error.code = "PRESENCE_LOCKED";
    error.status = 409;
    throw error;
  }

  // 3. Pre-resolve disk purge targets cleanly before mutating SQLite
  const paths = getAntigravityPaths(options.rootDir);
  const candidateTargets = [];
  for (const surface of [paths.cli, paths.ide]) {
    for (const ext of [".db", ".db-wal", ".db-shm", ".pb"]) {
      candidateTargets.push({
        baseDir: surface.conversationsDir,
        entryName: `${verifiedId}${ext}`,
        kind: "file",
      });
    }
    candidateTargets.push({
      baseDir: surface.annotationsDir,
      entryName: `${verifiedId}.pbtxt`,
      kind: "file",
    });
    candidateTargets.push({
      baseDir: surface.brainDir,
      entryName: verifiedId,
      kind: "dir",
    });
  }
  candidateTargets.push({
    baseDir: paths.cli.presenceDir,
    entryName: `${verifiedId}.lock`,
    kind: "file",
  });

  const resolvedPurgeTargets = [];
  for (const target of candidateTargets) {
    const resolvedEntry = resolveExistingEntryInDir(
      target.baseDir,
      target.entryName,
    );
    if (resolvedEntry) {
      resolvedPurgeTargets.push({
        targetPath: resolvedEntry,
        allowedRoots: [target.baseDir],
        kind: target.kind,
      });
    }
  }

  // 4. Atomic SQLite Transaction
  let summariesDeleted = 0;
  let ftsDeleted = 0;
  let parentsDeleted = 0;

  const performDbDeletes = () => {
    const summariesRes = db
      .prepare("DELETE FROM conversation_summaries WHERE conversation_id = ?")
      .run(verifiedId);
    summariesDeleted = summariesRes?.changes ?? 1;

    if (tableExists(db, "conversations_fts")) {
      const ftsRes = db
        .prepare("DELETE FROM conversations_fts WHERE conversation_id = ?")
        .run(verifiedId);
      ftsDeleted = ftsRes?.changes ?? 0;
    }

    if (tableExists(db, "conversation_parents")) {
      const parentsRes = db
        .prepare(
          "DELETE FROM conversation_parents WHERE conversation_id = ? OR parent_id = ?",
        )
        .run(verifiedId, verifiedId);
      parentsDeleted = parentsRes?.changes ?? 0;
    }
  };

  if (typeof db.transaction === "function") {
    executeWriteTransaction(performDbDeletes, { db });
  } else {
    performDbDeletes();
  }

  // 5. Filesystem Purge
  const deletedFiles = [];
  const deletedDirs = [];

  const removeWithWarn = (targetPath, opts, allowedRoots = []) => {
    const safeTarget = path.resolve(targetPath);
    const canonicalRoots = getCanonicalExistingRoots(allowedRoots);

    for (const root of canonicalRoots) {
      const prefix = root.endsWith(path.sep) ? root : root + path.sep;
      if (safeTarget.startsWith(prefix)) {
        try {
          if (!fs.existsSync(safeTarget)) {
            return false;
          }
          fs.rmSync(safeTarget, opts);
          return true;
        } catch (err) {
          if (err && err.code !== "ENOENT") {
            console.warn(
              `[operationsService] Failed to delete "${safeTarget}": ${err.message}`,
            );
          }
          return false;
        }
      }
    }

    throw createHttpError(
      403,
      "PATH_TRAVERSAL",
      `Access denied: deletion target "${targetPath}" resolves outside allowed directories`,
    );
  };

  for (const item of resolvedPurgeTargets) {
    const rmOpts =
      item.kind === "dir"
        ? { recursive: true, force: true }
        : { force: true };
    if (removeWithWarn(item.targetPath, rmOpts, item.allowedRoots)) {
      if (item.kind === "dir") {
        deletedDirs.push(item.targetPath);
      } else {
        deletedFiles.push(item.targetPath);
      }
    }
  }

  // If in-memory presenceLocks Set was provided, remove ID
  if (
    options.presenceLocks &&
    typeof options.presenceLocks.delete === "function"
  ) {
    options.presenceLocks.delete(verifiedId);
  }

  return {
    success: true,
    conversation_id: verifiedId,
    deleted: {
      database: {
        conversation_summaries: summariesDeleted,
        conversations_fts: ftsDeleted,
        conversation_parents: parentsDeleted,
      },
      files: deletedFiles,
      directories: deletedDirs,
    },
  };
}

const TERMINATOR_ARGS = new Set(["--", "-e", "-x"]);

/**
 * Resolves terminal executable + arguments from options, sysConfig, $TERMINAL, or OS defaults.
 */
function resolveTerminalInvocation(
  options,
  sysConfig,
  {
    command = "",
    cliTokens = [],
    directoryPath = "",
    defaultLinuxFallback = null,
    includeLaunchArgs = false,
  } = {},
) {
  const platform = options.platform || process.platform;
  const env = options.env || process.env;
  let effectiveTerminalCommand = options.terminalCommand;
  if (
    !effectiveTerminalCommand &&
    sysConfig.terminal_emulator === "custom" &&
    sysConfig.custom_terminal_command
  ) {
    effectiveTerminalCommand = sysConfig.custom_terminal_command;
  }

  if (effectiveTerminalCommand) {
    const validated = validateTerminalCommand(effectiveTerminalCommand);
    if (validated.args.length === 0) {
      return {
        bin: validated.bin,
        args: buildTerminalArgs(validated.bin, {
          cliTokens,
          directoryPath,
          includeLaunchArgs,
        }),
      };
    }
    const args = [...validated.args];
    if (includeLaunchArgs && TERMINATOR_ARGS.has(args[args.length - 1])) {
      args.push(...cliTokens);
    } else if (!includeLaunchArgs && TERMINATOR_ARGS.has(args[args.length - 1])) {
      args.pop();
      if (validated.bin === "ghostty" && directoryPath) {
        args.push(`--working-directory=${directoryPath}`);
      }
    }
    return { bin: validated.bin, args };
  }

  if (
    sysConfig.terminal_emulator &&
    sysConfig.terminal_emulator !== "auto" &&
    sysConfig.terminal_emulator !== "custom"
  ) {
    const validated = validateTerminalCommand(sysConfig.terminal_emulator);
    return {
      bin: validated.bin,
      args: buildTerminalArgs(validated.bin, {
        cliTokens,
        directoryPath,
        includeLaunchArgs,
      }),
    };
  }

  if (env.TERMINAL) {
    try {
      const validated = validateTerminalCommand(env.TERMINAL, {
        allowPathBasename: true,
      });
      if (findExecutableInPathSync(validated.bin, { platform, env })) {
        return {
          bin: validated.bin,
          args: buildTerminalArgs(validated.bin, {
            cliTokens,
            directoryPath,
            includeLaunchArgs,
          }),
        };
      }
    } catch {
      // Ignore invalid $TERMINAL and fall back to host detection
    }
  }

  if (platform === "darwin") {
    const detectedApp =
      detectTerminalsSync({ platform, env }).detected || "Terminal";
    return {
      bin: "open",
      args:
        directoryPath && !includeLaunchArgs
          ? ["-a", detectedApp, directoryPath]
          : ["-a", detectedApp],
    };
  }

  if (platform === "win32") {
    const detectedWin = detectTerminalsSync({ platform, env }).detected;
    if (detectedWin === "wt.exe") {
      return {
        bin: "wt.exe",
        args: buildTerminalArgs("wt.exe", {
          cliTokens,
          directoryPath,
          includeLaunchArgs,
        }),
      };
    }
    const safeDir = directoryPath
      ? assertSafeWin32CmdValue(directoryPath, "directory path")
      : "";
    const startArgs = safeDir
      ? ["/c", "start", "", "/D", safeDir, "cmd.exe"]
      : ["/c", "start", "cmd.exe"];
    if (includeLaunchArgs && command) {
      startArgs.push("/k", assertSafeWin32CmdValue(command, "launch command"));
    }
    return {
      bin: "cmd.exe",
      args: startArgs,
    };
  }

  const detected =
    detectTerminalsSync({ platform, env }).detected || defaultLinuxFallback;
  if (!detected) {
    return { bin: null, args: [] };
  }
  return {
    bin: detected,
    args: buildTerminalArgs(detected, {
      cliTokens,
      directoryPath,
      includeLaunchArgs,
    }),
  };
}

/**
 * Launches or generates terminal session resume instruction.
 * @param {string} conversationId
 * @param {object} [options]
 * @returns {object}
 */
export function launchTerminalSession(conversationId, options = {}) {
  assertValidConversationId(conversationId);

  const sysConfig = getSystemConfig(options.rootDir);
  const template =
    options.template ||
    sysConfig.cli_resume_template ||
    "agy --conversation {id}";
  const validatedTemplate = validateCliResumeTemplate(template);

  const workspacePath = options.workspacePath || "";
  if (
    template.includes("{workspace}") &&
    workspacePath &&
    SHELL_METACHARS_REGEX.test(workspacePath)
  ) {
    const error = new Error("Workspace path contains unsafe shell characters");
    error.status = 400;
    error.code = "INVALID_PATH";
    throw error;
  }

  const cliArgs = validatedTemplate.args.map((arg) =>
    arg
      .replaceAll("{id}", conversationId)
      .replaceAll("{workspace}", workspacePath),
  );
  const cliTokens = [validatedTemplate.bin, ...cliArgs];
  const command = cliTokens.join(" ");
  const uri = generateDeepLink(conversationId);

  const { terminalCommand, spawnFn = spawn, detectTerminal = true } = options;

  if (terminalCommand !== undefined && terminalCommand !== "") {
    validateTerminalCommand(terminalCommand);
  }

  if (detectTerminal === false) {
    return {
      success: true,
      conversation_id: conversationId,
      command,
      uri,
      spawned: false,
      message: "Terminal emulator not detected",
    };
  }

  const cwdMode = sysConfig.launch_cwd_mode || "workspace";
  const launchCwd =
    cwdMode === "current" || cwdMode === "hub"
      ? process.cwd()
      : workspacePath || process.cwd();

  const { bin: termBin, args: termArgs } = resolveTerminalInvocation(
    options,
    sysConfig,
    {
      command,
      cliTokens,
      directoryPath: launchCwd,
      includeLaunchArgs: true,
    },
  );

  if (!termBin) {
    return {
      success: true,
      conversation_id: conversationId,
      command,
      uri,
      spawned: false,
      message: "Terminal emulator not detected",
    };
  }

  try {
    const child = spawnDetachedProcess(spawnFn, termBin, termArgs, {
      cwd: launchCwd,
    });
    return {
      success: true,
      conversation_id: conversationId,
      command,
      uri,
      spawned: true,
      pid: child?.pid || null,
      terminal: termBin,
    };
  } catch (err) {
    return {
      success: true,
      conversation_id: conversationId,
      command,
      uri,
      spawned: false,
      message: err.message,
    };
  }
}

function getAllowedDirectoryRoots(options = {}) {
  const projectsJsonPath = options.rootDir
    ? getAntigravityPaths(options.rootDir).projectsJson
    : PATHS.projectsJson;
  const projectRoots = Object.keys(loadProjectsMap(projectsJsonPath));

  return [
    os.homedir(),
    os.tmpdir(),
    options.rootDir ? path.resolve(options.rootDir) : PATHS.geminiRoot,
    ...projectRoots,
  ].map((p) => path.resolve(p));
}

function getCanonicalExistingRoots(roots) {
  const canonical = [];
  for (const r of roots) {
    try {
      canonical.push(fs.realpathSync(r));
    } catch {
      // Ignore non-existent configured roots
    }
  }
  return canonical;
}

/**
 * Reconstructs a verified canonical path downward from an untainted canonical root
 * using fs.readdirSync-backed entry matching via resolveExistingEntryInDir.
 * @param {string} canonicalPath
 * @param {string[]} allowedRoots
 * @param {string} rawDirPath
 * @returns {string}
 */
function resolveDirectoryFromCanonicalRoots(
  canonicalPath,
  allowedRoots,
  rawDirPath,
) {
  const canonicalRoots = getCanonicalExistingRoots(allowedRoots);
  const resolvedCanonical = path.resolve(canonicalPath);

  let bestRoot = null;
  for (const root of canonicalRoots) {
    const prefix = root.endsWith(path.sep) ? root : root + path.sep;
    if (resolvedCanonical === root || resolvedCanonical.startsWith(prefix)) {
      if (!bestRoot || root.length > bestRoot.length) {
        bestRoot = root;
      }
    }
  }

  if (!bestRoot) {
    throw createHttpError(
      403,
      "PATH_TRAVERSAL",
      `Access denied: path "${rawDirPath}" is outside allowed boundaries`,
    );
  }

  if (resolvedCanonical === bestRoot) {
    return bestRoot;
  }

  const rel = path.relative(bestRoot, resolvedCanonical);
  const segments = rel ? rel.split(path.sep).filter(Boolean) : [];
  let cursor = bestRoot;

  for (const seg of segments) {
    const next = resolveExistingEntryInDir(cursor, seg);
    if (!next) {
      throw createHttpError(
        404,
        "DIRECTORY_NOT_FOUND",
        `Directory not found: "${rawDirPath}"`,
      );
    }
    cursor = next;
  }

  return cursor;
}

/**
 * Validates that dirPath exists, is a directory, and is within allowed security boundaries.
 * @param {string} dirPath
 * @param {object} [options]
 * @returns {string} normalized absolute path
 */
function validateDirectoryAccess(dirPath, options = {}) {
  if (!dirPath || typeof dirPath !== "string") {
    const error = new Error("Path is required and must be a string");
    error.status = 400;
    error.code = "INVALID_PATH";
    throw error;
  }

  const allowedRoots = getAllowedDirectoryRoots(options);

  const canonical = assertCanonicalContainment(dirPath, allowedRoots, {
    lexicalErrorCode: "FORBIDDEN_PATH",
    lexicalErrorMessage: `Access denied: path "${dirPath}" is outside allowed boundaries`,
    notFoundCode: "DIRECTORY_NOT_FOUND",
    notFoundMessage: `Directory not found: "${dirPath}"`,
  });

  const verifiedPath = resolveDirectoryFromCanonicalRoots(
    canonical,
    allowedRoots,
    dirPath,
  );

  let stat;
  try {
    stat = fs.statSync(verifiedPath);
  } catch {
    const error = new Error(`Unable to access path: "${dirPath}"`);
    error.status = 400;
    error.code = "PATH_ACCESS_ERROR";
    throw error;
  }

  if (!stat.isDirectory()) {
    const error = new Error(`Path is not a directory: "${dirPath}"`);
    error.status = 400;
    error.code = "NOT_A_DIRECTORY";
    throw error;
  }

  return verifiedPath;
}

/**
 * Opens a local directory in the host platform file manager.
 * @param {string} dirPath
 * @param {object} [options]
 * @returns {object}
 */
export function openSystemDirectory(dirPath, options = {}) {
  const normalized = validateDirectoryAccess(dirPath, options);
  const spawnFn = options.spawnFn || spawn;
  const platform = options.platform || process.platform;

  let cmd;
  let args;

  if (platform === "darwin") {
    cmd = "open";
    args = [normalized];
  } else if (platform === "win32") {
    cmd = "explorer";
    args = [normalized];
  } else {
    // Linux and default
    cmd = "xdg-open";
    args = [normalized];
  }

  try {
    spawnDetachedProcess(spawnFn, cmd, args);
    return {
      success: true,
      path: normalized,
      platform,
      command: `${cmd} ${args.join(" ")}`,
    };
  } catch (err) {
    return {
      success: false,
      path: normalized,
      platform,
      message: err.message,
    };
  }
}

/**
 * Launches user's configured terminal emulator with cwd set to target directory.
 * @param {string} dirPath
 * @param {object} [options]
 * @returns {object}
 */
export function openDirectoryInTerminal(dirPath, options = {}) {
  const normalized = validateDirectoryAccess(dirPath, options);
  const sysConfig = getSystemConfig(options.rootDir);
  const spawnFn = options.spawnFn || spawn;

  const { bin: termBin, args: termArgs } = resolveTerminalInvocation(
    options,
    sysConfig,
    {
      directoryPath: normalized,
      defaultLinuxFallback: "x-terminal-emulator",
      includeLaunchArgs: false,
    },
  );

  if (!termBin) {
    return {
      success: false,
      path: normalized,
      message: "Terminal emulator not detected",
    };
  }

  const safeNormalized = resolveDirectoryFromCanonicalRoots(
    normalized,
    getAllowedDirectoryRoots(options),
    dirPath,
  );

  try {
    const child = spawnDetachedProcess(spawnFn, termBin, termArgs, {
      cwd: safeNormalized,
    });
    return {
      success: true,
      path: safeNormalized,
      terminal: termBin,
      pid: child?.pid || null,
    };
  } catch (err) {
    return {
      success: false,
      path: safeNormalized,
      terminal: termBin,
      message: err.message,
    };
  }
}
