import { apiClient } from "./client.js";

/**
 * Fetch catalog of skills with optional source, search, sort, order, page, pageSize.
 * @param {Object} [params]
 * @param {string} [params.source] - 'user' | 'builtin' | undefined
 * @param {string} [params.search] - Search string for name and description
 * @param {string} [params.sort] - 'name' | 'modified_at' | 'size'
 * @param {string} [params.order] - 'asc' | 'desc'
 * @param {number} [params.page] - 1-based page number
 * @param {number} [params.pageSize] - items per page
 * @returns {Promise<{ data: Array, pagination: Object, stats: Object }>}
 */
export async function fetchSkills(params = {}) {
  return apiClient("/api/skills", { params });
}

/**
 * Fetch content and parsed frontmatter for a single skill.
 * @param {string} skillPath - Path to the skill directory or SKILL.md
 * @returns {Promise<{ name: string, description: string, source: string, path: string, content: string, size: number, modified_at: string }>}
 */
export async function fetchSkillContent(skillPath) {
  if (!skillPath) {
    throw new Error("skillPath is required to fetch skill content");
  }
  return apiClient("/api/skills/content", {
    params: { path: skillPath },
  });
}

/**
 * Request opening a skill file in an external code editor.
 * @param {string} skillPath - Path to the skill file
 * @param {string} [editor='code'] - Command / executable name for editor
 * @returns {Promise<{ success: boolean, message: string }>}
 */
export async function openSkillInEditor(skillPath, editor = "code") {
  if (!skillPath) {
    throw new Error("skillPath is required to open in editor");
  }
  return apiClient("/api/skills/open-editor", {
    method: "POST",
    body: { path: skillPath, editor },
  });
}

/**
 * Request revealing the containing directory of a skill in OS file manager.
 * @param {string} skillPath - Path to the skill file
 * @returns {Promise<{ success: boolean, message: string }>}
 */
export async function revealSkillInFolder(skillPath) {
  if (!skillPath) {
    throw new Error("skillPath is required to reveal in folder");
  }
  return apiClient("/api/skills/reveal", {
    method: "POST",
    body: { path: skillPath },
  });
}
