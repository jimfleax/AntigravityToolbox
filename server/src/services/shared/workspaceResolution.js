import { resolveWorkspacePath } from "../projectService.js";

/**
 * Indexes root conversation workspaces (nesting_depth === 0) by conversation_id.
 * @param {Array<object>} rows
 * @param {(workspaceUrisRaw: any) => string|null} [resolveWorkspacePathFn]
 * @returns {Map<string, string>}
 */
export function buildRootWorkspaceMap(
  rows = [],
  resolveWorkspacePathFn = resolveWorkspacePath,
) {
  const rootWorkspaces = new Map();
  for (const r of rows) {
    if (r.nesting_depth === 0 && r.conversation_id) {
      const ws = resolveWorkspacePathFn(r.workspace_uris);
      if (ws) {
        rootWorkspaces.set(r.conversation_id, ws);
      }
    }
  }
  return rootWorkspaces;
}

/**
 * Resolves a conversation's effective workspace path, falling back to its root parent's
 * workspace when the child workspace is missing or resides under /worktrees/ or /brain/.
 * @param {object} row
 * @param {Map<string, string>} [rootWorkspaces]
 * @param {(workspaceUrisRaw: any) => string|null} [resolveWorkspacePathFn]
 * @returns {string|null}
 */
export function resolveConversationWorkspace(
  row,
  rootWorkspaces = new Map(),
  resolveWorkspacePathFn = resolveWorkspacePath,
) {
  if (!row) return null;
  let ws = resolveWorkspacePathFn(row.workspace_uris);
  const normalizedWs = ws ? ws.replaceAll("\\", "/") : "";
  if (
    (!ws ||
      normalizedWs.includes("/worktrees/") ||
      normalizedWs.includes("/brain/")) &&
    row.parent_conversation_id &&
    rootWorkspaces instanceof Map
  ) {
    const parentWs = rootWorkspaces.get(row.parent_conversation_id);
    if (parentWs) {
      ws = parentWs;
    }
  }
  return ws;
}
