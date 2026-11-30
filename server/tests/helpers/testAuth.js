import request from "supertest";
import { openHubDb } from "../../src/db/hubConnection.js";
import { createSecretStore } from "../../src/utils/secretStore.js";
import { issueSessionToken } from "../../src/services/authService.js";

export function createTestHubDb() {
  return openHubDb({ path: ":memory:" });
}

export function createTestSecretStore(overrides = {}) {
  return createSecretStore({
    env: {
      HUB_ENCRYPTION_KEY:
        overrides.masterKey || "test-hub-encryption-key-0123456789abcdef",
      AUTH_SECRET: overrides.authSecret || "test-auth-secret-0123456789abcdef",
    },
  });
}

export async function createAuthenticatedSession(
  hubDb,
  secretStore,
  options = {},
) {
  const {
    ownerId = "test-owner-1",
    email = "tester@example.com",
    name = "Test User",
    picture = "",
    runtimeMode = "web",
    driveRefreshTokenEnc = null,
  } = options;

  const nowIso = new Date().toISOString();
  hubDb.run(
    `INSERT INTO users (owner_id, email, name, picture, drive_refresh_token_enc, last_login_at, last_verified_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(owner_id) DO UPDATE SET
       email = excluded.email,
       name = excluded.name,
       picture = excluded.picture,
       drive_refresh_token_enc = COALESCE(excluded.drive_refresh_token_enc, users.drive_refresh_token_enc),
       updated_at = excluded.updated_at`,
    ownerId,
    email,
    name,
    picture,
    driveRefreshTokenEnc,
    nowIso,
    nowIso,
    nowIso,
    nowIso,
  );

  const { sessionId, token, expiresAt } = await issueSessionToken({
    hubDb,
    secretStore,
    user: { ownerId, email, name, picture },
    runtimeMode,
  });

  return {
    ownerId,
    sessionId,
    token,
    expiresAt,
    cookieHeader: `agy_session=${token}`,
    authHeader: `Bearer ${token}`,
  };
}

export function createAuthedAgent(app, auth) {
  const base = request(app);
  const wrap = (method) => (url) =>
    base[method](url).set("Authorization", `Bearer ${auth.token}`);
  return {
    get: wrap("get"),
    post: wrap("post"),
    put: wrap("put"),
    patch: wrap("patch"),
    delete: wrap("delete"),
  };
}
