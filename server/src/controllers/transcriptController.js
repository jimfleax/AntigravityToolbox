import { getConversationTranscript } from '../services/transcriptService.js';
import { getConversationArtifacts } from '../services/artifactService.js';

const ALLOWED_CATEGORIES = new Set(['all', 'plan', 'code', 'scratch', 'image', 'document']);

/**
 * Handles fetching structured turns or raw steps for a conversation transcript.
 */
export async function getTranscript(req, res, next) {
  try {
    const { id } = req.params;
    let { format = 'turns', limit, offset = 0 } = req.query;

    if (format === 'condensed') {
      format = 'turns';
    }

    if (format !== 'turns' && format !== 'raw') {
      return res.status(400).json({
        error: {
          message: "Invalid query parameter 'format': must be 'turns' or 'raw'",
          code: 'INVALID_QUERY_PARAMS'
        }
      });
    }

    if (limit !== undefined && (!Number.isInteger(Number(limit)) || Number(limit) < 1)) {
      return res.status(400).json({
        error: {
          message: 'Invalid query parameters: limit must be an integer >= 1',
          code: 'INVALID_QUERY_PARAMS'
        }
      });
    }

    if (offset !== undefined && (!Number.isInteger(Number(offset)) || Number(offset) < 0)) {
      return res.status(400).json({
        error: {
          message: 'Invalid query parameters: offset must be an integer >= 0',
          code: 'INVALID_QUERY_PARAMS'
        }
      });
    }

    const options = {
      format,
      limit: limit !== undefined ? Number(limit) : undefined,
      offset: Number(offset) || 0,
      rootDir: req.app.locals.rootDir
    };

    const transcript = await getConversationTranscript(id, options);
    res.json(transcript);
  } catch (err) {
    if (err.status === 404 || err.code === 'TRANSCRIPT_NOT_FOUND' || err.code === 'CONVERSATION_NOT_FOUND') {
      return res.status(404).json({
        error: {
          message: err.message,
          code: err.code || 'TRANSCRIPT_NOT_FOUND'
        }
      });
    }
    next(err);
  }
}

/**
 * Handles fetching session artifacts and scratch files for a conversation.
 */
export function getArtifacts(req, res, next) {
  try {
    const { id } = req.params;
    const { category = 'all' } = req.query;

    if (category && !ALLOWED_CATEGORIES.has(category)) {
      return res.status(400).json({
        error: {
          message: 'Invalid category. Allowed values: all, plan, code, scratch, image, document',
          code: 'INVALID_QUERY_PARAMS'
        }
      });
    }

    const options = {
      category,
      rootDir: req.app.locals.rootDir,
      db: req.app.locals.db
    };

    const artifacts = getConversationArtifacts(id, options);
    res.json(artifacts);
  } catch (err) {
    if (err.status === 404 || err.code === 'CONVERSATION_NOT_FOUND' || err.code === 'TRANSCRIPT_NOT_FOUND') {
      return res.status(404).json({
        error: {
          message: err.message,
          code: err.code || 'CONVERSATION_NOT_FOUND'
        }
      });
    }
    next(err);
  }
}
