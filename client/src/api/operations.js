import { apiClient, buildApiUrl } from "./client.js";

/**
 * Launch conversation resume command in terminal or default app.
 * @param {string} id
 * @returns {Promise<{ success: boolean, conversation_id: string, command: string }>}
 */
export async function launchConversation(id) {
  if (!id) throw new Error("Conversation ID is required");
  return apiClient(`/api/conversations/${encodeURIComponent(id)}/launch`, {
    method: "POST",
  });
}

/**
 * Delete a conversation from SQLite database and disk.
 * @param {string} id
 * @param {boolean} [force=false]
 * @returns {Promise<{ success: boolean, conversation_id: string }>}
 */
export async function deleteConversation(id, force = false) {
  if (!id) throw new Error("Conversation ID is required");
  return apiClient(`/api/conversations/${encodeURIComponent(id)}`, {
    method: "DELETE",
    params: { force },
  });
}

/**
 * Returns the direct browser download/view URL for conversation export.
 * @param {string} id
 * @param {'markdown' | 'json'} [format='markdown']
 * @returns {string}
 */
export function getExportUrl(id, format = "markdown") {
  if (!id) return "";
  return buildApiUrl(`/api/conversations/${encodeURIComponent(id)}/export`, {
    format,
    download: true,
  });
}

/**
 * Fetch raw exported text/data directly via API.
 * @param {string} id
 * @param {'markdown' | 'json'} [format='markdown']
 * @returns {Promise<any>}
 */
export async function exportConversationData(id, format = "markdown") {
  if (!id) throw new Error("Conversation ID is required");
  return apiClient(`/api/conversations/${encodeURIComponent(id)}/export`, {
    params: { format },
  });
}
