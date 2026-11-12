import { apiClient } from './client.js';

/**
 * Fetch list of known workspaces and projects.
 * @returns {Promise<{ projects: Array }>}
 */
export async function fetchProjects() {
  return apiClient('/api/projects');
}
