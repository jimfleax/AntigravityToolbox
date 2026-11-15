import {
  listAllSkills,
  getSkillContent as getSkillContentService,
  openSkillInEditor as openSkillInEditorService,
  revealSkillInFolder as revealSkillInFolderService
} from '../services/skillService.js';

/**
 * Handles listing all skills across user and built-in directories.
 * GET /api/skills
 */
export function listSkills(req, res, next) {
  try {
    const {
      source,
      search,
      sort,
      order,
      page,
      pageSize
    } = req.query;

    if (page !== undefined && (!Number.isInteger(Number(page)) || Number(page) < 1)) {
      return res.status(400).json({
        error: {
          message: 'Invalid query parameters: page must be an integer >= 1',
          code: 'INVALID_QUERY_PARAMS'
        }
      });
    }

    if (pageSize !== undefined && (!Number.isInteger(Number(pageSize)) || Number(pageSize) < 1 || Number(pageSize) > 100)) {
      return res.status(400).json({
        error: {
          message: 'Invalid query parameters: pageSize must be an integer between 1 and 100',
          code: 'INVALID_QUERY_PARAMS'
        }
      });
    }

    const options = {
      source,
      search,
      sort,
      order,
      page: page ? parseInt(page, 10) : 1,
      pageSize: pageSize ? parseInt(pageSize, 10) : 20,
      rootDir: req.app.locals.rootDir
    };

    const result = listAllSkills(options);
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

    if (!skillPath || typeof skillPath !== 'string' || !skillPath.trim()) {
      return res.status(400).json({
        error: {
          message: "Query parameter 'path' is required and must be a non-empty string",
          code: 'INVALID_QUERY_PARAMS'
        }
      });
    }

    const options = {
      rootDir: req.app.locals.rootDir
    };

    const skill = getSkillContentService(skillPath, options);
    res.json(skill);
  } catch (err) {
    if (err.status === 403 || err.code === 'FORBIDDEN_PATH') {
      return res.status(403).json({
        error: {
          message: err.message,
          code: 'FORBIDDEN_PATH'
        }
      });
    }
    if (err.status === 404 || err.code === 'SKILL_NOT_FOUND') {
      return res.status(404).json({
        error: {
          message: err.message,
          code: 'SKILL_NOT_FOUND'
        }
      });
    }
    if (err.status === 400 || err.code === 'INVALID_PATH') {
      return res.status(400).json({
        error: {
          message: err.message,
          code: 'INVALID_PATH'
        }
      });
    }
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

    if (!skillPath || typeof skillPath !== 'string' || !skillPath.trim()) {
      return res.status(400).json({
        error: {
          message: "Request body property 'path' is required and must be a non-empty string",
          code: 'INVALID_BODY'
        }
      });
    }

    const options = {
      editor,
      rootDir: req.app.locals.rootDir,
      spawnFn: req.app.locals.spawnFn
    };

    const result = openSkillInEditorService(skillPath, options);
    res.json(result);
  } catch (err) {
    if (err.status === 403 || err.code === 'FORBIDDEN_PATH') {
      return res.status(403).json({
        error: {
          message: err.message,
          code: 'FORBIDDEN_PATH'
        }
      });
    }
    if (err.status === 404 || err.code === 'SKILL_NOT_FOUND') {
      return res.status(404).json({
        error: {
          message: err.message,
          code: 'SKILL_NOT_FOUND'
        }
      });
    }
    if (err.status === 400 || err.code === 'INVALID_PATH') {
      return res.status(400).json({
        error: {
          message: err.message,
          code: 'INVALID_PATH'
        }
      });
    }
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

    if (!skillPath || typeof skillPath !== 'string' || !skillPath.trim()) {
      return res.status(400).json({
        error: {
          message: "Request body property 'path' is required and must be a non-empty string",
          code: 'INVALID_BODY'
        }
      });
    }

    const options = {
      rootDir: req.app.locals.rootDir,
      spawnFn: req.app.locals.spawnFn
    };

    const result = revealSkillInFolderService(skillPath, options);
    res.json(result);
  } catch (err) {
    if (err.status === 403 || err.code === 'FORBIDDEN_PATH') {
      return res.status(403).json({
        error: {
          message: err.message,
          code: 'FORBIDDEN_PATH'
        }
      });
    }
    if (err.status === 404 || err.code === 'SKILL_NOT_FOUND') {
      return res.status(404).json({
        error: {
          message: err.message,
          code: 'SKILL_NOT_FOUND'
        }
      });
    }
    if (err.status === 400 || err.code === 'INVALID_PATH') {
      return res.status(400).json({
        error: {
          message: err.message,
          code: 'INVALID_PATH'
        }
      });
    }
    next(err);
  }
}
