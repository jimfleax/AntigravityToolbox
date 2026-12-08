import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import dotenv from "dotenv";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, "../..");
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

export function run(cmd, args, deps = {}) {
  const spawnSyncFn = deps.spawnSync ?? spawnSync;
  const exitFn = deps.exit ?? process.exit;
  const result = spawnSyncFn(cmd, args, {
    cwd: ROOT_DIR,
    stdio: "inherit",
    shell: false,
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    exitFn(result.status ?? 1);
  }
}

export function resolveNpmInvocation(args, deps = {}) {
  const platform = deps.platform ?? process.platform;
  const execPath = deps.execPath ?? process.execPath;
  const existsSyncFn = deps.existsSync ?? fs.existsSync;

  if (platform === "win32") {
    const pathApi = execPath.includes("\\") ? path.win32 : path;
    const npmCliPath = pathApi.join(
      pathApi.dirname(execPath),
      "node_modules",
      "npm",
      "bin",
      "npm-cli.js",
    );
    if (existsSyncFn(npmCliPath)) {
      return { cmd: execPath, args: [npmCliPath, ...args] };
    }
  }

  return { cmd: "npm", args: [...args] };
}

export function runNpm(args, deps = {}) {
  const { cmd, args: resolvedArgs } = resolveNpmInvocation(args, deps);
  run(cmd, resolvedArgs, deps);
}

export function parseCliArgs(argv = []) {
  let skipClientBuild = false;
  let rebuildNative = false;
  let requireBuiltinOAuth = false;
  const builderArgs = [];

  for (const arg of argv) {
    if (arg === "--skip-client-build") {
      skipClientBuild = true;
    } else if (arg === "--rebuild-native") {
      rebuildNative = true;
    } else if (arg === "--require-builtin-oauth") {
      requireBuiltinOAuth = true;
    } else {
      builderArgs.push(arg);
    }
  }

  return { skipClientBuild, rebuildNative, requireBuiltinOAuth, builderArgs };
}

export function buildElectronArgs(builderArgs = []) {
  const hasPublishFlag = builderArgs.some(
    (arg) =>
      arg === "--publish" ||
      arg === "-p" ||
      arg.startsWith("--publish=") ||
      arg.startsWith("-p="),
  );
  return hasPublishFlag ? [...builderArgs] : [...builderArgs, "--publish", "never"];
}

export function sanitizeSigningEnv(env = process.env) {
  for (const key of [
    "CSC_LINK",
    "CSC_KEY_PASSWORD",
    "WIN_CSC_LINK",
    "WIN_CSC_KEY_PASSWORD",
  ]) {
    if (typeof env[key] === "string" && env[key].trim() === "") {
      delete env[key];
    }
  }
}

export function resolveBuiltinOAuthBuildConfig(
  env = process.env,
  { requireBuiltinOAuth = false } = {},
) {
  const clientId = (
    env.ANTIGRAVITY_BUILTIN_GOOGLE_CLIENT_ID ||
    env.ANTIGRAVITY_GOOGLE_CLIENT_ID ||
    ""
  ).trim();
  const clientSecret = (
    env.ANTIGRAVITY_BUILTIN_GOOGLE_CLIENT_SECRET ||
    env.ANTIGRAVITY_GOOGLE_CLIENT_SECRET ||
    ""
  ).trim();

  if (requireBuiltinOAuth && !clientId) {
    throw new Error(
      "Built-in Google OAuth client ID is required for this packaged build, but neither ANTIGRAVITY_BUILTIN_GOOGLE_CLIENT_ID nor ANTIGRAVITY_GOOGLE_CLIENT_ID is set.",
    );
  }

  return { clientId, clientSecret: clientSecret || null };
}

function main() {
  const {
    skipClientBuild,
    rebuildNative,
    requireBuiltinOAuth: requireOAuthFlag,
    builderArgs,
  } = parseCliArgs(process.argv.slice(2));
  dotenv.config({ path: path.join(ROOT_DIR, ".env") });
  sanitizeSigningEnv(process.env);

  const requireBuiltinOAuth =
    requireOAuthFlag || process.env.ANTIGRAVITY_REQUIRE_BUILTIN_OAUTH === "1";
  const { clientId, clientSecret } = resolveBuiltinOAuthBuildConfig(
    process.env,
    { requireBuiltinOAuth },
  );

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

    run(process.execPath, [
      ELECTRON_BUILDER_CLI,
      ...buildElectronArgs(builderArgs),
    ]);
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

const isMainModule =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMainModule) {
  main();
}
