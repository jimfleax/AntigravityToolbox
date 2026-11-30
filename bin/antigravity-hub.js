#!/usr/bin/env node

import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import {
  parseCliArgs,
  getHelpText,
  getPackageVersion,
} from "../server/src/cli.js";
import { loadProjectEnv } from "../server/src/config/env.js";
import {
  getAntigravityPaths,
  verifyPaths,
} from "../server/src/config/paths.js";
import { closeAllConnections } from "../server/src/db/connection.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Builds a single-execution graceful shutdown handler for SIGINT/SIGTERM.
 * Closes active SQLite connections before exiting.
 */
export function createShutdownHandler({
  server,
  closeConnections = closeAllConnections,
  exitFn = process.exit,
  logger = console,
} = {}) {
  let shuttingDown = false;

  return () => {
    if (shuttingDown) return;
    shuttingDown = true;

    logger.log("\n  Stopping Antigravity Toolbox...");

    try {
      closeConnections();
    } catch {
      // ignore close errors during shutdown
    }

    if (!server || typeof server.close !== "function") {
      exitFn(0);
      return;
    }

    // Enforce hard exit after 3 seconds if connections linger
    const forceTimer = setTimeout(() => {
      logger.error("  Force terminating server.");
      exitFn(1);
    }, 3000);
    if (typeof forceTimer.unref === "function") {
      forceTimer.unref();
    }

    server.close(() => {
      clearTimeout(forceTimer);
      logger.log("  Server shut down successfully.");
      exitFn(0);
    });
  };
}

async function main() {
  loadProjectEnv();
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

  const clientDistDir = path.resolve(__dirname, "../client/dist");
  const hasClientBuild = fs.existsSync(clientDistDir);

  const [{ createApp }, { openBrowser }] = await Promise.all([
    import("../server/src/app.js"),
    import("../server/src/utils/browser.js"),
  ]);

  const app = createApp({
    rootDir: paths.geminiRoot,
    clientDistDir,
    serveStatic: hasClientBuild,
    enableScheduler: true,
  });

  const server = app.listen(cliOptions.port, "127.0.0.1", async () => {
    const url = `http://127.0.0.1:${cliOptions.port}`;
    console.log("");
    console.log(
      "  ┌─────────────────────────────────────────────────────────────┐",
    );
    console.log(
      `  │   Antigravity Toolbox v${getPackageVersion().padEnd(36)}│`,
    );
    console.log(
      "  ├─────────────────────────────────────────────────────────────┤",
    );
    console.log(`  │   Dashboard:     ${url.padEnd(41)}│`);
    console.log(`  │   API Health:    ${(url + "/api/health").padEnd(41)}│`);
    console.log(
      `  │   Storage Root:  ${paths.geminiRoot.slice(-37).padEnd(41)}│`,
    );
    console.log(
      `  │   Web Assets:    ${(hasClientBuild ? "Loaded (client/dist)" : "Not Built (API Only)").padEnd(41)}│`,
    );
    console.log(
      "  └─────────────────────────────────────────────────────────────┘",
    );
    console.log("");

    if (!pathStatus.summariesDbExists) {
      console.warn(
        `  [Warning] conversation_summaries.db not found at ${paths.cli.summariesDb}`,
      );
      console.warn(
        "      Ensure Antigravity has run at least once or set --data-dir.",
      );
      console.log("");
    }

    if (cliOptions.openBrowser && hasClientBuild) {
      await openBrowser(url);
    }
  });

  // Graceful termination handling
  const shutdown = createShutdownHandler({ server });

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

const isDirectExecution = (() => {
  if (process.env.AGY_CLI_NO_AUTOSTART === "1" || !process.argv[1]) {
    return false;
  }
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(__filename);
  } catch {
    return false;
  }
})();

if (isDirectExecution) {
  main().catch((err) => {
    console.error("Fatal initialization error:", err);
    process.exit(1);
  });
}
