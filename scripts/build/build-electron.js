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
const ELECTRON_BUILDER_CLI = path.join(
  ROOT_DIR,
  "node_modules",
  "electron-builder",
  "cli.js",
);
const ELECTRON_REBUILD_CLI = path.join(
  ROOT_DIR,
  "node_modules",
  "@electron",
  "rebuild",
  "lib",
  "cli.js",
);

function run(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, {
    cwd: ROOT_DIR,
    stdio: "inherit",
    ...options,
    shell: false,
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function runNpm(args) {
  const npmExecPath = process.env.npm_execpath;
  if (
    typeof npmExecPath === "string" &&
    path.isAbsolute(npmExecPath) &&
    (npmExecPath.endsWith(".js") || npmExecPath.endsWith(".cjs")) &&
    fs.existsSync(npmExecPath)
  ) {
    run(process.execPath, [npmExecPath, ...args]);
    return;
  }
  if (process.platform === "win32") {
    run("cmd.exe", ["/c", "npm.cmd", ...args]);
    return;
  }
  run("npm", args);
}

function parseCliArgs(argv) {
  let skipClientBuild = false;
  let rebuildNative = false;
  const builderArgs = [];

  for (const arg of argv) {
    if (arg === "--skip-client-build") {
      skipClientBuild = true;
    } else if (arg === "--rebuild-native") {
      rebuildNative = true;
    } else {
      builderArgs.push(arg);
    }
  }

  return { skipClientBuild, rebuildNative, builderArgs };
}

function main() {
  const { skipClientBuild, rebuildNative, builderArgs } = parseCliArgs(
    process.argv.slice(2),
  );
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

  let didRebuildNative = false;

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

    if (!skipClientBuild) {
      runNpm(["run", "build"]);
    }

    if (rebuildNative) {
      if (!fs.existsSync(ELECTRON_REBUILD_CLI)) {
        throw new Error(
          `@electron/rebuild CLI not found at ${ELECTRON_REBUILD_CLI}`,
        );
      }
      console.log(
        "[build-electron] Rebuilding server better-sqlite3 for Electron ABI...",
      );
      run(process.execPath, [
        ELECTRON_REBUILD_CLI,
        "-m",
        "server",
        "-w",
        "better-sqlite3",
      ]);
      didRebuildNative = true;
    }

    if (!fs.existsSync(ELECTRON_BUILDER_CLI)) {
      throw new Error(
        `electron-builder CLI not found at ${ELECTRON_BUILDER_CLI}`,
      );
    }

    run(process.execPath, [ELECTRON_BUILDER_CLI, ...builderArgs]);
  } finally {
    fs.rmSync(GENERATED_OAUTH_PATH, { force: true });
    if (didRebuildNative) {
      console.log(
        "[build-electron] Restoring server better-sqlite3 for host Node.js ABI...",
      );
      runNpm(["--prefix", "server", "rebuild", "better-sqlite3"]);
    }
  }
}

main();
