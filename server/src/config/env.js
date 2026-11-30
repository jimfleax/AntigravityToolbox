import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ENV_PATH = path.resolve(__dirname, "../../../.env");

let envLoaded = false;

/**
 * Loads the repository root .env file once when not running inside Vitest/test.
 * @param {{ envPath?: string, force?: boolean }} [options]
 * @returns {boolean}
 */
export function loadProjectEnv(options = {}) {
  const { envPath = DEFAULT_ENV_PATH, force = false } = options;
  if (
    !force &&
    (envLoaded ||
      process.env.NODE_ENV === "test" ||
      Boolean(process.env.VITEST))
  ) {
    return false;
  }
  dotenv.config({ path: envPath });
  envLoaded = true;
  return true;
}
