import { getDb, getWritableDb } from "../db/connection.js";
import {
  getConversationDetails,
  exportConversation as exportConversationService,
  deleteConversation as deleteConversationService,
  launchTerminalSession,
  openSystemDirectory,
  openDirectoryInTerminal,
  validateTerminalCommand,
} from "../services/operationsService.js";
import { resolveWorkspacePath } from "../services/projectService.js";
import { pruneStalePresenceLocks } from "../services/presenceLockService.js";
import { getAntigravityPaths } from "../config/paths.js";
import { isValidConversationId } from "../utils/pathSecurity.js";
import { sendApiError } from "../utils/httpError.js";

export { isValidConversationId };

/**
 * Handles fetching single conversation details with operations links.
 */
export function getConversation(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidConversationId(id)) {
      return sendApiError(
        res,
        400,
        "INVALID_CONVERSATION_ID",
        "Invalid conversation ID format",
      );
    }

    const db =
      req.app.locals.db ||
      getDb(undefined, { rootDir: req.app.locals.rootDir });
    const details = getConversationDetails(db, id, {
      presenceLocks: req.app.locals.presenceLocks,
      rootDir: req.app.locals.rootDir,
      heldInodes: req.app.locals.heldInodes,
      procLocksPath: req.app.locals.procLocksPath,
    });

    if (!details) {
      return sendApiError(
        res,
        404,
        "CONVERSATION_NOT_FOUND",
        "Conversation not found",
      );
    }

    res.json(details);
  } catch (err) {
    next(err);
  }
}

/**
 * Handles exporting conversation transcript as Markdown or JSON.
 */
export async function exportConversation(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidConversationId(id)) {
      return sendApiError(
        res,
        400,
        "INVALID_CONVERSATION_ID",
        "Invalid conversation ID format",
      );
    }

    if (
      req.query.format !== undefined &&
      typeof req.query.format !== "string"
    ) {
      return sendApiError(
        res,
        400,
        "INVALID_EXPORT_FORMAT",
        "Unsupported export format: must be markdown or json",
      );
    }

    const format = (req.query.format || "markdown").toLowerCase();
    if (format !== "markdown" && format !== "json") {
      return sendApiError(
        res,
        400,
        "INVALID_EXPORT_FORMAT",
        `Unsupported export format: "${req.query.format}". Allowed formats: markdown, json`,
      );
    }

    const includeThinking =
      req.query.includeThinking !== "false" &&
      req.query.includeThinking !== false;
    const includeToolCalls =
      req.query.includeToolCalls !== "false" &&
      req.query.includeToolCalls !== false;
    const download =
      req.query.download !== "false" && req.query.download !== false;

    const db =
      req.app.locals.db ||
      getDb(undefined, { rootDir: req.app.locals.rootDir });
    const result = await exportConversationService(db, id, format, {
      includeThinking,
      includeToolCalls,
      presenceLocks: req.app.locals.presenceLocks,
      rootDir: req.app.locals.rootDir,
    });

    const ext = format === "json" ? "json" : "md";
    const filename = `conversation-${id}.${ext}`;
    const disposition = download
      ? `attachment; filename="${filename}"`
      : "inline";

    res.setHeader("Content-Disposition", disposition);

    if (format === "json") {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.json(result);
    } else {
      res.setHeader("Content-Type", "text/markdown; charset=utf-8");
      res.send(result);
    }
  } catch (err) {
    next(err);
  }
}

/**
 * Handles launching or generating terminal resume command.
 */
export function launchConversation(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidConversationId(id)) {
      return sendApiError(
        res,
        400,
        "INVALID_CONVERSATION_ID",
        "Invalid conversation ID format",
      );
    }

    const terminalCommand =
      req.body?.terminalCommand || req.query?.terminalCommand;
    if (terminalCommand !== undefined && terminalCommand !== "") {
      validateTerminalCommand(terminalCommand);
    }

    const db =
      req.app.locals.db ||
      getDb(undefined, { rootDir: req.app.locals.rootDir });
    const existing = db
      .prepare(
        "SELECT conversation_id, workspace_uris FROM conversation_summaries WHERE conversation_id = ?",
      )
      .get(id);

    if (!existing) {
      return sendApiError(
        res,
        404,
        "CONVERSATION_NOT_FOUND",
        "Conversation not found",
      );
    }

    const workspacePath = resolveWorkspacePath(existing.workspace_uris);

    const result = launchTerminalSession(id, {
      terminalCommand,
      workspacePath,
      rootDir: req.app.locals.rootDir,
      spawnFn: req.app.locals.spawnFn,
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
}

/**
 * Handles safe cascade deletion of a conversation.
 */
export function deleteConversation(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidConversationId(id)) {
      return sendApiError(
        res,
        400,
        "INVALID_CONVERSATION_ID",
        "Invalid conversation ID format",
      );
    }

    const force =
      req.query.force === "true" ||
      req.query.force === true ||
      req.body?.force === true ||
      req.body?.force === "true";
    const db =
      req.app.locals.db || getWritableDb({ rootDir: req.app.locals.rootDir });

    const result = deleteConversationService(db, id, {
      force,
      presenceLocks: req.app.locals.presenceLocks,
      rootDir: req.app.locals.rootDir,
      heldInodes: req.app.locals.heldInodes,
      procLocksPath: req.app.locals.procLocksPath,
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
}

/**
 * Handles pruning of stale presence lock files that are not held by active processes.
 */
export function prunePresenceLocks(req, res, next) {
  try {
    const rootDir = req.app.locals.rootDir;
    const paths = getAntigravityPaths(rootDir);
    const { dryRun } = req.body || {};

    // Never accept client-supplied heldInodes over HTTP; rely on kernel /proc/locks or app.locals test DI
    const options = {
      dryRun: Boolean(dryRun),
      heldInodes: req.app.locals.heldInodes,
      procLocksPath: req.app.locals.procLocksPath,
    };

    const result = pruneStalePresenceLocks(paths.cli.presenceDir, options);

    res.json({
      success: true,
      dryRun: Boolean(dryRun),
      prunedCount: result.pruned.length,
      prunedLocks: result.pruned,
      activeCount: result.active.length,
      activeLocks: result.active,
      total: result.total,
    });
  } catch (err) {
    next(err);
  }
}

function handleDirectoryAction(actionFn, req, res, next) {
  try {
    const { path: dirPath, terminalCommand } = req.body || {};
    if (!dirPath || typeof dirPath !== "string") {
      return sendApiError(
        res,
        400,
        "INVALID_PATH",
        "Path is required and must be a string",
      );
    }

    const result = actionFn(dirPath, {
      rootDir: req.app.locals.rootDir,
      spawnFn: req.app.locals.spawnFn,
      ...(typeof terminalCommand === "string" && terminalCommand.trim()
        ? { terminalCommand: terminalCommand.trim() }
        : {}),
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

/**
 * Handles opening a host directory in the OS file manager.
 * POST /api/operations/open-directory
 */
export function openDirectoryHandler(req, res, next) {
  return handleDirectoryAction(openSystemDirectory, req, res, next);
}

/**
 * Handles launching a terminal emulator inside a given directory.
 * POST /api/operations/open-terminal-directory
 */
export function openTerminalDirectoryHandler(req, res, next) {
  return handleDirectoryAction(openDirectoryInTerminal, req, res, next);
}
