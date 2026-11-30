import { apiClient } from "./client.js";

/**
 * Fetch list of known workspaces and projects (supports optional pagination & filter params).
 * @param {object} [params]
 * @returns {Promise<{ projects: Array, total?: number, pagination?: object }>}
 */
export async function fetchProjects(params) {
  return params
    ? apiClient("/api/projects", { params })
    : apiClient("/api/projects");
}
