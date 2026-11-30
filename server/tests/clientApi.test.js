import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  apiClient,
  buildQueryString,
  ApiError,
} from "../../client/src/api/client.js";

describe("client.js API client & Query Builder", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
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
  });
});
