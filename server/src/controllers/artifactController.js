import fs from "node:fs";
import {
  listAllArtifactsAsync,
  getArtifactContent as getArtifactContentService,
  getArtifactRawPath,
  getSafeDb,
} from "../services/artifactService.js";
import { isValidConversationId } from "../utils/pathSecurity.js";
import {
  sendApiError,
  validatePaginationQuery,
  normalizeQueryString,
} from "../utils/httpError.js";

const ALLOWED_CATEGORIES = new Set([
  "all",
  "plan",
  "code",
  "scratch",
  "image",
  "document",
]);

/**
 * Handles listing all artifacts across conversation brain directories asynchronously.
 */
export async function listArtifacts(req, res, next) {
  try {
    const paging = validatePaginationQuery(req, res, {
      defaultPage: 1,
      defaultPageSize: 24,
      maxPageSize: 100,
    });
    if (!paging) return;

    const { project, conversationId, category, search, sort, order } =
      req.query;

    const options = {
      project: normalizeQueryString(project, "project"),
      conversationId: normalizeQueryString(conversationId, "conversationId"),
      category: normalizeQueryString(category, "category"),
      search: normalizeQueryString(search, "search"),
      sort: normalizeQueryString(sort, "sort"),
      order: normalizeQueryString(order, "order"),
      page: paging.page,
      pageSize: paging.pageSize,
      rootDir: req.app.locals.rootDir,
    };

    if (options.category && !ALLOWED_CATEGORIES.has(options.category)) {
      return sendApiError(
        res,
        400,
        "INVALID_QUERY_PARAMS",
        "Invalid artifact category",
      );
    }

    const db = getSafeDb(req.app.locals.db, req.app.locals.rootDir);
    const result = await listAllArtifactsAsync(db, options);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

function validateArtifactQueryParams(req, res) {
  const { conversationId, path: artifactPath } = req.query;

  if (
    !conversationId ||
    typeof conversationId !== "string" ||
    !artifactPath ||
    typeof artifactPath !== "string"
  ) {
    sendApiError(
      res,
      400,
      "INVALID_QUERY_PARAMS",
      "Query parameters 'conversationId' and 'path' are required strings",
    );
    return null;
  }

  if (!isValidConversationId(conversationId)) {
    sendApiError(
      res,
      400,
      "INVALID_CONVERSATION_ID",
      "Invalid conversation ID format",
    );
    return null;
  }

  return { conversationId, artifactPath };
}

/**
 * Handles securely reading the content and metadata of a single artifact.
 */
export function getArtifactContent(req, res, next) {
  try {
    const params = validateArtifactQueryParams(req, res);
    if (!params) return;

    const db = getSafeDb(req.app.locals.db, req.app.locals.rootDir);
    const artifact = getArtifactContentService(
      params.conversationId,
      params.artifactPath,
      {
        rootDir: req.app.locals.rootDir,
        db,
      },
    );
    res.json(artifact);
  } catch (err) {
    next(err);
  }
}

/**
 * Streams raw artifact file (for images, downloads, etc.).
 */
export function getArtifactRaw(req, res, next) {
  try {
    const params = validateArtifactQueryParams(req, res);
    if (!params) return;

    const { targetPath, mimeType } = getArtifactRawPath(
      params.conversationId,
      params.artifactPath,
      {
        rootDir: req.app.locals.rootDir,
      },
    );

    res.setHeader("Content-Type", mimeType);
    const stream = fs.createReadStream(targetPath);
    stream.on("error", (err) => next(err));
    stream.pipe(res);
  } catch (err) {
    next(err);
  }
}
