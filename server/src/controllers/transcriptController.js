import { getConversationTranscript } from "../services/transcriptService.js";
import { getConversationArtifacts } from "../services/artifactService.js";
import { isValidConversationId } from "../utils/pathSecurity.js";
import { sendApiError, normalizeQueryString } from "../utils/httpError.js";

const ALLOWED_CATEGORIES = new Set([
  "all",
  "plan",
  "code",
  "scratch",
  "image",
  "document",
]);

/**
 * Handles fetching structured turns or raw steps for a conversation transcript.
 */
export async function getTranscript(req, res, next) {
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

    let { format = "turns", limit, offset = 0 } = req.query;
    format = normalizeQueryString(format, "format");

    if (format === "condensed") {
      format = "turns";
    }

    if (format !== "turns" && format !== "raw") {
      return sendApiError(
        res,
        400,
        "INVALID_QUERY_PARAMS",
        "Invalid query parameter 'format': must be 'turns' or 'raw'",
      );
    }

    if (
      limit !== undefined &&
      (Array.isArray(limit) ||
        !Number.isInteger(Number(limit)) ||
        Number(limit) < 1)
    ) {
      return sendApiError(
        res,
        400,
        "INVALID_QUERY_PARAMS",
        "Invalid query parameters: limit must be an integer >= 1",
      );
    }

    if (
      offset !== undefined &&
      (Array.isArray(offset) ||
        !Number.isInteger(Number(offset)) ||
        Number(offset) < 0)
    ) {
      return sendApiError(
        res,
        400,
        "INVALID_QUERY_PARAMS",
        "Invalid query parameters: offset must be an integer >= 0",
      );
    }

    const transcript = await getConversationTranscript(id, {
      format,
      limit: limit !== undefined ? Number(limit) : undefined,
      offset: Number(offset) || 0,
      rootDir: req.app.locals.rootDir,
    });
    res.json(transcript);
  } catch (err) {
    next(err);
  }
}

/**
 * Handles fetching session artifacts and scratch files for a conversation.
 */
export function getArtifacts(req, res, next) {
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

    const rawCategory = req.query.category;
    const category =
      rawCategory === undefined
        ? "all"
        : normalizeQueryString(rawCategory, "category");

    if (!ALLOWED_CATEGORIES.has(category)) {
      return sendApiError(
        res,
        400,
        "INVALID_QUERY_PARAMS",
        "Invalid category. Allowed values: all, plan, code, scratch, image, document",
      );
    }

    const artifacts = getConversationArtifacts(id, {
      category,
      rootDir: req.app.locals.rootDir,
      db: req.app.locals.db,
    });
    res.json(artifacts);
  } catch (err) {
    next(err);
  }
}
