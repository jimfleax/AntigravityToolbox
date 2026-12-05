import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import { SignJWT } from "jose";
import { createApp } from "../../src/app.js";
import { extractRequestToken } from "../../src/middleware/authMiddleware.js";
import { sealCookieValue } from "../../src/utils/crypto.js";
import {
  createTestHubDb,
  createTestSecretStore,
  createAuthenticatedSession,
} from "../helpers/testAuth.js";

describe("authMiddleware.js", () => {
  let hubDb;
  let secretStore;
  let app;

  beforeEach(() => {
    hubDb = createTestHubDb();
    secretStore = createTestSecretStore();
    app = createApp({
      hubDb,
      secretStore,
      serveStatic: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    hubDb.close();
  });

  it("allows public bypass routes including duplicate slashes", async () => {
    const publicPaths = [
      "/api/health",
      "/api/auth/config",
      "/api/auth/session",
      "//api/auth/session",
      "/api//auth/session",
    ];

    for (const p of publicPaths) {
      const res = await request(app).get(p);
      expect(res.status).not.toBe(401);
    }
  });

  it("rejects protected routes and path-traversal bypass attempts with 401 UNAUTHENTICATED and no-store", async () => {
    const protectedPaths = [
      "/api/conversations",
      "//api/conversations",
      "/api/auth/../conversations",
      "/api/auth/signout",
    ];

    for (const p of protectedPaths) {
      const method = p.endsWith("/signout") ? "post" : "get";
      const res = await request(app)[method](p);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHENTICATED");
      expect(res.headers["cache-control"]).toBe("no-store, max-age=0");
    }
  });

  it("supports agy_session cookie and gives Authorization: Bearer precedence", async () => {
    const sessionA = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-a",
      email: "a@example.com",
    });
    const sessionB = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-b",
      email: "b@example.com",
    });

    // Cookie alone works
    const resCookie = await request(app)
      .get("/api/auth/session")
      .set("Cookie", sessionA.cookieHeader);
    expect(resCookie.status).toBe(200);
    expect(resCookie.body.authenticated).toBe(true);
    expect(resCookie.body.user.ownerId).toBe("owner-a");

    // Bearer takes precedence over cookie
    const resBoth = await request(app)
      .get("/api/auth/session")
      .set("Cookie", sessionA.cookieHeader)
      .set("Authorization", `Bearer ${sessionB.token}`);
    expect(resBoth.status).toBe(200);
    expect(resBoth.body.user.ownerId).toBe("owner-b");
  });

  it("honors clockTolerance: 30 across JWT and DB sessions.expires_at", async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const { sha256Hex } = await import("../../src/utils/crypto.js");

    const mintWithExp = async (sid, expSec) => {
      const token = await new SignJWT({
        sub: "owner-clock",
        email: "clock@example.com",
        name: "Clock User",
        picture: "",
        sid,
        jti: sid,
      })
        .setProtectedHeader({ alg: "HS256" })
        .setIssuedAt(nowSec - 120)
        .setExpirationTime(expSec)
        .sign(secretStore.getAuthSecretBytes());

      const nowIso = new Date().toISOString();
      hubDb.run(
        `INSERT OR IGNORE INTO users (owner_id, email, name, picture, last_login_at, last_verified_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        "owner-clock",
        "clock@example.com",
        "Clock User",
        "",
        nowIso,
        nowIso,
        nowIso,
        nowIso,
      );
      hubDb.run(
        `INSERT INTO sessions (session_id, owner_id, token_hash, runtime_mode, expires_at, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        sid,
        "owner-clock",
        sha256Hex(token),
        "web",
        new Date(expSec * 1000).toISOString(),
        nowIso,
        nowIso,
      );
      return token;
    };

    // Expired by 15s -> within 30s tolerance -> passes
    const token15s = await mintWithExp("sid-15s", nowSec - 15);
    const res15 = await request(app)
      .post("/api/auth/signout")
      .set("Authorization", `Bearer ${token15s}`);
    expect(res15.status).toBe(200);

    // Expired by 45s -> outside 30s tolerance -> 401
    const token45s = await mintWithExp("sid-45s", nowSec - 45);
    const res45 = await request(app)
      .post("/api/auth/signout")
      .set("Authorization", `Bearer ${token45s}`);
    expect(res45.status).toBe(401);
  });

  it("rejects mismatched token_hash or revoked_at !== null with 401", async () => {
    const session = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-rev",
      email: "rev@example.com",
    });

    hubDb.run(
      "UPDATE sessions SET revoked_at = ? WHERE session_id = ?",
      new Date().toISOString(),
      session.sessionId,
    );
    const resRevoked = await request(app)
      .post("/api/auth/signout")
      .set("Authorization", `Bearer ${session.token}`);
    expect(resRevoked.status).toBe(401);

    const session2 = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-hash",
      email: "hash@example.com",
    });
    hubDb.run(
      "UPDATE sessions SET token_hash = ? WHERE session_id = ?",
      "wrong-hash",
      session2.sessionId,
    );
    const resBadHash = await request(app)
      .post("/api/auth/signout")
      .set("Authorization", `Bearer ${session2.token}`);
    expect(resBadHash.status).toBe(401);
  });

  it("supports offline grace when network is unreachable (globalThis.fetch throws ENETUNREACH)", async () => {
    const session = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-offline",
      email: "offline@example.com",
    });

    vi.spyOn(globalThis, "fetch").mockRejectedValue(
      Object.assign(new Error("ENETUNREACH"), { code: "ENETUNREACH" }),
    );

    const res = await request(app)
      .get("/api/auth/session")
      .set("Authorization", `Bearer ${session.token}`);

    expect(res.status).toBe(200);
    expect(res.body.authenticated).toBe(true);
    expect(res.body.user.ownerId).toBe("owner-offline");
  });

  it("propagates fatal key-custody errors instead of swallowing them as 401", async () => {
    const brokenSecretStore = {
      getAuthSecretBytes: () => {
        const err = new Error(
          "INSECURE_KEYFILE_PERMISSIONS: Keyfile permissions must be 0600",
        );
        err.code = "INSECURE_KEYFILE_PERMISSIONS";
        throw err;
      },
    };
    const brokenApp = createApp({
      hubDb,
      secretStore: brokenSecretStore,
      serveStatic: false,
    });

    const res = await request(brokenApp)
      .get("/api/conversations")
      .set("Authorization", "Bearer some-token");

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INSECURE_KEYFILE_PERMISSIONS");
  });

  it("handles pathological whitespace in Authorization Bearer header in linear time without ReDoS", async () => {
    const start = performance.now();
    const extracted = extractRequestToken({
      headers: { authorization: `Bearer ${" ".repeat(50000)}\n` },
    });
    const elapsedMs = performance.now() - start;

    expect(extracted).toBeNull();
    expect(elapsedMs).toBeLessThan(25);

    const res = await request(app)
      .get("/api/conversations")
      .set("Authorization", `Bearer ${" ".repeat(8000)} token`);
    expect(res.status).toBe(401);
  });

  it("authenticates sealed enc.v1 agy_session cookies and rejects tampered sealed cookies", async () => {
    const session = await createAuthenticatedSession(hubDb, secretStore, {
      ownerId: "owner-sealed",
      email: "sealed@example.com",
    });
    const sealedCookie = sealCookieValue(
      session.token,
      secretStore.getAuthSecretBytes(),
    );
    expect(sealedCookie.startsWith("enc.v1.")).toBe(true);

    const resOk = await request(app)
      .get("/api/auth/session")
      .set("Cookie", `agy_session=${sealedCookie}`);
    expect(resOk.status).toBe(200);
    expect(resOk.body.authenticated).toBe(true);
    expect(resOk.body.user.ownerId).toBe("owner-sealed");

    const tampered = `${sealedCookie.slice(0, -1)}${sealedCookie.endsWith("a") ? "b" : "a"}`;
    const resTampered = await request(app)
      .get("/api/conversations")
      .set("Cookie", `agy_session=${tampered}`);
    expect(resTampered.status).toBe(401);
  });
});
