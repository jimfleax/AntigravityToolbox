import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import dotenv from "dotenv";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "../..");
const GENERATED_OAUTH_PATH = path.join(
  ROOT_DIR,
  "server",
  "src",
  "config",
  "builtinOAuth.generated.json",
);

function run(cmd, args) {
  const result = spawnSync(cmd, args, {
    cwd: ROOT_DIR,
    stdio: "inherit",
    shell: false,
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function main() {
  const builderArgs = process.argv.slice(2);
  dotenv.config({ path: path.join(ROOT_DIR, ".env") });

  const clientId = (
    process.env.ANTIGRAVITY_BUILTIN_GOOGLE_CLIENT_ID ||
    process.env.ANTIGRAVITY_GOOGLE_CLIENT_ID ||
    ""
  ).trim();
  const clientSecret = (
    process.env.ANTIGRAVITY_BUILTIN_GOOGLE_CLIENT_SECRET ||
    process.env.ANTIGRAVITY_GOOGLE_CLIENT_SECRET ||
    ""
  ).trim();

  try {
    if (clientId) {
      fs.writeFileSync(
        GENERATED_OAUTH_PATH,
        JSON.stringify(
          { clientId, clientSecret: clientSecret || null },
          null,
          2,
        ) + "\n",
        { encoding: "utf8", mode: 0o600 },
      );
      console.log(
        "[build-electron] Injected build-time Google Desktop OAuth config",
      );
    } else {
      console.log(
        "[build-electron] No Google OAuth client ID in env/.env; packaging without builtin OAuth",
      );
    }

    run("npm", ["run", "build"]);
    run("npx", ["electron-builder", ...builderArgs]);
  } finally {
    fs.rmSync(GENERATED_OAUTH_PATH, { force: true });
  }
}

main();
