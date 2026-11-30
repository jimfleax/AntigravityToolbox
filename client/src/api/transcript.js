import { apiClient } from "./client.js";

/**
 * Fetch transcript turns or raw steps for a conversation.
 * @param {string} id
 * @param {Object} [options]
 * @param {number} [options.limit]
 * @param {number} [options.offset]
 * @param {'turns' | 'raw'} [options.format]
 * @returns {Promise<{ conversation_id: string, total_turns: number, turns: Array, summary: Object }>}
 */
export async function fetchTranscript(id, options = {}) {
  if (!id) throw new Error("Conversation ID is required");
  const { limit, offset, format = "turns", signal } = options;
  return apiClient(`/api/conversations/${encodeURIComponent(id)}/transcript`, {
    params: { limit, offset, format },
    signal,
  });
}

/**
 * Fetch artifacts generated in conversation brain workspace.
 * @param {string} id
 * @param {string} [category]
 * @returns {Promise<{ conversation_id: string, total: number, artifacts: Array }>}
 */
export async function fetchConversationArtifacts(id, category = "all") {
  if (!id) throw new Error("Conversation ID is required");
  return apiClient(`/api/conversations/${encodeURIComponent(id)}/artifacts`, {
    params: { category },
  });
}

// Deprecated alias for backwards compatibility
export const fetchArtifacts = fetchConversationArtifacts;

export default {
  fetchTranscript,
  fetchConversationArtifacts,
  fetchArtifacts,
};
