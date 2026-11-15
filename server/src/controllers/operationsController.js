import { getDb, getWritableDb } from '../db/connection.js';
import {
  getConversationDetails,
  exportConversation as exportConversationService,
  deleteConversation as deleteConversationService,
  launchTerminalSession,
  openSystemDirectory,
  openDirectoryInTerminal
} from '../services/operationsService.js';
import { resolveWorkspacePath } from '../services/projectService.js';
import { pruneStalePresenceLocks } from '../services/presenceLockService.js';
import { getAntigravityPaths } from '../config/paths.js';

const ID_REGEX = /^[a-zA-Z0-9_-]+$/;

/**
 * Validates conversation ID to prevent path traversal and malformed requests.
 * @param {string} id
 * @returns {boolean}
 */
export function isValidConversationId(id) {
  return typeof id === 'string' && ID_REGEX.test(id);
}

/**
 * Handles fetching single conversation details with operations links.
 */
export function getConversation(req, res, next) {
  try {
    const { id } = req.params;

    if (!isValidConversationId(id)) {
      return res.status(400).json({
        error: {
          message: 'Invalid conversation ID format',
          code: 'INVALID_CONVERSATION_ID'
        }
      });
    }

    const db = req.app.locals.db || getDb();
    const details = getConversationDetails(db, id, {
      presenceLocks: req.app.locals.presenceLocks,
      rootDir: req.app.locals.rootDir
    });

    if (!details) {
      return res.status(404).json({
        error: {
          message: 'Conversation not found',
          code: 'CONVERSATION_NOT_FOUND'
        }
      });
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
      return res.status(400).json({
        error: {
          message: 'Invalid conversation ID format',
          code: 'INVALID_CONVERSATION_ID'
        }
      });
    }

    const format = (req.query.format || 'markdown').toLowerCase();
    if (format !== 'markdown' && format !== 'json') {
      return res.status(400).json({
        error: {
          message: `Unsupported export format: "${req.query.format}". Allowed formats: markdown, json`,
          code: 'INVALID_EXPORT_FORMAT'
        }
      });
    }

    const includeThinking = req.query.includeThinking !== 'false' && req.query.includeThinking !== false;
    const includeToolCalls = req.query.includeToolCalls !== 'false' && req.query.includeToolCalls !== false;
    const download = req.query.download !== 'false' && req.query.download !== false;

    const db = req.app.locals.db || getDb();
    const result = await exportConversationService(db, id, format, {
      includeThinking,
      includeToolCalls,
      presenceLocks: req.app.locals.presenceLocks,
      rootDir: req.app.locals.rootDir
    });

    const ext = format === 'json' ? 'json' : 'md';
    const filename = `conversation-${id}.${ext}`;
    const disposition = download ? `attachment; filename="${filename}"` : 'inline';

    res.setHeader('Content-Disposition', disposition);

    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.json(result);
    } else {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.send(result);
    }
  } catch (err) {
    if (err.status === 404 || err.code === 'CONVERSATION_NOT_FOUND' || err.code === 'TRANSCRIPT_NOT_FOUND') {
      return res.status(404).json({
        error: {
          message: err.message,
          code: err.code || 'CONVERSATION_NOT_FOUND'
        }
      });
    }

    if (err.status === 400 || err.code === 'INVALID_EXPORT_FORMAT') {
      return res.status(400).json({
        error: {
          message: err.message,
          code: err.code || 'INVALID_EXPORT_FORMAT'
        }
      });
    }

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
      return res.status(400).json({
        error: {
          message: 'Invalid conversation ID format',
          code: 'INVALID_CONVERSATION_ID'
        }
      });
    }

    const db = req.app.locals.db || getDb();
    const existing = db.prepare('SELECT conversation_id, workspace_uris FROM conversation_summaries WHERE conversation_id = ?').get(id);

    if (!existing) {
      return res.status(404).json({
        error: {
          message: 'Conversation not found',
          code: 'CONVERSATION_NOT_FOUND'
        }
      });
    }

    const terminalCommand = req.body?.terminalCommand || req.query?.terminalCommand;
    const workspacePath = resolveWorkspacePath(existing.workspace_uris);

    const result = launchTerminalSession(id, {
      terminalCommand,
      workspacePath,
      rootDir: req.app.locals.rootDir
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
      return res.status(400).json({
        error: {
          message: 'Invalid conversation ID format',
          code: 'INVALID_CONVERSATION_ID'
        }
      });
    }

    const force = req.query.force === 'true' || req.query.force === true || req.body?.force === true || req.body?.force === 'true';
    const db = req.app.locals.db || getWritableDb({ rootDir: req.app.locals.rootDir });

    const result = deleteConversationService(db, id, {
      force,
      presenceLocks: req.app.locals.presenceLocks,
      rootDir: req.app.locals.rootDir
    });

    res.json(result);
  } catch (err) {
    if (err.status === 409 || err.code === 'PRESENCE_LOCKED') {
      return res.status(409).json({
        error: {
          message: err.message,
          code: 'PRESENCE_LOCKED'
        }
      });
    }

    if (err.status === 404 || err.code === 'CONVERSATION_NOT_FOUND') {
      return res.status(404).json({
        error: {
          message: err.message,
          code: 'CONVERSATION_NOT_FOUND'
        }
      });
    }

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
    const { dryRun, heldInodes } = req.body || {};

    const options = {
      dryRun: Boolean(dryRun)
    };

    if (Array.isArray(heldInodes)) {
      options.heldInodes = new Set(heldInodes);
    }

    const result = pruneStalePresenceLocks(paths.cli.presenceDir, options);

    res.json({
      success: true,
      dryRun: Boolean(dryRun),
      prunedCount: result.pruned.length,
      prunedLocks: result.pruned,
      activeCount: result.active.length,
      activeLocks: result.active,
      total: result.total
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Handles opening a host directory in the OS file manager.
 * POST /api/operations/open-directory
 */
export function openDirectoryHandler(req, res, next) {
  try {
    const { path: dirPath } = req.body || {};
    if (!dirPath || typeof dirPath !== 'string') {
      return res.status(400).json({
        error: {
          message: 'Path is required and must be a string',
          code: 'INVALID_PATH'
        }
      });
    }

    const rootDir = req.app.locals.rootDir;
    const result = openSystemDirectory(dirPath, { rootDir });
    res.json(result);
  } catch (err) {
    if (err.status === 404 || err.code === 'DIRECTORY_NOT_FOUND') {
      return res.status(404).json({
        error: {
          message: err.message,
          code: err.code
        }
      });
    }
    if (err.status === 403 || err.code === 'FORBIDDEN_PATH') {
      return res.status(403).json({
        error: {
          message: err.message,
          code: err.code
        }
      });
    }
    if (err.status === 400 || err.code === 'NOT_A_DIRECTORY' || err.code === 'INVALID_PATH') {
      return res.status(400).json({
        error: {
          message: err.message,
          code: err.code
        }
      });
    }
    next(err);
  }
}

/**
 * Handles launching a terminal emulator inside a given directory.
 * POST /api/operations/open-terminal-directory
 */
export function openTerminalDirectoryHandler(req, res, next) {
  try {
    const { path: dirPath } = req.body || {};
    if (!dirPath || typeof dirPath !== 'string') {
      return res.status(400).json({
        error: {
          message: 'Path is required and must be a string',
          code: 'INVALID_PATH'
        }
      });
    }

    const rootDir = req.app.locals.rootDir;
    const result = openDirectoryInTerminal(dirPath, { rootDir });
    res.json(result);
  } catch (err) {
    if (err.status === 404 || err.code === 'DIRECTORY_NOT_FOUND') {
      return res.status(404).json({
        error: {
          message: err.message,
          code: err.code
        }
      });
    }
    if (err.status === 403 || err.code === 'FORBIDDEN_PATH') {
      return res.status(403).json({
        error: {
          message: err.message,
          code: err.code
        }
      });
    }
    if (err.status === 400 || err.code === 'NOT_A_DIRECTORY' || err.code === 'INVALID_PATH') {
      return res.status(400).json({
        error: {
          message: err.message,
          code: err.code
        }
      });
    }
    next(err);
  }
}
