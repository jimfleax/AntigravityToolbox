/**
 * Builds a sync preselect token (`chat:<appDir>:<id>`) for a conversation.
 * @param {{ conversation_id?: string, id?: string, source?: string, app_data_dir?: string } | null | undefined} conversation
 * @returns {string}
 */
export function buildChatPreselectToken(conversation) {
  const id = conversation?.conversation_id || conversation?.id;
  if (!id) return "";
  const appDir =
    conversation.source === "ide" || conversation.app_data_dir === "antigravity"
      ? "antigravity"
      : "antigravity-cli";
  return `chat:${appDir}:${id}`;
}
