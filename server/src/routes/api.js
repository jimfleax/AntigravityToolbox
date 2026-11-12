import { Router } from 'express';
import {
  listConversations,
  getConversationStats,
  getProjects,
  getConversationTree
} from '../controllers/conversationController.js';
import { searchConversations } from '../controllers/searchController.js';
import { getTranscript, getArtifacts } from '../controllers/transcriptController.js';
import {
  getConversation,
  exportConversation,
  launchConversation,
  deleteConversation
} from '../controllers/operationsController.js';

const router = Router();

// Full-text search
router.get('/search', searchConversations);

// Stats route MUST come before param route :id
router.get('/conversations/stats', getConversationStats);
router.get('/conversations/:id/tree', getConversationTree);
router.get('/conversations/:id/transcript', getTranscript);
router.get('/conversations/:id/artifacts', getArtifacts);
router.get('/conversations/:id/export', exportConversation);
router.get('/conversations/:id', getConversation);
router.post('/conversations/:id/launch', launchConversation);
router.delete('/conversations/:id', deleteConversation);
router.get('/conversations', listConversations);
router.get('/projects', getProjects);

export default router;
