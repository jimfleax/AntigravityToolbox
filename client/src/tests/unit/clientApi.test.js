import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  apiClient,
  buildQueryString,
  ApiError,
  setAuthToken,
  setCsrfToken,
  getCsrfToken,
  resetAuthClientState,
} from "../../api/client.js";

describe("client.js API client & Query Builder", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthClientState();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    resetAuthClientState();
  });

  describe("buildQueryString", () => {
    it("returns empty string for empty or nullish params", () => {
      expect(buildQueryString()).toBe("");
      expect(buildQueryString({})).toBe("");
      expect(buildQueryString({ a: undefined, b: null, c: "" })).toBe("");
    });

    it("formats valid parameters correctly", () => {
      const qs = buildQueryString({
        page: 1,
        search: "test query",
        active: true,
      });
      expect(qs).toBe("?page=1&search=test+query&active=true");
    });

    it("omits empty values while keeping truthy/falsy values like 0 or false", () => {
      const qs = buildQueryString({
        count: 0,
        flag: false,
        empty: "",
        missing: undefined,
      });
      expect(qs).toBe("?count=0&flag=false");
    });
  });

  describe("apiClient", () => {
    it("successfully parses json response on 200 OK", async () => {
      const mockData = { success: true, count: 42 };
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        json: async () => mockData,
      });

      const result = await apiClient("/api/test");
      expect(result).toEqual(mockData);
      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    });

    it("serializes object body to JSON on POST", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        json: async () => ({ success: true }),
      });

      await apiClient("/api/post-test", {
        method: "POST",
        body: { key: "value" },
      });

      const calledOptions = globalThis.fetch.mock.calls[0][1];
      expect(calledOptions.headers["Content-Type"]).toBe("application/json");
      expect(calledOptions.body).toBe(JSON.stringify({ key: "value" }));
    });

    it("parses structured error schemas (code, message) on HTTP errors", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        statusText: "Conflict",
        headers: { get: () => "application/json" },
        json: async () => ({
          error: {
            message: "Session is currently active",
            code: "PRESENCE_LOCKED",
          },
        }),
      });

      await expect(
        apiClient("/api/delete-test", { method: "DELETE" }),
      ).rejects.toThrow("Session is currently active");

      try {
        await apiClient("/api/delete-test", { method: "DELETE" });
      } catch (err) {
        expect(err).toBeInstanceOf(ApiError);
        expect(err.status).toBe(409);
        expect(err.code).toBe("PRESENCE_LOCKED");
      }
    });

    it("parses flat error string schemas", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        statusText: "Not Found",
        headers: { get: () => "application/json" },
        json: async () => ({ error: "Entity not found" }),
      });

      try {
        await apiClient("/api/not-found");
      } catch (err) {
        expect(err).toBeInstanceOf(ApiError);
        expect(err.message).toBe("Entity not found");
        expect(err.status).toBe(404);
      }
    });

    it("handles HTML error pages gracefully without crashing JSON parser", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 502,
        statusText: "Bad Gateway",
        headers: { get: () => "text/html" },
        text: async () => "<html><body>502 Bad Gateway</body></html>",
      });

      try {
        await apiClient("/api/gateway-error");
      } catch (err) {
        expect(err).toBeInstanceOf(ApiError);
        expect(err.message).toBe("Server Error (502)");
        expect(err.status).toBe(502);
      }
    });

    it("aborts request on timeout", async () => {
      globalThis.fetch = vi.fn().mockImplementation((_url, options) => {
        return new Promise((_resolve, reject) => {
          options.signal.addEventListener("abort", () => {
            const err = new Error("The operation was aborted");
            err.name = "AbortError";
            reject(err);
          });
        });
      });

      await expect(apiClient("/api/hang", { timeout: 20 })).rejects.toThrow();
    });

    it("fetches /api/auth/csrf and retries once on 403 CSRF_TOKEN_INVALID, then caches token and clears on signout", async () => {
      globalThis.fetch = vi
        .fn()
        // 1st call: initial POST fails with CSRF_TOKEN_INVALID
        .mockResolvedValueOnce({
          ok: false,
          status: 403,
          statusText: "Forbidden",
          headers: { get: () => "application/json" },
          json: async () => ({
            error: {
              code: "CSRF_TOKEN_INVALID",
              message: "Invalid or missing CSRF token",
            },
          }),
        })
        // 2nd call: GET /api/auth/csrf
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          headers: { get: () => "application/json" },
          json: async () => ({ csrfToken: "csrf-tok-123" }),
        })
        // 3rd call: retried POST with X-CSRF-Token
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          headers: { get: () => "application/json" },
          json: async () => ({ saved: true }),
        })
        // 4th call: subsequent PATCH reuses cached X-CSRF-Token directly
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          headers: { get: () => "application/json" },
          json: async () => ({ updated: true }),
        })
        // 5th call: POST /api/auth/signout clears cached token
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          headers: { get: () => "application/json" },
          json: async () => ({ ok: true }),
        })
        // 6th call: POST after signout no longer sends stale X-CSRF-Token
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          headers: { get: () => "application/json" },
          json: async () => ({ ok: true }),
        });

      const res1 = await apiClient("/api/system/config", {
        method: "POST",
        body: { launch_cwd_mode: "workspace" },
      });
      expect(res1).toEqual({ saved: true });
      expect(globalThis.fetch).toHaveBeenCalledTimes(3);
      expect(globalThis.fetch.mock.calls[0][1].headers["X-CSRF-Token"]).toBeUndefined();
      expect(globalThis.fetch.mock.calls[1][0]).toContain("/api/auth/csrf");
      expect(globalThis.fetch.mock.calls[2][1].headers["X-CSRF-Token"]).toBe("csrf-tok-123");

      const res2 = await apiClient("/api/sync/config", {
        method: "PATCH",
        body: { encryptionEnabled: false },
      });
      expect(res2).toEqual({ updated: true });
      expect(globalThis.fetch).toHaveBeenCalledTimes(4);
      expect(globalThis.fetch.mock.calls[3][1].headers["X-CSRF-Token"]).toBe("csrf-tok-123");

      await apiClient("/api/auth/signout", { method: "POST" });
      expect(globalThis.fetch.mock.calls[4][1].headers["X-CSRF-Token"]).toBe("csrf-tok-123");

      await apiClient("/api/after-signout", { method: "POST", body: {} });
      expect(globalThis.fetch.mock.calls[5][1].headers["X-CSRF-Token"]).toBeUndefined();
    });

    it("does not attach X-CSRF-Token or retry CSRF when Authorization Bearer is used, and stops after one retry", async () => {
      setAuthToken("bearer-jwt-token");
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        statusText: "Forbidden",
        headers: { get: () => "application/json" },
        json: async () => ({
          error: { code: "CSRF_TOKEN_INVALID", message: "Forbidden" },
        }),
      });

      await expect(
        apiClient("/api/system/config", { method: "POST", body: {} }),
      ).rejects.toThrow("Forbidden");
      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
      expect(globalThis.fetch.mock.calls[0][1].headers["X-CSRF-Token"]).toBeUndefined();

      resetAuthClientState();
      // Even without Bearer, if retry still gets 403 CSRF_TOKEN_INVALID, fail after 1 retry
      globalThis.fetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 403,
          statusText: "Forbidden",
          headers: { get: () => "application/json" },
          json: async () => ({
            error: { code: "CSRF_TOKEN_INVALID", message: "Bad CSRF 1" },
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          headers: { get: () => "application/json" },
          json: async () => ({ csrfToken: "fresh-tok" }),
        })
        .mockResolvedValueOnce({
          ok: false,
          status: 403,
          statusText: "Forbidden",
          headers: { get: () => "application/json" },
          json: async () => ({
            error: { code: "CSRF_TOKEN_INVALID", message: "Bad CSRF 2" },
          }),
        });

      await expect(
        apiClient("/api/system/config", { method: "POST", body: {} }),
      ).rejects.toThrow("Bad CSRF 2");
      expect(globalThis.fetch).toHaveBeenCalledTimes(3);
    });

    it("coalesces concurrent 403 CSRF_TOKEN_INVALID retries into a single /api/auth/csrf fetch and honors lowercase method", async () => {
      let releaseCsrf;
      const csrfGate = new Promise((resolve) => {
        releaseCsrf = resolve;
      });
      let csrfCalls = 0;

      globalThis.fetch = vi.fn(async (url, opts) => {
        if (String(url).includes("/api/auth/csrf")) {
          csrfCalls += 1;
          await csrfGate;
          return {
            ok: true,
            status: 200,
            headers: { get: () => "application/json" },
            json: async () => ({ csrfToken: "shared-csrf-tok" }),
          };
        }
        if (opts.headers["X-CSRF-Token"] === "shared-csrf-tok") {
          return {
            ok: true,
            status: 200,
            headers: { get: () => "application/json" },
            json: async () => ({ ok: true, url }),
          };
        }
        return {
          ok: false,
          status: 403,
          statusText: "Forbidden",
          headers: { get: () => "application/json" },
          json: async () => ({
            error: { code: "CSRF_TOKEN_INVALID", message: "Forbidden" },
          }),
        };
      });

      const p1 = apiClient("/api/one", { method: "post", body: { a: 1 } });
      const p2 = apiClient("/api/two", { method: "POST", body: { b: 2 } });
      await Promise.resolve();
      await Promise.resolve();
      releaseCsrf();

      const [r1, r2] = await Promise.all([p1, p2]);
      expect(r1.ok).toBe(true);
      expect(r2.ok).toBe(true);
      expect(csrfCalls).toBe(1);
    });

    it("clears CSRF token even when signout returns 401", async () => {
      setCsrfToken("stale-tok");
      globalThis.fetch = vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
        headers: { get: () => "application/json" },
        json: async () => ({ error: { code: "UNAUTHENTICATED", message: "Expired" } }),
      });

      await expect(
        apiClient("/api/auth/signout", { method: "POST", skipAuthRedirect: true }),
      ).rejects.toThrow("Expired");

      expect(getCsrfToken()).toBeNull();
    });
  });
});
