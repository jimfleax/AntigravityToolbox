import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import {
  createTestHubDb,
  createTestSecretStore,
  createAuthenticatedSession,
  createAuthedAgent,
} from "../helpers/testAuth.js";
import { createFakeDriveAdapter } from "../helpers/fakeDriveAdapter.js";
import { decrypt, encrypt, sha256Hex } from "../../src/utils/crypto.js";

function extractCookieValue(setCookieHeaders, cookieName) {
  const list = Array.isArray(setCookieHeaders)
    ? setCookieHeaders
    : [setCookieHeaders].filter(Boolean);
  for (const raw of list) {
    if (raw.startsWith(`${cookieName}=`)) {
      return raw.split(";")[0].slice(cookieName.length + 1);
    }
  }
  return null;
}

describe("Google Drive Integration Routes (/api/integrations/google-drive*)", () => {
  let hubDb;
  let secretStore;
  let fakeDrive;
  let oauthProvider;
  let electronHooks;
  let app;

  beforeEach(() => {
    hubDb = createTestHubDb();
    secretStore = createTestSecretStore();
    fakeDrive = createFakeDriveAdapter();
    oauthProvider = {
      exchangeCodeForTokens: vi.fn(async () => ({
        access_token: "drive-access-token",
        refresh_token: "drive-refresh-token-123",
        scope: "https://www.googleapis.com/auth/drive.file",
      })),
      revokeToken: vi.fn(async () => ({ ok: true })),
    };
    electronHooks = {
      focusWindow: vi.fn(),
    };
    app = createApp({
      hubDb,
      secretStore,
      driveAdapter: fakeDrive,
      oauthProvider,
      electronHooks,
      env: {
        ...process.env,
        ANTIGRAVITY_GOOGLE_CLIENT_ID: "test-google-client-id",
        ANTIGRAVITY_GOOGLE_CLIENT_SECRET: "test-google-client-secret",
      },
    });
  });

  afterEach(() => {
    try {
      hubDb.close();
    } catch {}
  });

  it("rejects unauthenticated requests with 401 UNAUTHENTICATED and Cache-Control: no-store", async () => {
    const endpoints = [
      ["get", "/api/integrations/google-drive"],
      ["post", "/api/integrations/google-drive/tx"],
      ["get", "/api/integrations/google-drive/status"],
      ["post", "/api/integrations/google-drive/disconnect"],
    ];

    for (const [method, url] of endpoints) {
      const res = await request(app)[method](url);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHENTICATED");
      expect(res.headers["cache-control"]).toBe("no-store, max-age=0");
    }
  });

  it("completes Web OAuth flow, enforces drive.file scope & refresh_token, rejects replay, and encrypts token", async () => {
    const auth = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-web-1",
      email: "alice@example.com",
    });
    const agent = createAuthedAgent(app, auth);

    const initRes = await agent.get(
      "/api/integrations/google-drive?mode=web&redirectTo=/sync",
    );
    expect(initRes.status).toBe(302);
    expect(initRes.headers["cache-control"]).toBe("no-store, max-age=0");

    const location = new URL(initRes.headers.location);
    expect(location.origin).toBe("https://accounts.google.com");
    expect(location.searchParams.get("scope")).toContain(
      "https://www.googleapis.com/auth/drive.file",
    );
    expect(location.searchParams.get("access_type")).toBe("offline");
    expect(location.searchParams.get("prompt")).toBe("consent");
    expect(location.searchParams.get("login_hint")).toBe("alice@example.com");
    expect(location.searchParams.get("code_challenge_method")).toBe("S256");

    const stateCookie = extractCookieValue(
      initRes.headers["set-cookie"],
      "agy_integration_state",
    );
    expect(stateCookie).toBeTruthy();
    expect(stateCookie.startsWith("enc.v1.")).toBe(true);

    const txRow = hubDb.get(
      "SELECT state, tx_secret_hash FROM oauth_transactions WHERE owner_id = ? AND flow = 'drive'",
      auth.ownerId,
    );
    expect(txRow).toBeTruthy();
    expect(stateCookie).not.toContain(txRow.state);
    expect(txRow.tx_secret_hash).not.toBe(sha256Hex(txRow.state));

    const stateParam = location.searchParams.get("state");
    // Tampered state cookie must fail cleanly
    const tamperedCookie = `${stateCookie.slice(0, -1)}${stateCookie.endsWith("A") ? "B" : "A"}`;
    const tamperedCbRes = await request(app)
      .get(
        `/api/integrations/google-drive/callback?code=auth-code-1&state=${encodeURIComponent(stateParam)}`,
      )
      .set("Cookie", `agy_integration_state=${tamperedCookie}`);
    expect(tamperedCbRes.status).toBe(302);
    expect(tamperedCbRes.headers.location).toContain("drive_error=drive_failed_state");

    const cbRes = await request(app)
      .get(
        `/api/integrations/google-drive/callback?code=auth-code-1&state=${encodeURIComponent(stateParam)}`,
      )
      .set("Cookie", `agy_integration_state=${stateCookie}`);

    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.location).toBe("/sync?drive_connected=1");

    const userRow = hubDb.get(
      "SELECT drive_refresh_token_enc FROM users WHERE owner_id = ?",
      auth.ownerId,
    );
    expect(userRow.drive_refresh_token_enc).toBeTruthy();
    expect(
      decrypt(userRow.drive_refresh_token_enc, secretStore.getMasterKey()),
    ).toBe("drive-refresh-token-123");

    // Replay with same state must fail
    const replayRes = await request(app)
      .get(
        `/api/integrations/google-drive/callback?code=auth-code-1&state=${encodeURIComponent(stateParam)}`,
      )
      .set("Cookie", `agy_integration_state=${stateCookie}`);
    expect(replayRes.status).toBe(302);
    expect(replayRes.headers.location).toContain("drive_error=");
  });

  it("rejects missing drive.file scope or missing refresh_token on web callback", async () => {
    const auth = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-scope-1",
    });
    const agent = createAuthedAgent(app, auth);

    // 1. Missing drive.file scope
    oauthProvider.exchangeCodeForTokens.mockResolvedValueOnce({
      access_token: "at",
      refresh_token: "rt",
      scope: "openid email",
    });
    const init1 = await agent.get("/api/integrations/google-drive?mode=web");
    const cookie1 = extractCookieValue(
      init1.headers["set-cookie"],
      "agy_integration_state",
    );
    const state1 = new URL(init1.headers.location).searchParams.get("state");
    const cb1 = await request(app)
      .get(
        `/api/integrations/google-drive/callback?code=c1&state=${encodeURIComponent(state1)}`,
      )
      .set("Cookie", `agy_integration_state=${cookie1}`);
    expect(cb1.status).toBe(302);
    expect(cb1.headers.location).toContain("drive_error=drive_scope_missing");

    // 2. Missing refresh_token
    oauthProvider.exchangeCodeForTokens.mockResolvedValueOnce({
      access_token: "at",
      scope: "https://www.googleapis.com/auth/drive.file",
    });
    const init2 = await agent.get("/api/integrations/google-drive?mode=web");
    const cookie2 = extractCookieValue(
      init2.headers["set-cookie"],
      "agy_integration_state",
    );
    const state2 = new URL(init2.headers.location).searchParams.get("state");
    const cb2 = await request(app)
      .get(
        `/api/integrations/google-drive/callback?code=c2&state=${encodeURIComponent(state2)}`,
      )
      .set("Cookie", `agy_integration_state=${cookie2}`);
    expect(cb2.status).toBe(302);
    expect(cb2.headers.location).toContain("drive_error=drive_token_missing");
  });

  it("completes Electron Drive tx flow, focuses window, and updates tx status to completed", async () => {
    const auth = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-elec-1",
      name: "<script>Bob</script>",
    });
    const agent = createAuthedAgent(app, auth);

    const txRes = await agent
      .post("/api/integrations/google-drive/tx")
      .send({});
    expect(txRes.status).toBe(201);
    expect(txRes.body.txId).toBeTruthy();
    expect(txRes.body.txSecret).toBeTruthy();
    expect(txRes.body.authUrl).toContain("accounts.google.com");

    const stateParam = new URL(txRes.body.authUrl).searchParams.get("state");
    const cbRes = await request(app).get(
      `/api/integrations/google-drive/callback?code=elec-code&state=${encodeURIComponent(stateParam)}`,
    );

    expect(cbRes.status).toBe(200);
    expect(cbRes.headers["content-security-policy"]).toContain(
      "default-src 'none'",
    );
    expect(cbRes.text).not.toContain("<script>Bob</script>");
    expect(electronHooks.focusWindow).toHaveBeenCalledTimes(1);

    const pollRes = await request(app)
      .get(`/api/auth/tx/${txRes.body.txId}`)
      .set("X-Tx-Secret", txRes.body.txSecret);
    expect(pollRes.status).toBe(200);
    expect(pollRes.body.status).toBe("completed");
  });

  it("handles status (disconnected, connected with quota, offline, TokenRevokedError) and disconnect", async () => {
    const auth = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-status-1",
    });
    const agent = createAuthedAgent(app, auth);

    // Disconnected
    const s1 = await agent.get("/api/integrations/google-drive/status");
    expect(s1.status).toBe(200);
    expect(s1.body).toEqual({
      connected: false,
      folderId: null,
      folderUrl: null,
      quota: null,
      networkOnline: true,
    });

    // Connect user in hub.db
    const enc = encrypt("rt-status-1", secretStore.getMasterKey());
    hubDb.run(
      "UPDATE users SET drive_refresh_token_enc = ?, drive_connected_at = ? WHERE owner_id = ?",
      enc,
      new Date().toISOString(),
      auth.ownerId,
    );

    const s2 = await agent.get("/api/integrations/google-drive/status");
    expect(s2.status).toBe(200);
    expect(s2.body.connected).toBe(true);
    expect(s2.body.folderId).toBeTruthy();
    expect(s2.body.folderUrl).toContain(s2.body.folderId);
    expect(s2.body.quota).toHaveProperty("usedInDrive");
    expect(s2.body.networkOnline).toBe(true);

    // Offline resilience
    fakeDrive.simulateOffline(true);
    const s3 = await agent.get(
      "/api/integrations/google-drive/status?refresh=true",
    );
    expect(s3.status).toBe(200);
    expect(s3.body.connected).toBe(true);
    expect(s3.body.networkOnline).toBe(false);
    fakeDrive.simulateOffline(false);

    // TokenRevokedError -> 401 INTEGRATION_ERROR + clears DB tokens
    fakeDrive.simulateRevoked(auth.ownerId, true);
    const s4 = await agent.get(
      "/api/integrations/google-drive/status?refresh=true",
    );
    expect(s4.status).toBe(401);
    expect(s4.body.error.code).toBe("INTEGRATION_ERROR");
    const clearedRow = hubDb.get(
      "SELECT drive_refresh_token_enc, drive_folder_id FROM users WHERE owner_id = ?",
      auth.ownerId,
    );
    expect(clearedRow.drive_refresh_token_enc).toBeNull();
    expect(clearedRow.drive_folder_id).toBeNull();

    // CRYPTO_DECRYPT_ERROR (e.g. token encrypted with different master key) -> 401 INTEGRATION_ERROR + clears DB tokens
    const wrongKeyEnc = encrypt(
      "rt-wrong-key",
      "different-master-key-0123456789abcdef",
    );
    hubDb.run(
      "UPDATE users SET drive_refresh_token_enc = ? WHERE owner_id = ?",
      wrongKeyEnc,
      auth.ownerId,
    );
    const sDecryptErr = await agent.get(
      "/api/integrations/google-drive/status?refresh=true",
    );
    expect(sDecryptErr.status).toBe(401);
    expect(sDecryptErr.body.error.code).toBe("INTEGRATION_ERROR");
    const clearedWrongKeyRow = hubDb.get(
      "SELECT drive_refresh_token_enc, drive_folder_id FROM users WHERE owner_id = ?",
      auth.ownerId,
    );
    expect(clearedWrongKeyRow.drive_refresh_token_enc).toBeNull();
    expect(clearedWrongKeyRow.drive_folder_id).toBeNull();

    // Disconnect even when remote revoke fails
    fakeDrive.simulateRevoked(auth.ownerId, false);
    hubDb.run(
      "UPDATE users SET drive_refresh_token_enc = ? WHERE owner_id = ?",
      enc,
      auth.ownerId,
    );
    oauthProvider.revokeToken.mockRejectedValueOnce(new Error("Network down"));
    const discRes = await agent
      .post("/api/integrations/google-drive/disconnect")
      .send({});
    expect(discRes.status).toBe(200);
    expect(discRes.body).toEqual({ connected: false });
    const postDisc = hubDb.get(
      "SELECT drive_refresh_token_enc FROM users WHERE owner_id = ?",
      auth.ownerId,
    );
    expect(postDisc.drive_refresh_token_enc).toBeNull();
  });

  it("pins Drive OAuth redirectUri to 127.0.0.1 despite spoofed Host/X-Forwarded-Proto and handles corrupted code_verifier_enc gracefully", async () => {
    const auth = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-pin-1",
    });
    const agent = createAuthedAgent(app, auth);

    const connectRes = await agent
      .get("/api/integrations/google-drive?mode=web&redirectTo=/sync")
      .set("Host", "localhost.evil.com:9999")
      .set("X-Forwarded-Proto", "https");
    expect(connectRes.status).toBe(302);
    const authUrl = new URL(connectRes.headers.location);
    const redirectUri = new URL(authUrl.searchParams.get("redirect_uri"));
    expect(redirectUri.protocol).toBe("http:");
    expect(redirectUri.hostname).toBe("127.0.0.1");
    expect(redirectUri.pathname).toBe(
      "/api/integrations/google-drive/callback",
    );

    // Corrupt code_verifier_enc in oauth_transactions -> redirects with drive_failed_state (not 500)
    const stateJwt = authUrl.searchParams.get("state");
    hubDb.run(
      "UPDATE oauth_transactions SET code_verifier_enc = 'corrupted-ciphertext' WHERE owner_id = ?",
      auth.ownerId,
    );
    const cbRes = await agent.get(
      `/api/integrations/google-drive/callback?code=abc&state=${encodeURIComponent(stateJwt)}`,
    );
    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.location).toContain("drive_error=drive_failed_state");
  });

  it("blocks open-redirect payloads on /api/integrations/google-drive when OAuth is unconfigured", async () => {
    const unconfiguredApp = createApp({
      hubDb,
      secretStore,
      driveAdapter: fakeDrive,
      oauthProvider,
      electronHooks,
      env: {},
      serveStatic: false,
    });
    const auth = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-redir-1",
    });
    const agent = createAuthedAgent(unconfiguredApp, auth);

    for (const badTarget of ["//evil.example/phish", "https://evil.example", "\\\\evil"]) {
      const res = await agent.get(
        `/api/integrations/google-drive?redirectTo=${encodeURIComponent(badTarget)}`,
      );
      expect(res.status).toBe(302);
      expect(res.headers.location).toBe("/?drive_error=oauth_not_configured");
    }

    const okRes = await agent.get(
      "/api/integrations/google-drive?redirectTo=%2Fsync%3Ftab%3Dbackup",
    );
    expect(okRes.status).toBe(302);
    expect(okRes.headers.location).toBe(
      "/sync?tab=backup&drive_error=oauth_not_configured",
    );

    // Unknown route path is mapped to "/" by the static route allowlist
    const unknownRouteRes = await agent.get(
      "/api/integrations/google-drive?redirectTo=%2Funknown-route%3Ftab%3D1",
    );
    expect(unknownRouteRes.status).toBe(302);
    expect(unknownRouteRes.headers.location).toBe(
      "/?tab=1&drive_error=oauth_not_configured",
    );
  });

  it("returns 503 OAUTH_NOT_CONFIGURED with clear safe message on POST /api/integrations/google-drive/tx when OAuth is unconfigured", async () => {
    const unconfiguredApp = createApp({
      hubDb,
      secretStore,
      driveAdapter: fakeDrive,
      oauthProvider,
      electronHooks,
      env: {},
      serveStatic: false,
    });
    const auth = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-unconfigured-tx",
    });
    const agent = createAuthedAgent(unconfiguredApp, auth);

    const res = await agent.post("/api/integrations/google-drive/tx").send({});
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      error: {
        code: "OAUTH_NOT_CONFIGURED",
        message: "Google OAuth credentials are not configured",
        retryable: false,
        details: {},
      },
    });
  });
});
