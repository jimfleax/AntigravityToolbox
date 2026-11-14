import fs from 'node:fs';
import { getDb } from '../db/connection.js';
import {
  listAllArtifacts,
  getArtifactContent as getArtifactContentService,
  getArtifactRawPath
} from '../services/artifactService.js';

/**
 * Handles listing all artifacts across conversation brain directories.
 */
export function listArtifacts(req, res, next) {
  try {
    const {
      project,
      conversationId,
      category,
      search,
      sort,
      order,
      page,
      pageSize
    } = req.query;

    const options = {
      project,
      conversationId,
      category,
      search,
      sort,
      order,
      page: page ? parseInt(page, 10) : 1,
      pageSize: pageSize ? parseInt(pageSize, 10) : 24,
      rootDir: req.app.locals.rootDir
    };

    const db = req.app.locals.db || getDb(undefined, { rootDir: req.app.locals.rootDir });
    const result = listAllArtifacts(db, options);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

/**
 * Handles securely reading the content and metadata of a single artifact.
 */
export function getArtifactContent(req, res, next) {
  try {
    const { conversationId, path: artifactPath } = req.query;

    if (!conversationId || !artifactPath) {
      return res.status(400).json({
        error: {
          message: "Query parameters 'conversationId' and 'path' are required",
          code: 'INVALID_QUERY_PARAMS'
        }
      });
    }

    const db = req.app.locals.db || getDb(undefined, { rootDir: req.app.locals.rootDir });
    const options = {
      rootDir: req.app.locals.rootDir,
      db
    };

    const artifact = getArtifactContentService(conversationId, artifactPath, options);
    res.json(artifact);
  } catch (err) {
    if (err.status === 403 || err.code === 'FORBIDDEN_PATH') {
      return res.status(403).json({
        error: {
          message: err.message,
          code: 'FORBIDDEN_PATH'
        }
      });
    }
    if (err.status === 404 || err.code === 'CONVERSATION_NOT_FOUND' || err.code === 'ARTIFACT_NOT_FOUND') {
      return res.status(404).json({
        error: {
          message: err.message,
          code: err.code || 'ARTIFACT_NOT_FOUND'
        }
      });
    }
    next(err);
  }
}

/**
 * Streams raw artifact file (for images, downloads, etc.).
 */
export function getArtifactRaw(req, res, next) {
  try {
    const { conversationId, path: artifactPath } = req.query;

    if (!conversationId || !artifactPath) {
      return res.status(400).json({
        error: {
          message: "Query parameters 'conversationId' and 'path' are required",
          code: 'INVALID_QUERY_PARAMS'
        }
      });
    }

    const options = {
      rootDir: req.app.locals.rootDir
    };

    const { targetPath, mimeType } = getArtifactRawPath(conversationId, artifactPath, options);

    res.setHeader('Content-Type', mimeType);
    const stream = fs.createReadStream(targetPath);
    stream.on('error', (err) => next(err));
    stream.pipe(res);
  } catch (err) {
    if (err.status === 403 || err.code === 'FORBIDDEN_PATH') {
      return res.status(403).json({
        error: {
          message: err.message,
          code: 'FORBIDDEN_PATH'
        }
      });
    }
    if (err.status === 404 || err.code === 'CONVERSATION_NOT_FOUND' || err.code === 'ARTIFACT_NOT_FOUND') {
      return res.status(404).json({
        error: {
          message: err.message,
          code: err.code || 'ARTIFACT_NOT_FOUND'
        }
      });
    }
    next(err);
  }
}
