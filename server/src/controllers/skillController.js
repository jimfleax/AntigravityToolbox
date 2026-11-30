import {
  listAllSkillsAsync,
  getSkillContent as getSkillContentService,
  openSkillInEditor as openSkillInEditorService,
  revealSkillInFolder as revealSkillInFolderService,
} from "../services/skillService.js";
import {
  sendApiError,
  validatePaginationQuery,
  normalizeQueryString,
} from "../utils/httpError.js";

/**
 * Handles listing all skills across user and built-in directories asynchronously.
 * GET /api/skills
 */
export async function listSkills(req, res, next) {
  try {
    const paging = validatePaginationQuery(req, res, {
      defaultPage: 1,
      defaultPageSize: 20,
      maxPageSize: 100,
    });
    if (!paging) return;

    const { source, search, sort, order } = req.query;

    const result = await listAllSkillsAsync({
      source: normalizeQueryString(source, "source"),
      search: normalizeQueryString(search, "search"),
      sort: normalizeQueryString(sort, "sort"),
      order: normalizeQueryString(order, "order"),
      page: paging.page,
      pageSize: paging.pageSize,
      rootDir: req.app.locals.rootDir,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

/**
 * Handles securely reading the content and frontmatter metadata of a skill file.
 * GET /api/skills/content
 */
export function getSkillContent(req, res, next) {
  try {
    const skillPath = req.query.path;
    if (!skillPath || typeof skillPath !== "string" || !skillPath.trim()) {
      return sendApiError(
        res,
        400,
        "INVALID_QUERY_PARAMS",
        "Query parameter 'path' is required and must be a non-empty string",
      );
    }

    const skill = getSkillContentService(skillPath, {
      rootDir: req.app.locals.rootDir,
    });
    res.json(skill);
  } catch (err) {
    next(err);
  }
}

/**
 * Handles launching the skill file in an external editor.
 * POST /api/skills/open-editor
 */
export function openSkillInEditor(req, res, next) {
  try {
    const skillPath = req.body?.path;
    const editor = req.body?.editor;
    if (!skillPath || typeof skillPath !== "string" || !skillPath.trim()) {
      return sendApiError(
        res,
        400,
        "INVALID_BODY",
        "Request body property 'path' is required and must be a non-empty string",
      );
    }

    const result = openSkillInEditorService(skillPath, {
      editor,
      rootDir: req.app.locals.rootDir,
      spawnFn: req.app.locals.spawnFn,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

/**
 * Handles revealing the containing directory of a skill file in the OS file manager.
 * POST /api/skills/reveal
 */
export function revealSkillInFolder(req, res, next) {
  try {
    const skillPath = req.body?.path;
    if (!skillPath || typeof skillPath !== "string" || !skillPath.trim()) {
      return sendApiError(
        res,
        400,
        "INVALID_BODY",
        "Request body property 'path' is required and must be a non-empty string",
      );
    }

    const result = revealSkillInFolderService(skillPath, {
      rootDir: req.app.locals.rootDir,
      spawnFn: req.app.locals.spawnFn,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}
