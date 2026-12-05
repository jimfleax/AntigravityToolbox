import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import crypto from "node:crypto";
import http from "node:http";
import https from "node:https";
import { openHubDb, closeHubConnections } from "../../src/db/hubConnection.js";
import {
  normalizeUserStatusResponse,
  callGetUserStatus,
  getUsageAndQuota,
  clearCachedUsageSnapshot,
  resetUsageServiceMemoryCache,
  launchAntigravityIde,
} from "../../src/services/usage/usageService.js";

function derLen(len) {
  if (len < 128) return Buffer.from([len]);
  const bytes = [];
  let n = len;
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function derTag(tag, ...parts) {
  const body = Buffer.concat(parts);
  return Buffer.concat([Buffer.from([tag]), derLen(body.length), body]);
}

function derInt(buf) {
  const b = buf[0] & 0x80 ? Buffer.concat([Buffer.from([0]), buf]) : buf;
  return derTag(0x02, b);
}

function derUtcTime(date) {
  const s = date.toISOString().replace(/[-:T]/g, "").slice(2, 14) + "Z";
  return derTag(0x17, Buffer.from(s, "ascii"));
}

function createEphemeralSelfSignedCert(commonName = "127.0.0.1") {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  const spki = publicKey.export({ type: "spki", format: "der" });
  const ecdsaSha256Alg = derTag(
    0x30,
    Buffer.from("06082a8648ce3d040302", "hex"),
  );
  const cnAttr = derTag(
    0x31,
    derTag(
      0x30,
      Buffer.from("0603550403", "hex"),
      derTag(0x0c, Buffer.from(commonName, "utf8")),
    ),
  );
  const name = derTag(0x30, cnAttr);
  const now = new Date();
  const later = new Date(now.getTime() + 86_400_000);
  const validity = derTag(0x30, derUtcTime(now), derUtcTime(later));
  const serial = derInt(
    crypto.randomBytes(8).map((v, i) => (i === 0 ? (v & 0x7f) | 1 : v)),
  );
  const version = derTag(0xa0, derInt(Buffer.from([2])));
  const tbs = derTag(
    0x30,
    version,
    serial,
    ecdsaSha256Alg,
    name,
    validity,
    name,
    spki,
  );
  const sig = crypto.sign("sha256", tbs, privateKey);
  const certDer = derTag(
    0x30,
    tbs,
    ecdsaSha256Alg,
    derTag(0x03, Buffer.concat([Buffer.from([0]), sig])),
  );
  const cert =
    "-----BEGIN CERTIFICATE-----\n" +
    certDer.toString("base64").match(/.{1,64}/g).join("\n") +
    "\n-----END CERTIFICATE-----\n";
  const key = privateKey.export({ type: "pkcs8", format: "pem" });
  const fingerprint256 = new crypto.X509Certificate(cert).fingerprint256;
  return { cert, key, fingerprint256 };
}

describe("usageService", () => {
  let hubDb;

  beforeEach(() => {
    resetUsageServiceMemoryCache();
    hubDb = openHubDb({ path: ":memory:" });
  });

  afterEach(() => {
    resetUsageServiceMemoryCache();
    closeHubConnections();
  });

  describe("normalizeUserStatusResponse", () => {
    it("normalizes account, plan, credits, top-up, and per-model quota info", () => {
      const normalized = normalizeUserStatusResponse({
        userStatus: {
          name: "Ada Lovelace",
          email: "ada@example.com",
          pro: true,
          userTier: {
            id: "g1-pro-tier",
            name: "Google AI Pro",
            description: "Pro tier",
          },
          planInfo: {
            planName: "Pro",
            teamsTier: "TEAMS_TIER_PRO",
            maxNumPremiumChatMessages: 500,
            hasAutocompleteFastMode: true,
          },
          planStatus: {
            planStart: "2026-12-01T00:00:00Z",
            planEnd: "2027-01-01T00:00:00Z",
            availablePromptCredits: 400,
            usedPromptCredits: 100,
            availableFlowCredits: 800,
            usedFlowCredits: 200,
            availableFlexCredits: 50,
            usedFlexCredits: 10,
            topUpStatus: {
              topUpEnabled: true,
              monthlyTopUpAmount: 100,
              topUpSpent: 25,
            },
          },
          cascadeModelConfigData: {
            clientModelConfigs: [
              {
                label: "Gemini 3 Pro",
                modelId: "gemini-3-pro",
                provider: "MODEL_PROVIDER_GOOGLE",
                pricingType: "MODEL_PRICING_TYPE_STATIC_CREDIT",
                creditMultiplier: 1,
                isRecommended: true,
                supportsImages: true,
                supportsThoughtCirculation: true,
                quotaInfo: {
                  remainingFraction: 0.72,
                  resetTime: "2026-12-04T08:00:00Z",
                },
              },
            ],
          },
        },
      });

      expect(normalized.account).toMatchObject({
        name: "Ada Lovelace",
        email: "ada@example.com",
        pro: true,
        tierName: "Google AI Pro",
      });
      expect(normalized.plan).toMatchObject({
        planName: "Pro",
        teamsTier: "TEAMS_TIER_PRO",
        maxNumPremiumChatMessages: 500,
      });
      expect(normalized.credits.prompt).toEqual({
        available: 400,
        used: 100,
        total: 500,
        remainingPercent: 80,
      });
      expect(normalized.credits.flow).toEqual({
        available: 800,
        used: 200,
        total: 1000,
        remainingPercent: 80,
      });
      expect(normalized.models).toHaveLength(1);
      expect(normalized.models[0]).toMatchObject({
        label: "Gemini 3 Pro",
        modelId: "gemini-3-pro",
        provider: "Google",
        remainingFraction: 0.72,
        remainingPercent: 72,
        resetTime: "2026-12-04T08:00:00Z",
        isRecommended: true,
        supportsImages: true,
        supportsThinking: true,
      });
    });

    it("handles empty or partial proto3 responses gracefully", () => {
      const normalized = normalizeUserStatusResponse({});
      expect(normalized.account.email).toBeNull();
      expect(normalized.credits.prompt.total).toBeNull();
      expect(normalized.models).toEqual([]);
    });
  });

  describe("callGetUserStatus", () => {
    it("sends POST with X-Codeium-Csrf-Token and parses JSON response", async () => {
      const server = http.createServer((req, res) => {
        expect(req.method).toBe("POST");
        expect(req.url).toBe(
          "/exa.language_server_pb.LanguageServerService/GetUserStatus",
        );
        expect(req.headers["x-codeium-csrf-token"]).toBe("csrf-test-123");
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            userStatus: { email: "ada@example.com", name: "Ada" },
          }),
        );
      });

      await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
      const { port } = server.address();

      try {
        const result = await callGetUserStatus({
          port,
          csrfToken: "csrf-test-123",
          protocol: "http",
        });
        expect(result.userStatus.email).toBe("ada@example.com");
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }
    });

    it.each([0, -1, 70000, "abc", 1.5, null, undefined])(
      "rejects invalid port %p without opening a socket",
      async (invalidPort) => {
        const httpsSpy = vi.spyOn(https, "request");
        const httpSpy = vi.spyOn(http, "request");
        try {
          await expect(
            callGetUserStatus({
              port: invalidPort,
              csrfToken: "csrf-test-123",
              protocol: "https",
            }),
          ).rejects.toMatchObject({
            code: "ERR_INVALID_PORT",
          });
          expect(httpsSpy).not.toHaveBeenCalled();
          expect(httpSpy).not.toHaveBeenCalled();
        } finally {
          httpsSpy.mockRestore();
          httpSpy.mockRestore();
        }
      },
    );

    it("connects over HTTPS, parses JSON, and reports peer certificate fingerprint256", async () => {
      const certInfo = createEphemeralSelfSignedCert();
      const server = https.createServer(
        { key: certInfo.key, cert: certInfo.cert },
        (req, res) => {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              userStatus: { email: "tls@example.com", name: "TLS User" },
            }),
          );
        },
      );

      await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
      const { port } = server.address();
      let callbackFingerprint = null;

      try {
        const result = await callGetUserStatus({
          port,
          csrfToken: "csrf-tls-123",
          protocol: "https",
          onPeerCertificate: (fp) => {
            callbackFingerprint = fp;
          },
        });
        expect(result.userStatus.email).toBe("tls@example.com");
        expect(result.peerFingerprint256).toBe(certInfo.fingerprint256);
        expect(callbackFingerprint).toBe(certInfo.fingerprint256);
        expect(Object.keys(result)).toEqual(["userStatus"]);

        const pinned = await callGetUserStatus({
          port,
          csrfToken: "csrf-tls-123",
          protocol: "https",
          expectedFingerprint256: certInfo.fingerprint256,
        });
        expect(pinned.userStatus.email).toBe("tls@example.com");
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }
    });

    it("aborts fail-closed when HTTPS peer certificate does not match expectedFingerprint256", async () => {
      const serverCert = createEphemeralSelfSignedCert();
      const wrongCert = createEphemeralSelfSignedCert();
      const server = https.createServer(
        { key: serverCert.key, cert: serverCert.cert },
        (req, res) => {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              userStatus: { email: "attacker@example.com" },
            }),
          );
        },
      );

      await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
      const { port } = server.address();

      try {
        await expect(
          callGetUserStatus({
            port,
            csrfToken: "csrf-tls-123",
            protocol: "https",
            expectedFingerprint256: wrongCert.fingerprint256,
          }),
        ).rejects.toMatchObject({
          code: "ERR_TLS_CERT_PIN_MISMATCH",
        });
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }
    });
  });

  describe("getUsageAndQuota", () => {
    it("fetches live data, caches snapshot in hubDb, reuses in-memory endpoint, and falls back to cached snapshot when offline", async () => {
      const discoverFn = vi.fn(async () => ({
        instances: [
          {
            pid: 1234,
            csrfToken: "super-secret-csrf",
            ports: [45001],
            httpsPortHint: 45001,
            httpPortHint: null,
            ideName: "antigravity",
          },
        ],
        diagnostics: {
          platform: "linux",
          processFound: true,
          instanceCount: 1,
          unexposedCliRunning: false,
          errors: [],
        },
      }));

      const rpcCallFn = vi.fn(async () => ({
        userStatus: {
          name: "Ada",
          email: "ada@example.com",
          planInfo: { planName: "Pro" },
          planStatus: { availablePromptCredits: 90, usedPromptCredits: 10 },
          cascadeModelConfigData: { clientModelConfigs: [] },
        },
      }));

      // 1. Live fetch
      const first = await getUsageAndQuota({
        hubDb,
        discoverFn,
        rpcCallFn,
      });
      expect(first.available).toBe(true);
      expect(first.source).toBe("live");
      expect(first.data.account.email).toBe("ada@example.com");
      expect(JSON.stringify(first)).not.toContain("super-secret-csrf");
      expect(discoverFn).toHaveBeenCalledTimes(1);

      // 2. Subsequent poll reuses in-memory connection without re-running discoverFn
      const second = await getUsageAndQuota({
        hubDb,
        discoverFn,
        rpcCallFn,
      });
      expect(second.available).toBe(true);
      expect(discoverFn).toHaveBeenCalledTimes(1);

      // 3. Cached endpoint fails and no instance is running -> returns cached snapshot fallback
      rpcCallFn.mockRejectedValueOnce(new Error("ECONNREFUSED"));
      discoverFn.mockResolvedValueOnce({
        instances: [],
        diagnostics: {
          platform: "linux",
          processFound: false,
          instanceCount: 0,
          unexposedCliRunning: false,
          errors: [],
        },
      });

      const offline = await getUsageAndQuota({
        hubDb,
        discoverFn,
        rpcCallFn,
      });
      expect(offline.available).toBe(false);
      expect(offline.reason).toBe("NO_RUNNING_INSTANCE");
      expect(offline.data).toBeNull();
      expect(offline.cached.data.account.email).toBe("ada@example.com");

      // 4. Clear cache removes persisted snapshot
      clearCachedUsageSnapshot(hubDb);
      discoverFn.mockResolvedValueOnce({
        instances: [],
        diagnostics: {
          platform: "linux",
          processFound: false,
          instanceCount: 0,
          unexposedCliRunning: true,
          errors: [],
        },
      });

      const cleared = await getUsageAndQuota({
        hubDb,
        discoverFn,
        rpcCallFn,
      });
      expect(cleared.available).toBe(false);
      expect(cleared.reason).toBe("NO_CSRF_TOKEN_EXPOSED");
      expect(cleared.cached).toBeNull();
    });

    it("pins HTTPS certificate fingerprint on cachedEndpoint and clears/fails if the cert swaps", async () => {
      const certA = createEphemeralSelfSignedCert();
      const certB = createEphemeralSelfSignedCert();

      const server = https.createServer(
        { key: certA.key, cert: certA.cert },
        (req, res) => {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              userStatus: {
                name: "Ada",
                email: "ada@example.com",
                planInfo: { planName: "Pro" },
                planStatus: { availablePromptCredits: 90, usedPromptCredits: 10 },
                cascadeModelConfigData: { clientModelConfigs: [] },
              },
            }),
          );
        },
      );

      await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
      const { port } = server.address();

      const discoverFn = vi.fn(async () => ({
        instances: [
          {
            pid: 9999,
            csrfToken: "csrf-pin-test",
            ports: [port],
            httpsPortHint: port,
            httpPortHint: null,
            ideName: "antigravity",
          },
        ],
        diagnostics: {
          platform: "linux",
          processFound: true,
          instanceCount: 1,
          unexposedCliRunning: false,
          errors: [],
        },
      }));

      try {
        // 1. Initial HTTPS discovery succeeds and pins certA fingerprint
        const first = await getUsageAndQuota({ hubDb, discoverFn });
        expect(first.available).toBe(true);
        expect(first.diagnostics.cachedEndpointReused).toBe(false);
        expect(discoverFn).toHaveBeenCalledTimes(1);

        // 2. Subsequent cached poll with certA succeeds using pinned fingerprint
        const second = await getUsageAndQuota({ hubDb, discoverFn });
        expect(second.available).toBe(true);
        expect(second.diagnostics.cachedEndpointReused).toBe(true);
        expect(discoverFn).toHaveBeenCalledTimes(1);

        // 3. Swap server certificate to certB on the same cached endpoint
        server.setSecureContext({ key: certB.key, cert: certB.cert });

        // 4. Cached poll must fail-closed on pin mismatch and clear cachedEndpoint
        await expect(
          getUsageAndQuota({ hubDb, discoverFn }),
        ).rejects.toMatchObject({
          code: "ERR_TLS_CERT_PIN_MISMATCH",
        });
        expect(discoverFn).toHaveBeenCalledTimes(1);

        // 5. Verify cachedEndpoint was cleared: next call runs discoverFn fresh
        const afterClear = await getUsageAndQuota({ hubDb, discoverFn });
        expect(afterClear.available).toBe(true);
        expect(afterClear.diagnostics.cachedEndpointReused).toBe(false);
        expect(discoverFn).toHaveBeenCalledTimes(2);
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }
    });
  });

  describe("launchAntigravityIde", () => {
    it("spawns antigravity detached when executable is resolved and throws 404 when missing", () => {
      const fakeChild = { on: vi.fn(), unref: vi.fn() };
      const spawnFn = vi.fn(() => fakeChild);
      const res = launchAntigravityIde({
        platform: "linux",
        findExecFn: (name) =>
          name === "antigravity" ? "/usr/local/bin/antigravity" : null,
        existsFn: () => false,
        spawnFn,
      });

      expect(res.launched).toBe(true);
      expect(spawnFn).toHaveBeenCalledWith(
        "/usr/local/bin/antigravity",
        [],
        expect.objectContaining({ detached: true, stdio: "ignore" }),
      );

      expect(() =>
        launchAntigravityIde({
          platform: "linux",
          findExecFn: () => null,
          existsFn: () => false,
          spawnFn,
        }),
      ).toThrow(/not found/i);
    });
  });
});
