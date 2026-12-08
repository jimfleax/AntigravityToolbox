import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "../..");

test("release contract: package.json and CI workflow include server config and OAuth secrets", () => {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"),
  );
  assert.ok(Array.isArray(pkg.build?.files));
  for (const requiredGlob of [
    "electron/**/*",
    "server/src/**/*",
    "client/dist/**/*",
    "package.json",
  ]) {
    assert.ok(
      pkg.build.files.includes(requiredGlob),
      `package.json build.files must include ${requiredGlob}`,
    );
  }

  const workflow = fs.readFileSync(
    path.join(projectRoot, ".github/workflows/build-executables.yml"),
    "utf8",
  );
  assert.match(workflow, /secrets\.ANTIGRAVITY_BUILTIN_GOOGLE_CLIENT_ID/);
  assert.match(workflow, /secrets\.ANTIGRAVITY_BUILTIN_GOOGLE_CLIENT_SECRET/);
  assert.match(workflow, /ANTIGRAVITY_REQUIRE_BUILTIN_OAUTH/);
});

test("release contract: resolveGoogleOAuthConfig loads builtinOAuth.generated.json when packaged", async () => {
  const { resolveGoogleOAuthConfig } = await import(
    "../../server/src/utils/oauth/google.js"
  );
  const builtinPath = path.join(
    projectRoot,
    "server/src/config/builtinOAuth.generated.json",
  );
  const existed = fs.existsSync(builtinPath);
  const previousContent = existed ? fs.readFileSync(builtinPath, "utf8") : null;

  try {
    fs.writeFileSync(
      builtinPath,
      JSON.stringify({
        clientId: "release-test-client-id",
        clientSecret: "release-test-client-secret",
      }),
      "utf8",
    );

    const resolved = resolveGoogleOAuthConfig({ env: {} });
    assert.deepEqual(resolved, {
      configured: true,
      credentialSource: "builtin",
      clientId: "release-test-client-id",
      clientSecret: "release-test-client-secret",
    });
  } finally {
    if (existed) {
      fs.writeFileSync(builtinPath, previousContent, "utf8");
    } else {
      fs.rmSync(builtinPath, { force: true });
    }
  }
});
