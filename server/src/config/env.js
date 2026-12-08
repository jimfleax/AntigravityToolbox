import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { getAntigravityPaths } from "./paths.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ENV_PATH = path.resolve(__dirname, "../../../.env");

let envLoaded = false;

function isReadableEnvFile(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return false;
  }
  try {
    const stat = fs.lstatSync(filePath);
    return !stat.isSymbolicLink() && stat.isFile();
  } catch {
    return false;
  }
}

/**
 * Loads the repository root .env file (if present) and falls back to the user
 * hub .env (~/.gemini/antigravity-hub/.env) once when not running inside
 * Vitest/test. Existing process.env values are never overwritten.
 * @param {{ envPath?: string, userEnvPath?: string, rootDir?: string, force?: boolean }} [options]
 * @returns {boolean}
 */
export function loadProjectEnv(options = {}) {
  const {
    envPath = DEFAULT_ENV_PATH,
    userEnvPath,
    rootDir,
    force = false,
  } = options;
  if (
    !force &&
    (envLoaded ||
      process.env.NODE_ENV === "test" ||
      Boolean(process.env.VITEST))
  ) {
    return false;
  }

  if (isReadableEnvFile(envPath)) {
    dotenv.config({ path: envPath });
  }

  const resolvedUserEnvPath =
    userEnvPath ??
    (options.envPath !== undefined
      ? null
      : path.join(getAntigravityPaths(rootDir).hub.root, ".env"));

  if (isReadableEnvFile(resolvedUserEnvPath)) {
    dotenv.config({ path: resolvedUserEnvPath });
  }

  envLoaded = true;
  return true;
}
