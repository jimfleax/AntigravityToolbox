import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { decrypt } from "../../src/utils/crypto.js";
import {
  createTestHubDb,
  createTestSecretStore,
  createAuthenticatedSession,
} from "../helpers/testAuth.js";

function createMockOAuthProvider(overrides = {}) {
  return {
    exchangeCodeForTokens: vi.fn(async () => ({
      access_token: "mock-access-token",
      id_token: "mock-id-token",
      scope: "openid email profile",
    })),
    fetchUserInfo: vi.fn(async () => ({
      sub: "google-sub-123",
      email: "alice@example.com",
      name: "Alice <Hub>",
      picture: "https://example.com/alice.png",
    })),
    ...overrides,
  };
}

describe("authRoutes.js", () => {
  let hubDb;
  let secretStore;

  beforeEach(() => {
    hubDb = createTestHubDb();
    secretStore = createTestSecretStore();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    hubDb.close();
  });

  describe("GET /api/auth/config", () => {
    it("does not expose POST or DELETE /api/auth/config and ignores app_settings OAuth rows", async () => {
      // Even if someone manually inserts OAuth credentials into app_settings, they must be ignored
      hubDb.run(
        `INSERT INTO app_settings (key, value, is_secret, updated_at) VALUES (?, ?, 0, ?)`,
        "google_oauth_client_id",
        "injected-db-client-id",
        new Date().toISOString(),
      );

      const app = createApp({
        hubDb,
        secretStore,
        oauthProvider: createMockOAuthProvider(),
        env: {},
        serveStatic: false,
      });

      const initial = await request(app).get("/api/auth/config");
      expect(initial.status).toBe(200);
      expect(initial.headers["cache-control"]).toBe("no-store, max-age=0");
      expect(initial.body).toEqual({
        configured: false,
        credentialSource: "none",
        electronLoopback: true,
      });

      const postUnauth = await request(app).post("/api/auth/config").send({
        clientId: "my-client-id.apps.googleusercontent.com",
        clientSecret: "super-secret-xyz",
      });
      expect(postUnauth.status).toBe(404);

      const session = await createAuthenticatedSession(hubDb, secretStore);
      const postAuth = await request(app)
        .post("/api/auth/config")
        .set("Authorization", `Bearer ${session.token}`)
        .send({ clientId: "updated-client-id" });
      expect(postAuth.status).toBe(404);

      const delAuth = await request(app)
        .delete("/api/auth/config")
        .set("Authorization", `Bearer ${session.token}`);
      expect(delAuth.status).toBe(404);
    });

    it("reflects env > builtin > none precedence", async () => {
      const appEnv = createApp({
        hubDb,
        secretStore,
        env: {
          ANTIGRAVITY_GOOGLE_CLIENT_ID: "env-client-id",
          ANTIGRAVITY_BUILTIN_GOOGLE_CLIENT_ID: "builtin-client-id",
        },
        serveStatic: false,
      });
      const resEnv = await request(appEnv).get("/api/auth/config");
      expect(resEnv.body).toEqual({
        configured: true,
        credentialSource: "env",
        electronLoopback: true,
      });

      const appBuiltin = createApp({
        hubDb,
        secretStore,
        env: { ANTIGRAVITY_BUILTIN_GOOGLE_CLIENT_ID: "builtin-client-id" },
        serveStatic: false,
      });
      const resBuiltin = await request(appBuiltin).get("/api/auth/config");
      expect(resBuiltin.body).toEqual({
        configured: true,
        credentialSource: "builtin",
        electronLoopback: true,
      });
    });
  });

  describe("GET /api/auth/session", () => {
    it("returns unauthenticated shape and authenticated projection without secret leakage", async () => {
      const app = createApp({
        hubDb,
        secretStore,
        env: {},
        serveStatic: false,
      });

      const unauth = await request(app).get("/api/auth/session");
      expect(unauth.status).toBe(200);
      expect(unauth.headers["cache-control"]).toBe("no-store, max-age=0");
      expect(unauth.body).toEqual({
        authenticated: false,
        offlineGrace: false,
        user: null,
        driveConnected: false,
      });

      const session = await createAuthenticatedSession(hubDb, secretStore, {
        ownerId: "owner-proj",
        email: "proj@example.com",
        driveRefreshTokenEnc: "encrypted-refresh-secret-value",
      });

      const authRes = await request(app)
        .get("/api/auth/session")
        .set("Cookie", session.cookieHeader);
      expect(authRes.status).toBe(200);
      expect(authRes.body).toEqual({
        authenticated: true,
        offlineGrace: false,
        user: {
          ownerId: "owner-proj",
          email: "proj@example.com",
          name: "Test User",
          picture: "",
        },
        driveConnected: true,
      });

      const serialized = JSON.stringify(authRes.body);
      expect(serialized).not.toContain("encrypted-refresh-secret-value");
      expect(serialized).not.toContain("drive_refresh_token_enc");
      expect(serialized).not.toContain("tx_secret_hash");
    });
  });

  describe("Web PKCE OAuth Flow & Callback", () => {
    it("initiates PKCE S256, validates agy_oauth_state, prevents callback replay, sanitizes redirectTo, and sets agy_session cookie", async () => {
      const provider = createMockOAuthProvider();
      const app = createApp({
        hubDb,
        secretStore,
        oauthProvider: provider,
        env: { ANTIGRAVITY_GOOGLE_CLIENT_ID: "web-client-id" },
        serveStatic: false,
      });

      const startRes = await request(app)
        .get("/api/auth/google?redirectTo=https://evil.example/phish&mode=web")
        .set("Host", "127.0.0.1:4123");

      expect(startRes.status).toBe(302);
      const locationUrl = new URL(startRes.headers.location);
      expect(locationUrl.origin).toBe("https://accounts.google.com");
      expect(locationUrl.searchParams.get("redirect_uri")).toMatch(
        /^http:\/\/127\.0\.0\.1:\d+\/api\/auth\/callback\/google$/,
      );
      expect(locationUrl.searchParams.get("code_challenge_method")).toBe(
        "S256",
      );
      expect(locationUrl.searchParams.get("scope")).toBe(
        "openid email profile",
      );

      const state = locationUrl.searchParams.get("state");
      const challenge = locationUrl.searchParams.get("code_challenge");

      const txRow = hubDb.get(
        "SELECT * FROM oauth_transactions WHERE state = ?",
        state,
      );
      expect(txRow).toBeTruthy();
      expect(txRow.redirect_to).toBe("/");
      const decryptedVerifier = decrypt(
        txRow.code_verifier_enc,
        secretStore.getMasterKey(),
      );
      const expectedChallenge = crypto
        .createHash("sha256")
        .update(decryptedVerifier)
        .digest("base64url");
      expect(challenge).toBe(expectedChallenge);

      const cookies = startRes.headers["set-cookie"];
      const stateCookie = cookies.find((c) => c.startsWith("agy_oauth_state="));
      expect(stateCookie).toBeTruthy();
      const stateCookieVal = stateCookie.split(";")[0].slice("agy_oauth_state=".length);
      expect(stateCookieVal.startsWith("enc.v1.")).toBe(true);
      expect(stateCookieVal).not.toBe(state);

      const cbRes = await request(app)
        .get(
          `/api/auth/callback/google?code=auth-code-123&state=${encodeURIComponent(state)}`,
        )
        .set("Host", "127.0.0.1:4123")
        .set("Cookie", stateCookie.split(";")[0]);

      expect(cbRes.status).toBe(302);
      expect(cbRes.headers.location).toBe("/");
      expect(provider.exchangeCodeForTokens).toHaveBeenCalledTimes(1);

      const cbCookies = cbRes.headers["set-cookie"];
      const sessionCookie = cbCookies.find((c) => c.startsWith("agy_session="));
      expect(sessionCookie).toBeTruthy();
      expect(sessionCookie).toContain("enc.v1.");
      expect(sessionCookie).not.toContain("eyJ");
      expect(sessionCookie).toContain("HttpOnly");
      expect(sessionCookie).toContain("Max-Age=2592000");

      const clearedStateCookie = cbCookies.find((c) =>
        c.startsWith("agy_oauth_state="),
      );
      expect(clearedStateCookie).toContain("Max-Age=0");

      // Replay callback must fail
      const replayRes = await request(app)
        .get(
          `/api/auth/callback/google?code=auth-code-123&state=${encodeURIComponent(state)}`,
        )
        .set("Cookie", stateCookie.split(";")[0]);
      expect(replayRes.status).toBe(302);
      expect(replayRes.headers.location).toContain(
        "/signin?error=auth_failed_state",
      );
    });

    it("redirects with typed error codes and redacts secrets on failure", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const { OAuthExchangeError, OAuthProfileError } =
        await import("../../src/utils/oauth/google.js");

      const providerTokenFail = createMockOAuthProvider({
        exchangeCodeForTokens: vi.fn(async () => {
          throw new OAuthExchangeError(
            "Token exchange failed: client_secret=super-leak-123",
          );
        }),
      });
      const appFail = createApp({
        hubDb,
        secretStore,
        oauthProvider: providerTokenFail,
        env: {
          ANTIGRAVITY_GOOGLE_CLIENT_ID: "web-client-id",
          ANTIGRAVITY_GOOGLE_CLIENT_SECRET: "super-leak-123",
        },
        serveStatic: false,
      });

      // access_denied
      const deniedRes = await request(appFail).get(
        "/api/auth/callback/google?error=access_denied",
      );
      expect(deniedRes.status).toBe(302);
      expect(deniedRes.headers.location).toBe("/signin?error=auth_cancelled");

      // missing params
      const missingRes = await request(appFail).get(
        "/api/auth/callback/google",
      );
      expect(missingRes.status).toBe(302);
      expect(missingRes.headers.location).toBe(
        "/signin?error=auth_failed_missing_params",
      );

      // token exchange failure
      const startRes = await request(appFail)
        .get("/api/auth/google")
        .set("Host", "127.0.0.1:4123");
      const state = new URL(startRes.headers.location).searchParams.get(
        "state",
      );
      const stateCookie = startRes.headers["set-cookie"][0].split(";")[0];

      const tokenFailRes = await request(appFail)
        .get(
          `/api/auth/callback/google?code=c1&state=${encodeURIComponent(state)}`,
        )
        .set("Host", "127.0.0.1:4123")
        .set("Cookie", stateCookie);
      expect(tokenFailRes.status).toBe(302);
      expect(tokenFailRes.headers.location).toBe(
        "/signin?error=auth_failed_token",
      );

      const loggedText = errorSpy.mock.calls.flat().map(String).join(" ");
      expect(loggedText).not.toContain("super-leak-123");

      // userinfo failure
      const providerUserFail = createMockOAuthProvider({
        fetchUserInfo: vi.fn(async () => {
          throw new OAuthProfileError("Userinfo unavailable");
        }),
      });
      const appUserFail = createApp({
        hubDb,
        secretStore,
        oauthProvider: providerUserFail,
        env: { ANTIGRAVITY_GOOGLE_CLIENT_ID: "web-client-id" },
        serveStatic: false,
      });
      const start2 = await request(appUserFail)
        .get("/api/auth/google")
        .set("Host", "127.0.0.1:4123");
      const state2 = new URL(start2.headers.location).searchParams.get("state");
      const cookie2 = start2.headers["set-cookie"][0].split(";")[0];
      const userFailRes = await request(appUserFail)
        .get(
          `/api/auth/callback/google?code=c2&state=${encodeURIComponent(state2)}`,
        )
        .set("Host", "127.0.0.1:4123")
        .set("Cookie", cookie2);
      expect(userFailRes.status).toBe(302);
      expect(userFailRes.headers.location).toBe(
        "/signin?error=auth_failed_userinfo",
      );
    });
  });

  describe("Electron txSecret OAuth Flow & Signout", () => {
    it("returns 503 OAUTH_NOT_CONFIGURED with clear safe message when OAuth is unconfigured", async () => {
      const app = createApp({
        hubDb,
        secretStore,
        oauthProvider: createMockOAuthProvider(),
        env: {},
        serveStatic: false,
      });

      const res = await request(app)
        .post("/api/auth/tx")
        .set("Host", "127.0.0.1:4555")
        .send({ mode: "electron" });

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

    it("enforces txSecret on poll/claim/cancel, renders escaped HTML, claims once, and signs out", async () => {
      const provider = createMockOAuthProvider();
      const app = createApp({
        hubDb,
        secretStore,
        oauthProvider: provider,
        env: { ANTIGRAVITY_GOOGLE_CLIENT_ID: "electron-client-id" },
        serveStatic: false,
      });

      const txCreate = await request(app)
        .post("/api/auth/tx")
        .set("Host", "127.0.0.1:4555")
        .send({ mode: "electron" });
      expect(txCreate.status).toBe(201);
      const { txId, txSecret, authUrl, expiresAt } = txCreate.body;
      expect(txId).toBeTruthy();
      expect(txSecret).toBeTruthy();
      expect(expiresAt).toBeTruthy();

      const state = new URL(authUrl).searchParams.get("state");

      // Poll without secret -> 401
      const pollNoSecret = await request(app).get(`/api/auth/tx/${txId}`);
      expect(pollNoSecret.status).toBe(401);

      // Poll with wrong secret -> 403
      const pollWrong = await request(app)
        .get(`/api/auth/tx/${txId}`)
        .set("X-Tx-Secret", "wrong-secret");
      expect(pollWrong.status).toBe(403);
      expect(pollWrong.body.error.code).toBe("INVALID_TX_SECRET");

      // Poll with valid secret -> pending
      const pollPending = await request(app)
        .get(`/api/auth/tx/${txId}`)
        .set("X-Tx-Secret", txSecret);
      expect(pollPending.status).toBe(200);
      expect(pollPending.body.status).toBe("pending");

      // Complete Google callback
      const cbRes = await request(app)
        .get(
          `/api/auth/callback/google?code=el-code&state=${encodeURIComponent(state)}`,
        )
        .set("Host", "127.0.0.1:4555");
      expect(cbRes.status).toBe(200);
      expect(cbRes.headers["content-type"]).toContain("text/html");
      expect(cbRes.text).toContain("Alice &lt;Hub&gt;");
      expect(cbRes.text).not.toContain("Alice <Hub>");

      // Poll -> completed
      const pollDone = await request(app)
        .get(`/api/auth/tx/${txId}`)
        .set("X-Tx-Secret", txSecret);
      expect(pollDone.status).toBe(200);
      expect(pollDone.body.status).toBe("completed");

      // Claim with wrong secret -> 403
      const claimWrong = await request(app)
        .post(`/api/auth/tx/${txId}/claim`)
        .send({ txSecret: "wrong-secret" });
      expect(claimWrong.status).toBe(403);

      // Claim with valid secret -> 200 + sessionToken + cookie
      const claimOk = await request(app)
        .post(`/api/auth/tx/${txId}/claim`)
        .send({ txSecret });
      expect(claimOk.status).toBe(200);
      expect(claimOk.body.user.email).toBe("alice@example.com");
      expect(claimOk.body.sessionToken).toBeTruthy();
      expect(claimOk.body.sessionToken.startsWith("eyJ")).toBe(true);
      const claimSessionCookie = claimOk.headers["set-cookie"].find((c) =>
        c.startsWith("agy_session="),
      );
      expect(claimSessionCookie).toBeTruthy();
      expect(claimSessionCookie).toContain("enc.v1.");
      expect(claimSessionCookie).not.toContain("eyJ");

      // Second claim -> 409 TX_ALREADY_CLAIMED
      const claimReplay = await request(app)
        .post(`/api/auth/tx/${txId}/claim`)
        .send({ txSecret });
      expect(claimReplay.status).toBe(409);
      expect(claimReplay.body.error.code).toBe("TX_ALREADY_CLAIMED");

      // Signout deletes session and clears cookie
      const signoutRes = await request(app)
        .post("/api/auth/signout")
        .set("Authorization", `Bearer ${claimOk.body.sessionToken}`);
      expect(signoutRes.status).toBe(200);
      expect(signoutRes.body).toEqual({ ok: true });
      expect(
        signoutRes.headers["set-cookie"].some(
          (c) => c.startsWith("agy_session=") && c.includes("Max-Age=0"),
        ),
      ).toBe(true);

      // Token is now rejected
      const afterSignout = await request(app)
        .post("/api/auth/signout")
        .set("Authorization", `Bearer ${claimOk.body.sessionToken}`);
      expect(afterSignout.status).toBe(401);

      // Cancel pending tx
      const tx2 = await request(app)
        .post("/api/auth/tx")
        .send({ mode: "electron" });
      const cancelRes = await request(app)
        .post(`/api/auth/tx/${tx2.body.txId}/cancel`)
        .send({ txSecret: tx2.body.txSecret });
      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.status).toBe("cancelled");

      // Electron error=access_denied&state=... updates tx to failed and renders HTML card
      const tx3 = await request(app)
        .post("/api/auth/tx")
        .send({ mode: "electron" });
      const state3 = new URL(tx3.body.authUrl).searchParams.get("state");
      const deniedElectron = await request(app).get(
        `/api/auth/callback/google?error=access_denied&state=${encodeURIComponent(state3)}`,
      );
      expect(deniedElectron.status).toBe(400);
      expect(deniedElectron.headers["content-type"]).toContain("text/html");
      expect(deniedElectron.text).toContain("auth_cancelled");
      const pollDenied = await request(app)
        .get(`/api/auth/tx/${tx3.body.txId}`)
        .set("X-Tx-Secret", tx3.body.txSecret);
      expect(pollDenied.status).toBe(200);
      expect(pollDenied.body).toEqual({
        status: "failed",
        errorCode: "auth_cancelled",
      });
    });

    it("createDefaultOAuthProvider exchanges tokens and normalizes google_<sub > + emailVerified", async () => {
      const { createDefaultOAuthProvider } =
        await import("../../src/utils/oauth/google.js");
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            access_token: "at-1",
            scope: "openid email profile",
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            sub: "999888",
            email: "bob@example.com",
            name: "Bob",
            picture: "https://example.com/bob.png",
            email_verified: true,
          }),
        });

      const provider = createDefaultOAuthProvider();
      const tokens = await provider.exchangeCodeForTokens({
        code: "c1",
        codeVerifier: "v1",
        clientId: "cid",
        redirectUri: "http://127.0.0.1:3001/api/auth/callback/google",
      });
      expect(tokens.access_token).toBe("at-1");

      const profile = await provider.fetchUserInfo({ accessToken: "at-1" });
      expect(profile).toEqual({
        sub: "999888",
        ownerId: "google_999888",
        email: "bob@example.com",
        name: "Bob",
        picture: "https://example.com/bob.png",
        emailVerified: true,
      });
      expect(fetchMock).toHaveBeenNthCalledWith(
        2,
        "https://www.googleapis.com/oauth2/v3/userinfo",
        expect.objectContaining({ headers: { Authorization: "Bearer at-1" } }),
      );
    });
  });

  describe("GET /api/auth/csrf", () => {
    it("issues a double-submit CSRF token and HttpOnly agy_csrf cookie", async () => {
      const app = createApp({
        hubDb,
        secretStore,
        env: {},
        serveStatic: false,
      });

      const res = await request(app).get("/api/auth/csrf");
      expect(res.status).toBe(200);
      expect(typeof res.body.csrfToken).toBe("string");
      expect(res.body.csrfToken.length).toBeGreaterThan(10);
      const csrfCookie = (res.headers["set-cookie"] || []).find((c) =>
        c.startsWith("agy_csrf="),
      );
      expect(csrfCookie).toBeTruthy();
      expect(csrfCookie).toContain("HttpOnly");
    });
  });

  describe("CSRF & Cookie Scope Enforcement Across /api and Static/SPA Routes", () => {
    it("enforces double-submit CSRF on cookie-authenticated POST /api/auth/signout while preserving unauthenticated 401", async () => {
      const app = createApp({
        hubDb,
        secretStore,
        env: {},
        serveStatic: false,
      });

      const unauthSignout = await request(app).post("/api/auth/signout");
      expect(unauthSignout.status).toBe(401);
      expect(unauthSignout.body.error.code).toBe("UNAUTHENTICATED");

      const session = await createAuthenticatedSession(hubDb, secretStore, {
        ownerId: "owner-csrf-signout",
        email: "signout@example.com",
      });

      const noCsrf = await request(app)
        .post("/api/auth/signout")
        .set("Cookie", session.cookieHeader);
      expect(noCsrf.status).toBe(403);
      expect(noCsrf.body.error.code).toBe("CSRF_TOKEN_INVALID");

      // Session remains active after rejected CSRF request
      const stillAuthed = await request(app)
        .get("/api/auth/session")
        .set("Cookie", session.cookieHeader);
      expect(stillAuthed.status).toBe(200);
      expect(stillAuthed.body.authenticated).toBe(true);

      const agent = request.agent(app);
      const csrfRes = await agent
        .get("/api/auth/csrf")
        .set("Cookie", session.cookieHeader);
      expect(csrfRes.status).toBe(200);
      const csrfToken = csrfRes.body.csrfToken;
      expect(csrfToken).toBeTruthy();

      const badCsrf = await agent
        .post("/api/auth/signout")
        .set("Cookie", session.cookieHeader)
        .set("X-CSRF-Token", "invalid-csrf-token");
      expect(badCsrf.status).toBe(403);
      expect(badCsrf.body.error.code).toBe("CSRF_TOKEN_INVALID");

      const okSignout = await agent
        .post("/api/auth/signout")
        .set("Cookie", session.cookieHeader)
        .set("X-CSRF-Token", csrfToken);
      expect(okSignout.status).toBe(200);
      expect(okSignout.body).toEqual({ ok: true });
      expect(
        (okSignout.headers["set-cookie"] || []).some(
          (c) => c.startsWith("agy_session=") && c.includes("Max-Age=0"),
        ),
      ).toBe(true);

      const afterSignout = await request(app)
        .get("/api/auth/session")
        .set("Cookie", session.cookieHeader);
      expect(afterSignout.status).toBe(200);
      expect(afterSignout.body.authenticated).toBe(false);
    });

    it("enforces double-submit CSRF on cookie-authenticated POST /api/integrations/google-drive/tx while preserving Bearer auth", async () => {
      const app = createApp({
        hubDb,
        secretStore,
        oauthProvider: createMockOAuthProvider(),
        env: {
          ANTIGRAVITY_GOOGLE_CLIENT_ID: "drive-client-id",
          ANTIGRAVITY_GOOGLE_CLIENT_SECRET: "drive-client-secret",
        },
        serveStatic: false,
      });

      const unauthTx = await request(app)
        .post("/api/integrations/google-drive/tx")
        .send({});
      expect(unauthTx.status).toBe(401);
      expect(unauthTx.body.error.code).toBe("UNAUTHENTICATED");

      const session = await createAuthenticatedSession(hubDb, secretStore, {
        ownerId: "owner-csrf-drive-tx",
        email: "drivetx@example.com",
      });

      const noCsrf = await request(app)
        .post("/api/integrations/google-drive/tx")
        .set("Cookie", session.cookieHeader)
        .send({});
      expect(noCsrf.status).toBe(403);
      expect(noCsrf.body.error.code).toBe("CSRF_TOKEN_INVALID");

      const agent = request.agent(app);
      const csrfRes = await agent
        .get("/api/auth/csrf")
        .set("Cookie", session.cookieHeader);
      expect(csrfRes.status).toBe(200);

      const badCsrf = await agent
        .post("/api/integrations/google-drive/tx")
        .set("Cookie", session.cookieHeader)
        .set("X-CSRF-Token", "tampered-token")
        .send({});
      expect(badCsrf.status).toBe(403);
      expect(badCsrf.body.error.code).toBe("CSRF_TOKEN_INVALID");

      const okCookieTx = await agent
        .post("/api/integrations/google-drive/tx")
        .set("Host", "127.0.0.1:4555")
        .set("Cookie", session.cookieHeader)
        .set("X-CSRF-Token", csrfRes.body.csrfToken)
        .send({});
      expect(okCookieTx.status).toBe(201);
      expect(okCookieTx.body.txId).toBeTruthy();

      const okBearerTx = await request(app)
        .post("/api/integrations/google-drive/tx")
        .set("Host", "127.0.0.1:4555")
        .set("Authorization", `Bearer ${session.token}`)
        .send({});
      expect(okBearerTx.status).toBe(201);
      expect(okBearerTx.body.txId).toBeTruthy();
    });

    it("serves non-/api static/SPA routes without cookie/CSRF side effects and rejects non-/api POST mutations", async () => {
      const tempDistDir = fs.mkdtempSync(
        path.join(os.tmpdir(), "agy-csrf-static-"),
      );
      try {
        fs.writeFileSync(
          path.join(tempDistDir, "index.html"),
          "<!doctype html><html><body>SPA</body></html>",
        );
        fs.writeFileSync(
          path.join(tempDistDir, "asset.txt"),
          "static-asset-ok",
        );

        const app = createApp({
          hubDb,
          secretStore,
          env: {},
          clientDistDir: tempDistDir,
          serveStatic: true,
        });
        const session = await createAuthenticatedSession(hubDb, secretStore, {
          ownerId: "owner-static-1",
        });

        const assetRes = await request(app)
          .get("/asset.txt")
          .set("Cookie", session.cookieHeader);
        expect(assetRes.status).toBe(200);
        expect(assetRes.text).toBe("static-asset-ok");
        expect(assetRes.headers["set-cookie"]).toBeUndefined();

        const spaGet = await request(app)
          .get("/settings")
          .set("Cookie", session.cookieHeader);
        expect(spaGet.status).toBe(200);
        expect(spaGet.text).toContain("SPA");
        expect(spaGet.headers["set-cookie"]).toBeUndefined();

        const nonApiPost = await request(app)
          .post("/settings")
          .set("Cookie", session.cookieHeader)
          .send({ test: true });
        expect(nonApiPost.status).toBe(404);
        expect(nonApiPost.headers["set-cookie"]).toBeUndefined();
      } finally {
        fs.rmSync(tempDistDir, { recursive: true, force: true });
      }
    });
  });
});
