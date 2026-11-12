import path from 'node:path';
import os from 'node:os';

const HOME = os.homedir();
const GEMINI_ROOT = process.env.ANTIGRAVITY_DATA_DIR || path.join(HOME, '.gemini');

export const PATHS = {
  geminiRoot: GEMINI_ROOT,
  projectsJson: path.join(GEMINI_ROOT, 'projects.json'),
  
  // CLI environment
  cli: {
    root: path.join(GEMINI_ROOT, 'antigravity-cli'),
    summariesDb: path.join(GEMINI_ROOT, 'antigravity-cli', 'conversation_summaries.db'),
    conversationsDir: path.join(GEMINI_ROOT, 'antigravity-cli', 'conversations'),
    brainDir: path.join(GEMINI_ROOT, 'antigravity-cli', 'brain'),
    annotationsDir: path.join(GEMINI_ROOT, 'antigravity-cli', 'annotations'),
    presenceDir: path.join(GEMINI_ROOT, 'antigravity-cli', 'presence')
  },
  
  // IDE environment
  ide: {
    root: path.join(GEMINI_ROOT, 'antigravity'),
    conversationsDir: path.join(GEMINI_ROOT, 'antigravity', 'conversations'),
    brainDir: path.join(GEMINI_ROOT, 'antigravity', 'brain'),
    annotationsDir: path.join(GEMINI_ROOT, 'antigravity', 'annotations')
  }
};
