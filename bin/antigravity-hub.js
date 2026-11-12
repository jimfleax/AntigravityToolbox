#!/usr/bin/env node

import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseCliArgs, getHelpText, getPackageVersion } from '../server/src/cli.js';
import { createApp } from '../server/src/app.js';
import { openBrowser } from '../server/src/utils/browser.js';
import { getAntigravityPaths, verifyPaths } from '../server/src/config/paths.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function main() {
  let cliOptions;
  try {
    cliOptions = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Error: ${err.message}`);
    console.log(getHelpText());
    process.exit(1);
  }

  if (cliOptions.help) {
    console.log(getHelpText());
    process.exit(0);
  }

  if (cliOptions.version) {
    console.log(getPackageVersion());
    process.exit(0);
  }

  // Set custom data-dir if provided
  if (cliOptions.dataDir) {
    process.env.ANTIGRAVITY_DATA_DIR = path.resolve(cliOptions.dataDir);
  }

  const paths = getAntigravityPaths(cliOptions.dataDir);
  const pathStatus = verifyPaths(paths);

  const clientDistDir = path.resolve(__dirname, '../client/dist');
  const hasClientBuild = fs.existsSync(clientDistDir);

  const app = createApp({
    rootDir: paths.geminiRoot,
    clientDistDir,
    serveStatic: hasClientBuild
  });

  const server = app.listen(cliOptions.port, async () => {
    const url = `http://localhost:${cliOptions.port}`;
    console.log('');
    console.log('  ┌─────────────────────────────────────────────────────────────┐');
    console.log(`  │   ✨ Antigravity Conversations Hub v${getPackageVersion().padEnd(23)}│`);
    console.log('  ├─────────────────────────────────────────────────────────────┤');
    console.log(`  │   Dashboard:     ${url.padEnd(41)}│`);
    console.log(`  │   API Health:    ${(url + '/api/health').padEnd(41)}│`);
    console.log(`  │   Storage Root:  ${paths.geminiRoot.slice(-37).padEnd(41)}│`);
    console.log(`  │   Web Assets:    ${(hasClientBuild ? 'Loaded (client/dist)' : 'Not Built (API Only)').padEnd(41)}│`);
    console.log('  └─────────────────────────────────────────────────────────────┘');
    console.log('');

    if (!pathStatus.summariesDbExists) {
      console.warn(`  ⚠️  Warning: conversation_summaries.db not found at ${paths.cli.summariesDb}`);
      console.warn('      Ensure Antigravity has run at least once or set --data-dir.');
      console.log('');
    }

    if (cliOptions.openBrowser && hasClientBuild) {
      await openBrowser(url);
    }
  });

  // Graceful termination handling
  const shutdown = () => {
    console.log('\n  Stopping Antigravity Conversations Hub...');
    server.close(() => {
      console.log('  Server shut down successfully.');
      process.exit(0);
    });

    // Enforce hard exit after 3 seconds if connections linger
    setTimeout(() => {
      console.error('  Force terminating server.');
      process.exit(1);
    }, 3000).unref();
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Fatal initialization error:', err);
  process.exit(1);
});
