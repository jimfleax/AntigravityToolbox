import { Router } from "express";
import {
  listConversations,
  getConversationStats,
  getProjects,
  getConversationTree,
} from "../controllers/conversationController.js";
import { searchConversations } from "../controllers/searchController.js";
import {
  getTranscript,
  getArtifacts,
} from "../controllers/transcriptController.js";
import {
  listArtifacts,
  getArtifactContent,
  getArtifactRaw,
} from "../controllers/artifactController.js";
import {
  listSkills,
  getSkillContent,
  openSkillInEditor,
  revealSkillInFolder,
} from "../controllers/skillController.js";
import {
  getConversation,
  exportConversation,
  launchConversation,
  deleteConversation,
  prunePresenceLocks,
  openDirectoryHandler,
  openTerminalDirectoryHandler,
} from "../controllers/operationsController.js";
import {
  getSystemPreflightHandler,
  getSystemStatusHandler,
  getSystemConfigHandler,
  updateSystemConfigHandler,
  checkDatabaseHandler,
  refreshDatabaseHandler,
  getStorageBreakdownHandler,
  storageCleanHandler,
} from "../controllers/systemController.js";
import {
  getUsageStatusHandler,
  clearUsageCacheHandler,
  launchAntigravityHandler,
} from "../controllers/usageController.js";
import { createRateLimiter } from "../middleware/rateLimitMiddleware.js";

export function createApiRouter({ rateLimiter } = {}) {
  const router = Router();
  router.use(rateLimiter || createRateLimiter({ limit: 1000 }));

  // Full-text search
  router.get("/search", searchConversations);

  // System diagnostics, config & maintenance
  router.get("/system/preflight", getSystemPreflightHandler);
  router.get("/system/status", getSystemStatusHandler);
  router.get("/system/config", getSystemConfigHandler);
  router.post("/system/config", updateSystemConfigHandler);
  router.post("/system/check-db", checkDatabaseHandler);
  router.post("/system/refresh-db", refreshDatabaseHandler);
  router.get("/system/storage", getStorageBreakdownHandler);
  router.post("/system/storage/clean", storageCleanHandler);

  // Language server usage & quota
  router.get("/usage", getUsageStatusHandler);
  router.delete("/usage/cache", clearUsageCacheHandler);
  router.post("/usage/launch", launchAntigravityHandler);

  // Directory operations
  router.post("/operations/open-directory", openDirectoryHandler);
  router.post(
    "/operations/open-terminal-directory",
    openTerminalDirectoryHandler,
  );

  // Presence lock pruning maintenance
  router.post("/presence/prune", prunePresenceLocks);

  // Global Artifacts catalog and content reader
  router.get("/artifacts", listArtifacts);
  router.get("/artifacts/content", getArtifactContent);
  router.get("/artifacts/raw", getArtifactRaw);

  // Global Skills catalog, content reader and operations
  router.get("/skills", listSkills);
  router.get("/skills/content", getSkillContent);
  router.post("/skills/open-editor", openSkillInEditor);
  router.post("/skills/reveal", revealSkillInFolder);

  // Stats route MUST come before param route :id
  router.get("/conversations/stats", getConversationStats);
  router.get("/conversations/:id/tree", getConversationTree);
  router.get("/conversations/:id/transcript", getTranscript);
  router.get("/conversations/:id/artifacts", getArtifacts);
  router.get("/conversations/:id/export", exportConversation);
  router.get("/conversations/:id", getConversation);
  router.post("/conversations/:id/launch", launchConversation);
  router.delete("/conversations/:id", deleteConversation);
  router.get("/conversations", listConversations);
  router.get("/projects", getProjects);

  return router;
}

export default createApiRouter();
