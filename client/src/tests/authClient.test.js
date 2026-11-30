import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  apiClient,
  ApiError,
  setAuthToken,
  getAuthToken,
  clearAuthToken,
  registerAuthHandlers,
  resetAuthClientState,
  parseValidLoopbackPort,
  getInitialApiBase,
} from "../api/client.js";
import { sanitizeRedirectPath } from "../api/auth.js";

function makeJsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 401 ? "Unauthorized" : "OK",
    headers: {
      get: () => "application/json",
    },
    json: async () => body,
  };
}

describe("authClient & redirect sanitization", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthClientState();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.useRealTimers();
    resetAuthClientState();
  });

  it("sends credentials: include on apiClient requests and attaches in-memory Bearer token when set", async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(makeJsonResponse(200, { ok: true }));

    await apiClient("/api/conversations");
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(globalThis.fetch.mock.calls[0][1].credentials).toBe("include");
    expect(
      globalThis.fetch.mock.calls[0][1].headers.Authorization,
    ).toBeUndefined();

    setAuthToken("ephemeral-electron-token");
    expect(getAuthToken()).toBe("ephemeral-electron-token");

    await apiClient("/api/conversations");
    expect(globalThis.fetch.mock.calls[1][1].headers.Authorization).toBe(
      "Bearer ephemeral-electron-token",
    );

    clearAuthToken();
    expect(getAuthToken()).toBeNull();
  });

  it("fires exactly 1 toast and 1 redirect when 5 concurrent requests return 401", async () => {
    const onToast = vi.fn();
    const onRedirect = vi.fn();
    const unregister = registerAuthHandlers({
      onToast,
      onRedirect,
      getCurrentPath: () => "/conversations",
    });

    setAuthToken("token-to-clear");
    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(
        makeJsonResponse(401, {
          error: { message: "Session expired", code: "UNAUTHORIZED" },
        }),
      );

    const endpoints = [
      "/api/conversations",
      "/api/conversations/stats",
      "/api/projects",
      "/api/artifacts",
      "/api/skills",
    ];

    const results = await Promise.allSettled(
      endpoints.map((ep) => apiClient(ep)),
    );
    for (const res of results) {
      expect(res.status).toBe("rejected");
      expect(res.reason).toBeInstanceOf(ApiError);
      expect(res.reason.status).toBe(401);
    }

    expect(getAuthToken()).toBeNull();
    expect(onToast).toHaveBeenCalledTimes(1);
    expect(onToast.mock.calls[0][0].title).toBe("Session expired");
    expect(onRedirect).toHaveBeenCalledTimes(1);
    expect(onRedirect).toHaveBeenCalledWith("/signin?error=session_expired");

    unregister();
  });

  it("allows a subsequent 401 redirect after the 3000ms cooldown", async () => {
    vi.useFakeTimers();
    const onToast = vi.fn();
    const onRedirect = vi.fn();
    const unregister = registerAuthHandlers({
      onToast,
      onRedirect,
      getCurrentPath: () => "/conversations",
    });

    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(
        makeJsonResponse(401, {
          error: { message: "Unauthorized", code: "UNAUTHORIZED" },
        }),
      );

    await expect(apiClient("/api/conversations")).rejects.toBeInstanceOf(
      ApiError,
    );
    await expect(apiClient("/api/projects")).rejects.toBeInstanceOf(ApiError);
    expect(onRedirect).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(3000);

    await expect(apiClient("/api/artifacts")).rejects.toBeInstanceOf(ApiError);
    expect(onRedirect).toHaveBeenCalledTimes(2);
    expect(onToast).toHaveBeenCalledTimes(2);

    unregister();
  });

  it("does not redirect or toast on 401 while already on /signin or on /api/auth/* endpoints", async () => {
    const onToast = vi.fn();
    const onRedirect = vi.fn();
    const onUnauthorized = vi.fn();

    let currentPath = "/signin";
    const unregister = registerAuthHandlers({
      onToast,
      onRedirect,
      onUnauthorized,
      getCurrentPath: () => currentPath,
    });

    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(
        makeJsonResponse(401, {
          error: { message: "Unauthorized", code: "UNAUTHORIZED" },
        }),
      );

    await expect(apiClient("/api/conversations")).rejects.toBeInstanceOf(
      ApiError,
    );
    expect(onToast).not.toHaveBeenCalled();
    expect(onRedirect).not.toHaveBeenCalled();
    expect(onUnauthorized).not.toHaveBeenCalled();

    currentPath = "/conversations";
    await expect(apiClient("/api/auth/session")).rejects.toBeInstanceOf(
      ApiError,
    );
    expect(onToast).not.toHaveBeenCalled();
    expect(onRedirect).not.toHaveBeenCalled();
    expect(onUnauthorized).not.toHaveBeenCalled();

    unregister();
  });

  it("sanitizeRedirectPath rejects unsafe/external/looping redirects and preserves safe internal paths", () => {
    expect(sanitizeRedirectPath("https://evil.com/phish")).toBe("/");
    expect(sanitizeRedirectPath("http://evil.com")).toBe("/");
    expect(sanitizeRedirectPath("//evil.com")).toBe("/");
    expect(sanitizeRedirectPath("/\\evil.com")).toBe("/");
    expect(sanitizeRedirectPath("javascript:alert(1)")).toBe("/");
    expect(sanitizeRedirectPath("/signin")).toBe("/");
    expect(sanitizeRedirectPath("/signin?error=session_expired")).toBe("/");
    expect(sanitizeRedirectPath("/conversations\n/evil")).toBe("/");
    expect(sanitizeRedirectPath("")).toBe("/");
    expect(sanitizeRedirectPath(null)).toBe("/");
    expect(sanitizeRedirectPath("/conversations?page=2&project=Hub#top")).toBe(
      "/conversations?page=2&project=Hub#top",
    );
  });

  it("validates loopback port in ?apiPort= and window.__ELECTRON_PORT__ to block Open Redirects", () => {
    expect(parseValidLoopbackPort("34567")).toBe(34567);
    expect(parseValidLoopbackPort("1")).toBe(1);
    expect(parseValidLoopbackPort("65535")).toBe(65535);
    expect(parseValidLoopbackPort("3001@evil.example")).toBeNull();
    expect(parseValidLoopbackPort("0")).toBeNull();
    expect(parseValidLoopbackPort("65536")).toBeNull();
    expect(parseValidLoopbackPort("-1")).toBeNull();
    expect(parseValidLoopbackPort("abc")).toBeNull();
    expect(parseValidLoopbackPort("")).toBeNull();

    const originalLocation = window.location;
    const originalElectronPort = window.__ELECTRON_PORT__;

    try {
      Object.defineProperty(window, "location", {
        configurable: true,
        value: { ...originalLocation, search: "?apiPort=3001@evil.example" },
      });
      window.__ELECTRON_PORT__ = "3001@evil.example";
      expect(getInitialApiBase()).toBe("");

      Object.defineProperty(window, "location", {
        configurable: true,
        value: { ...originalLocation, search: "?apiPort=34567" },
      });
      expect(getInitialApiBase()).toBe("http://127.0.0.1:34567");
    } finally {
      Object.defineProperty(window, "location", {
        configurable: true,
        value: originalLocation,
      });
      if (originalElectronPort !== undefined) {
        window.__ELECTRON_PORT__ = originalElectronPort;
      } else {
        delete window.__ELECTRON_PORT__;
      }
    }
  });

  it("401 INTEGRATION_ERROR retains auth token and does not trigger toast, redirect, or unauthorized handlers", async () => {
    const onToast = vi.fn();
    const onRedirect = vi.fn();
    const onUnauthorized = vi.fn();
    const unregister = registerAuthHandlers({
      onToast,
      onRedirect,
      onUnauthorized,
      getCurrentPath: () => "/sync",
    });

    setAuthToken("valid-hub-token");
    globalThis.fetch = vi.fn().mockResolvedValue(
      makeJsonResponse(401, {
        error: {
          message: "Drive refresh token was revoked",
          code: "INTEGRATION_ERROR",
        },
      }),
    );

    await expect(
      apiClient("/api/integrations/google-drive/status"),
    ).rejects.toMatchObject({
      name: "ApiError",
      status: 401,
      code: "INTEGRATION_ERROR",
    });

    expect(getAuthToken()).toBe("valid-hub-token");
    expect(onToast).not.toHaveBeenCalled();
    expect(onRedirect).not.toHaveBeenCalled();
    expect(onUnauthorized).not.toHaveBeenCalled();

    unregister();
  });
});
