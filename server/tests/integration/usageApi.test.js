import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../../src/app.js";
import {
  createTestHubDb,
  createTestSecretStore,
  createAuthenticatedSession,
  createAuthedAgent,
} from "../helpers/testAuth.js";
import {
  writeCachedUsageSnapshot,
  readCachedUsageSnapshot,
} from "../../src/services/usage/usageService.js";

describe("Usage & Quota API Integration Tests", () => {
  let app;
  let authed;
  let hubDb;
  let mockUsageService;

  beforeEach(async () => {
    hubDb = createTestHubDb();
    const secretStore = createTestSecretStore();
    const auth = await createAuthenticatedSession(hubDb, secretStore);
    mockUsageService = {
      getUsageAndQuota: vi.fn(),
      clearCachedUsageSnapshot: vi.fn(),
      launchAntigravityIde: vi.fn(),
    };
    app = createApp({
      hubDb,
      secretStore,
      usageService: mockUsageService,
    });
    authed = createAuthedAgent(app, auth);
  });

  afterEach(() => {
    hubDb?.close();
  });

  it("requires authentication for GET /api/usage and DELETE /api/usage/cache", async () => {
    const getRes = await request(app).get("/api/usage");
    expect(getRes.status).toBe(401);

    const delRes = await request(app).delete("/api/usage/cache");
    expect(delRes.status).toBe(401);
  });

  it("returns 200 with live usage data and forwards refresh=true", async () => {
    mockUsageService.getUsageAndQuota.mockResolvedValueOnce({
      available: true,
      source: "live",
      reason: null,
      data: {
        account: { email: "ada@example.com", tierName: "Pro" },
        plan: { planName: "Pro" },
        credits: { prompt: { available: 100, used: 20, total: 120, remainingPercent: 83.3 } },
        models: [],
      },
      fetchedAt: "2026-12-04T03:00:00Z",
      cached: null,
      diagnostics: { pid: 1234, port: 44000, protocol: "https" },
    });

    const res = await authed.get("/api/usage?refresh=true");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.available).toBe(true);
    expect(res.body.data.account.email).toBe("ada@example.com");
    expect(mockUsageService.getUsageAndQuota).toHaveBeenCalledWith({
      hubDb,
      forceRefresh: true,
    });
  });

  it("returns 200 with unavailable status and cached fallback when no instance is running", async () => {
    const cachedSnapshot = {
      data: { account: { email: "ada@example.com" }, models: [] },
      fetchedAt: "2026-12-04T02:00:00Z",
      sourceIde: "antigravity",
    };
    mockUsageService.getUsageAndQuota.mockResolvedValueOnce({
      available: false,
      source: "cached",
      reason: "NO_RUNNING_INSTANCE",
      data: null,
      fetchedAt: null,
      cached: cachedSnapshot,
      diagnostics: { processFound: false, instanceCount: 0 },
    });

    const res = await authed.get("/api/usage");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.available).toBe(false);
    expect(res.body.reason).toBe("NO_RUNNING_INSTANCE");
    expect(res.body.cached).toEqual(cachedSnapshot);
  });

  it("clears cached usage snapshot via DELETE /api/usage/cache", async () => {
    writeCachedUsageSnapshot(hubDb, {
      data: { account: { email: "ada@example.com" } },
      fetchedAt: "2026-12-04T02:00:00Z",
      sourceIde: "antigravity",
    });
    mockUsageService.clearCachedUsageSnapshot.mockImplementation((db) => {
      db.run("DELETE FROM usage_snapshots");
      return true;
    });

    const res = await authed.delete("/api/usage/cache");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.cleared).toBe(true);
    expect(readCachedUsageSnapshot(hubDb)).toBeNull();
  });

  it("launches Antigravity IDE via POST /api/usage/launch", async () => {
    mockUsageService.launchAntigravityIde.mockReturnValueOnce({
      launched: true,
      command: "/usr/local/bin/antigravity",
      platform: "linux",
    });

    const res = await authed.post("/api/usage/launch");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.launched).toBe(true);
  });
});
