import { apiClient, buildQueryString } from "./client.js";

/**
 * Fetch global catalog of artifacts with filtering, search, and pagination.
 * @param {Object} [params]
 * @param {string} [params.project]
 * @param {string} [params.conversationId]
 * @param {string} [params.category]
 * @param {string} [params.search]
 * @param {string} [params.sort]
 * @param {string} [params.order]
 * @param {number} [params.page]
 * @param {number} [params.pageSize]
 * @returns {Promise<{ data: Array, pagination: Object, stats: Object }>}
 */
export async function fetchArtifacts(params = {}) {
  return apiClient("/api/artifacts", { params });
}

/**
 * Fetch detailed content, metadata, and raw info for a single artifact.
 * @param {string} conversationId
 * @param {string} path
 * @returns {Promise<{ conversation_id: string, name: string, path: string, relative_path: string, content: string, size: number, modified_at: string, category: string, extension: string, metadata: Object }>}
 */
export async function fetchArtifactContent(conversationId, path) {
  if (!conversationId || !path) {
    throw new Error(
      "conversationId and path are required to fetch artifact content",
    );
  }
  return apiClient("/api/artifacts/content", {
    params: { conversationId, path },
  });
}

/**
 * Constructs raw file stream URL for images or downloads.
 * @param {string} conversationId
 * @param {string} path
 * @returns {string}
 */
export function getArtifactRawUrl(conversationId, path) {
  if (!conversationId || !path) return "";
  const query = buildQueryString({ conversationId, path });
  return `/api/artifacts/raw${query}`;
}
