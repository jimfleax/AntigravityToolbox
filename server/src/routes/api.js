import { Router } from 'express';
import {
  listConversations,
  getConversationStats,
  getProjects,
  getConversationTree
} from '../controllers/conversationController.js';

const router = Router();

// Stats route MUST come before param route :id
router.get('/conversations/stats', getConversationStats);
router.get('/conversations/:id/tree', getConversationTree);
router.get('/conversations', listConversations);
router.get('/projects', getProjects);

export default router;
