import { apiClient } from './client.js';

/**
 * Perform full-text search across conversations, summaries, and transcript turns.
 * @param {string} query
 * @param {Object} [params]
 * @returns {Promise<{ data: Array, pagination: Object, query: string }>}
 */
export async function searchConversations(query, params = {}) {
  return apiClient('/api/search', {
    params: {
      q: query,
      ...params
    }
  });
}
