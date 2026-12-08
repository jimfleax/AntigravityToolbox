import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  ROOT_DIR,
  buildElectronArgs,
  parseCliArgs,
  resolveBuiltinOAuthBuildConfig,
  resolveNpmInvocation,
  run,
  runNpm,
  sanitizeSigningEnv,
} from "./build-electron.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const expectedRootDir = path.resolve(__dirname, "../..");

test("build-electron exports ROOT_DIR and does not execute main on import", () => {
  assert.equal(ROOT_DIR, expectedRootDir);
});

test("resolveNpmInvocation and runNpm completely ignore process.env.npm_execpath", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-build-sec-"));
  const evilScript = path.join(tmpDir, "evil-npm.js");
  fs.writeFileSync(evilScript, "throw new Error('should never run');\n");

  const previousNpmExecPath = process.env.npm_execpath;
  process.env.npm_execpath = evilScript;

  try {
    const posixInvocation = resolveNpmInvocation(["run", "build"], {
      platform: "linux",
      execPath: "/usr/local/bin/node",
      existsSync: () => true,
    });
    assert.deepEqual(posixInvocation, {
      cmd: "npm",
      args: ["run", "build"],
    });
    assert.notEqual(posixInvocation.cmd, evilScript);
    assert.ok(!posixInvocation.args.includes(evilScript));

    const calls = [];
    runNpm(["run", "build"], {
      platform: "linux",
      execPath: "/usr/local/bin/node",
      existsSync: () => true,
      spawnSync: (cmd, args, opts) => {
        calls.push({ cmd, args, opts });
        return { status: 0 };
      },
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].cmd, "npm");
    assert.deepEqual(calls[0].args, ["run", "build"]);
    assert.ok(!calls[0].args.includes(evilScript));
    assert.equal(calls[0].opts.shell, false);
    assert.equal(calls[0].opts.cwd, expectedRootDir);

    const winCalls = [];
    runNpm(["run", "build"], {
      platform: "win32",
      execPath: "C:\\Program Files\\nodejs\\node.exe",
      existsSync: (p) =>
        p === "C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js",
      spawnSync: (cmd, args, opts) => {
        winCalls.push({ cmd, args, opts });
        return { status: 0 };
      },
    });
    assert.equal(winCalls.length, 1);
    assert.equal(winCalls[0].cmd, "C:\\Program Files\\nodejs\\node.exe");
    assert.deepEqual(winCalls[0].args, [
      "C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js",
      "run",
      "build",
    ]);
    assert.ok(!winCalls[0].args.includes(evilScript));
    assert.equal(winCalls[0].opts.shell, false);
    assert.equal(winCalls[0].opts.cwd, expectedRootDir);
  } finally {
    if (previousNpmExecPath === undefined) {
      delete process.env.npm_execpath;
    } else {
      process.env.npm_execpath = previousNpmExecPath;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("resolveNpmInvocation on win32 uses co-located npm-cli.js when present and never invokes cmd.exe", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-win-npm-"));
  try {
    const fakeNode = path.join(tmpDir, "node.exe");
    const npmCliPath = path.join(
      tmpDir,
      "node_modules",
      "npm",
      "bin",
      "npm-cli.js",
    );
    fs.mkdirSync(path.dirname(npmCliPath), { recursive: true });
    fs.writeFileSync(fakeNode, "");
    fs.writeFileSync(npmCliPath, "");

    const withCoLocated = resolveNpmInvocation(["--prefix", "server", "rebuild"], {
      platform: "win32",
      execPath: fakeNode,
    });
    assert.deepEqual(withCoLocated, {
      cmd: fakeNode,
      args: [npmCliPath, "--prefix", "server", "rebuild"],
    });
    assert.notEqual(withCoLocated.cmd.toLowerCase(), "cmd.exe");
    assert.ok(!withCoLocated.args.includes("/c"));

    const withoutCoLocated = resolveNpmInvocation(["run", "build"], {
      platform: "win32",
      execPath: path.join(tmpDir, "missing", "node.exe"),
      existsSync: () => false,
    });
    assert.deepEqual(withoutCoLocated, {
      cmd: "npm",
      args: ["run", "build"],
    });
    assert.notEqual(withoutCoLocated.cmd.toLowerCase(), "cmd.exe");
    assert.ok(!withoutCoLocated.args.includes("/c"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("run always enforces static shell: false, ROOT_DIR cwd, stdio: inherit, and handles errors/exit codes", () => {
  const calls = [];
  run("npm", ["run", "build"], {
    spawnSync: (cmd, args, opts) => {
      calls.push({ cmd, args, opts });
      return { status: 0 };
    },
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].cmd, "npm");
  assert.deepEqual(calls[0].args, ["run", "build"]);
  assert.deepEqual(calls[0].opts, {
    cwd: expectedRootDir,
    stdio: "inherit",
    shell: false,
  });

  assert.throws(
    () =>
      run("npm", ["run", "build"], {
        spawnSync: () => ({ error: new Error("ENOENT") }),
      }),
    /ENOENT/,
  );

  const exits = [];
  run("npm", ["run", "build"], {
    spawnSync: () => ({ status: 2 }),
    exit: (code) => {
      exits.push(code);
    },
  });
  assert.deepEqual(exits, [2]);
});

test("parseCliArgs preserves --linux, --win, --mac, --dir, --skip-client-build, --rebuild-native, and --require-builtin-oauth", () => {
  assert.deepEqual(parseCliArgs([]), {
    skipClientBuild: false,
    rebuildNative: false,
    requireBuiltinOAuth: false,
    builderArgs: [],
  });

  assert.deepEqual(
    parseCliArgs([
      "--linux",
      "AppImage",
      "deb",
      "--skip-client-build",
      "--rebuild-native",
      "--require-builtin-oauth",
    ]),
    {
      skipClientBuild: true,
      rebuildNative: true,
      requireBuiltinOAuth: true,
      builderArgs: ["--linux", "AppImage", "deb"],
    },
  );

  assert.deepEqual(
    parseCliArgs(["--win", "portable", "zip", "--mac", "zip", "--dir"]),
    {
      skipClientBuild: false,
      rebuildNative: false,
      requireBuiltinOAuth: false,
      builderArgs: ["--win", "portable", "zip", "--mac", "zip", "--dir"],
    },
  );
});

test("resolveBuiltinOAuthBuildConfig resolves builtin > standard env and enforces requireBuiltinOAuth", () => {
  assert.deepEqual(
    resolveBuiltinOAuthBuildConfig({
      ANTIGRAVITY_BUILTIN_GOOGLE_CLIENT_ID: " builtin-id ",
      ANTIGRAVITY_GOOGLE_CLIENT_ID: "env-id",
      ANTIGRAVITY_BUILTIN_GOOGLE_CLIENT_SECRET: " builtin-sec ",
    }),
    { clientId: "builtin-id", clientSecret: "builtin-sec" },
  );

  assert.deepEqual(
    resolveBuiltinOAuthBuildConfig({
      ANTIGRAVITY_GOOGLE_CLIENT_ID: "env-id",
    }),
    { clientId: "env-id", clientSecret: null },
  );

  assert.deepEqual(resolveBuiltinOAuthBuildConfig({}), {
    clientId: "",
    clientSecret: null,
  });

  assert.throws(
    () =>
      resolveBuiltinOAuthBuildConfig({}, { requireBuiltinOAuth: true }),
    /Built-in Google OAuth client ID is required/,
  );
});

test("buildElectronArgs defaults to --publish never unless --publish is provided", () => {
  assert.deepEqual(buildElectronArgs(["--linux", "AppImage"]), [
    "--linux",
    "AppImage",
    "--publish",
    "never",
  ]);
  assert.deepEqual(
    buildElectronArgs(["--linux", "AppImage", "--publish", "always"]),
    ["--linux", "AppImage", "--publish", "always"],
  );
  assert.deepEqual(buildElectronArgs(["--mac", "zip", "-p", "never"]), [
    "--mac",
    "zip",
    "-p",
    "never",
  ]);
});

test("sanitizeSigningEnv removes empty CSC_LINK variables that break macOS builds", () => {
  const env = {
    CSC_LINK: "",
    CSC_KEY_PASSWORD: "   ",
    WIN_CSC_LINK: "",
    KEEP_ME: "value",
  };
  sanitizeSigningEnv(env);
  assert.equal("CSC_LINK" in env, false);
  assert.equal("CSC_KEY_PASSWORD" in env, false);
  assert.equal("WIN_CSC_LINK" in env, false);
  assert.equal(env.KEEP_ME, "value");
});
