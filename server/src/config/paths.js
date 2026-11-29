import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

/**
 * Returns complete path hierarchy for Antigravity storage.
 * @param {string} [customRootDir]
 * @returns {object}
 */
export function getAntigravityPaths(customRootDir) {
  const root = customRootDir || process.env.ANTIGRAVITY_DATA_DIR || path.join(os.homedir(), '.gemini');
  const normalizedRoot = path.resolve(root);

  return {
    geminiRoot: normalizedRoot,
    projectsJson: path.join(normalizedRoot, 'projects.json'),
    cli: {
      root: path.join(normalizedRoot, 'antigravity-cli'),
      summariesDb: path.join(normalizedRoot, 'antigravity-cli', 'conversation_summaries.db'),
      conversationsDir: path.join(normalizedRoot, 'antigravity-cli', 'conversations'),
      brainDir: path.join(normalizedRoot, 'antigravity-cli', 'brain'),
      annotationsDir: path.join(normalizedRoot, 'antigravity-cli', 'annotations'),
      presenceDir: path.join(normalizedRoot, 'antigravity-cli', 'presence')
    },
    ide: {
      root: path.join(normalizedRoot, 'antigravity'),
      conversationsDir: path.join(normalizedRoot, 'antigravity', 'conversations'),
      brainDir: path.join(normalizedRoot, 'antigravity', 'brain'),
      annotationsDir: path.join(normalizedRoot, 'antigravity', 'annotations')
    },
    hub: {
      root: path.join(normalizedRoot, 'antigravity-hub'),
      hubDb: path.join(normalizedRoot, 'antigravity-hub', 'hub.db'),
      masterKey: path.join(normalizedRoot, 'antigravity-hub', 'master.key'),
      secretsSafe: path.join(normalizedRoot, 'antigravity-hub', 'secrets.safe'),
      rollbackDir: path.join(normalizedRoot, 'antigravity-hub', 'rollback')
    }
  };
}

export const PATHS = getAntigravityPaths();

export function resolveConversationDbPath(conversationId, appDataDir = 'antigravity-cli', rootDir) {
  const paths = getAntigravityPaths(rootDir);
  const targetDir = appDataDir === 'antigravity' ? paths.ide.conversationsDir : paths.cli.conversationsDir;
  return path.join(targetDir, `${conversationId}.db`);
}

export function resolveBrainDirPath(conversationId, appDataDir = 'antigravity-cli', rootDir) {
  const paths = getAntigravityPaths(rootDir);
  const targetDir = appDataDir === 'antigravity' ? paths.ide.brainDir : paths.cli.brainDir;
  return path.join(targetDir, conversationId);
}

export function resolveTranscriptPath(conversationId, options = {}) {
  const { full = false, appDataDir = 'antigravity-cli', rootDir } = options;
  const brainDir = resolveBrainDirPath(conversationId, appDataDir, rootDir);
  const fileName = full ? 'transcript_full.jsonl' : 'transcript.jsonl';
  return path.join(brainDir, '.system_generated', 'logs', fileName);
}

export function resolvePresenceLockPath(conversationId, rootDir) {
  const paths = getAntigravityPaths(rootDir);
  return path.join(paths.cli.presenceDir, `${conversationId}.lock`);
}

export function resolveAnnotationsPath(conversationId, appDataDir = 'antigravity-cli', rootDir) {
  const paths = getAntigravityPaths(rootDir);
  const targetDir = appDataDir === 'antigravity' ? paths.ide.annotationsDir : paths.cli.annotationsDir;
  return path.join(targetDir, `${conversationId}.pbtxt`);
}

export function verifyPaths(paths = PATHS) {
  const rootExists = fs.existsSync(paths.geminiRoot);
  const summariesDbExists = fs.existsSync(paths.cli.summariesDb);
  const projectsJsonExists = fs.existsSync(paths.projectsJson);
  const cliConvsExists = fs.existsSync(paths.cli.conversationsDir);
  const cliBrainExists = fs.existsSync(paths.cli.brainDir);

  const missing = [];
  if (!rootExists) missing.push(paths.geminiRoot);
  if (!summariesDbExists) missing.push(paths.cli.summariesDb);
  if (!projectsJsonExists) missing.push(paths.projectsJson);
  if (!cliConvsExists) missing.push(paths.cli.conversationsDir);
  if (!cliBrainExists) missing.push(paths.cli.brainDir);

  return {
    valid: missing.length === 0,
    rootExists,
    summariesDbExists,
    projectsJsonExists,
    missing
  };
}
