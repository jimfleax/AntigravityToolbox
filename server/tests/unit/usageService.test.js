import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import http from "node:http";
import { openHubDb, closeHubConnections } from "../../src/db/hubConnection.js";
import {
  normalizeUserStatusResponse,
  callGetUserStatus,
  getUsageAndQuota,
  clearCachedUsageSnapshot,
  resetUsageServiceMemoryCache,
  launchAntigravityIde,
} from "../../src/services/usage/usageService.js";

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
