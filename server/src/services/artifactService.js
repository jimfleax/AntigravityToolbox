import fs from 'node:fs';
import path from 'node:path';
import { resolveBrainDirPath } from '../config/paths.js';

/**
 * Finds the brain directory path across CLI and IDE storage.
 * @param {string} conversationId
 * @param {string} [rootDir]
 * @returns {string|null}
 */
export function findBrainDir(conversationId, rootDir) {
  const cliBrain = resolveBrainDirPath(conversationId, 'antigravity-cli', rootDir);
  if (fs.existsSync(cliBrain)) {
    return cliBrain;
  }
  const ideBrain = resolveBrainDirPath(conversationId, 'antigravity', rootDir);
  if (fs.existsSync(ideBrain)) {
    return ideBrain;
  }
  return null;
}

/**
 * Scans conversation brain workspace for artifacts, plans, walkthroughs, images, and scratch files.
 * @param {string} conversationId
 * @param {object} options
 * @returns {object}
 */
export function getConversationArtifacts(conversationId, options = {}) {
  const { category = 'all', rootDir } = options;
  const brainDir = findBrainDir(conversationId, rootDir);

  if (!brainDir) {
    const error = new Error(`Brain directory not found for conversation ${conversationId}`);
    error.code = 'CONVERSATION_NOT_FOUND';
    error.status = 404;
    throw error;
  }

  const entries = fs.readdirSync(brainDir, { withFileTypes: true });
  const artifacts = [];

  for (const ent of entries) {
    if (ent.name.startsWith('.')) {
      continue;
    }

    if (ent.isDirectory() && ent.name === 'scratch') {
      const scratchDir = path.join(brainDir, 'scratch');
      if (fs.existsSync(scratchDir)) {
        const scratchFiles = fs.readdirSync(scratchDir, { withFileTypes: true });
        for (const sf of scratchFiles) {
          if (sf.isFile() && !sf.name.startsWith('.')) {
            const filePath = path.join(scratchDir, sf.name);
            const stat = fs.statSync(filePath);
            artifacts.push({
              name: sf.name,
              path: filePath,
              category: 'scratch',
              size: stat.size,
              modified_at: stat.mtime.toISOString(),
              extension: path.extname(sf.name).replace('.', '').toLowerCase(),
              metadata: null
            });
          }
        }
      }
      continue;
    }

    if (ent.isFile()) {
      if (ent.name.endsWith('.metadata.json')) {
        continue;
      }

      const filePath = path.join(brainDir, ent.name);
      const stat = fs.statSync(filePath);
      const metaPath = path.join(brainDir, `${ent.name}.metadata.json`);
      let metadata = null;
      if (fs.existsSync(metaPath)) {
        try {
          metadata = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
        } catch {
          // ignore corrupted metadata
        }
      }

      const ext = path.extname(ent.name).replace('.', '').toLowerCase();
      let fileCategory = 'document';
      if (['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'].includes(ext)) {
        fileCategory = 'image';
      } else if (ent.name.includes('plan') || ent.name.includes('walkthrough')) {
        fileCategory = 'plan';
      } else if (['js', 'ts', 'jsx', 'tsx', 'py', 'sh', 'json', 'css', 'html'].includes(ext)) {
        fileCategory = 'code';
      }

      artifacts.push({
        name: ent.name,
        path: filePath,
        category: fileCategory,
        size: stat.size,
        modified_at: stat.mtime.toISOString(),
        extension: ext,
        metadata
      });
    }
  }

  const filtered = category === 'all'
    ? artifacts
    : artifacts.filter(a => a.category === category);

  return {
    conversation_id: conversationId,
    total: filtered.length,
    artifacts: filtered
  };
}
