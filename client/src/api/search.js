import { apiClient } from "./client.js";

/**
 * Perform full-text search across conversations, summaries, and transcript turns.
 * @param {string} query
 * @param {Object} [params]
 * @returns {Promise<{ data: Array, pagination: Object, query: string }>}
 */
export async function searchConversations(query, params = {}, options = {}) {
  return apiClient("/api/search", {
    ...options,
    params: {
      q: query,
      ...params,
    },
  });
}
