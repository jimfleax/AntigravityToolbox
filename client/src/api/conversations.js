import { apiClient } from './client.js';

/**
 * Fetch paginated, filtered conversations list.
 * @param {Object} [params]
 * @returns {Promise<{ data: Array, pagination: Object }>}
 */
export async function fetchConversations(params = {}) {
  return apiClient('/api/conversations', { params });
}

/**
 * Fetch aggregate conversation metrics and system stats.
 * @returns {Promise<Object>}
 */
export async function fetchStats() {
  return apiClient('/api/conversations/stats');
}

/**
 * Fetch single conversation summary, details, and operations.
 * @param {string} id
 * @returns {Promise<Object>}
 */
export async function fetchConversation(id) {
  if (!id) throw new Error('Conversation ID is required');
  return apiClient(`/api/conversations/${encodeURIComponent(id)}`);
}

/**
 * Fetch conversation parent-child tree hierarchy.
 * @param {string} id
 * @returns {Promise<Object>}
 */
export async function fetchTree(id) {
  if (!id) throw new Error('Conversation ID is required');
  return apiClient(`/api/conversations/${encodeURIComponent(id)}/tree`);
}
