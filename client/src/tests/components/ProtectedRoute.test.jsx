import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "../../hooks/useAuth.jsx";
import { ProtectedRoute } from "../../components/auth/ProtectedRoute.jsx";
import { SignInPage } from "../../pages/SignInPage.jsx";
import { Sidebar } from "../../components/layout/Sidebar.jsx";
import { ToastProvider } from "../../components/ui/toast.jsx";
import { apiClient, resetAuthClientState } from "../../api/client.js";

function LocationDisplay() {
  const location = useLocation();
  return (
    <div data-testid="location-display">{`${location.pathname}${location.search}`}</div>
  );
}

function renderWithAuth({ initialEntry = "/", sessionPayload }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });

  globalThis.fetch = vi.fn(async (url) => {
    const urlStr = String(url);
    if (urlStr.includes("/api/auth/session")) {
      return {
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        json: async () => sessionPayload,
      };
    }
    if (urlStr.includes("/api/auth/config")) {
      return {
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        json: async () => ({
          configured: true,
          credentialSource: "env",
          electronLoopback: true,
        }),
      };
    }
    return {
      ok: false,
      status: 404,
      headers: { get: () => "application/json" },
      json: async () => ({ error: "Not found" }),
    };
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <AuthProvider>
            <LocationDisplay />
            <Routes>
              <Route path="/signin" element={<SignInPage />} />
              <Route element={<ProtectedRoute />}>
                <Route
                  path="/"
                  element={
                    <div>
                      <Sidebar />
                      <div data-testid="home-page">Home Content</div>
                    </div>
                  }
                />
                <Route
                  path="/conversations"
                  element={
                    <div>
                      <Sidebar />
                      <div data-testid="conversations-page">
                        Conversations Content
                      </div>
                    </div>
                  }
                />
                <Route
                  path="/sync"
                  element={
                    <div>
                      <Sidebar />
                      <div data-testid="sync-page">Sync Content</div>
                    </div>
                  }
                />
              </Route>
            </Routes>
          </AuthProvider>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe("ProtectedRoute & Offline Grace", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthClientState();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    resetAuthClientState();
  });

  it("redirects unauthenticated visitors from /conversations?project=foo and /sync to /signin?redirect=...", async () => {
    const first = renderWithAuth({
      initialEntry: "/conversations?project=foo",
      sessionPayload: {
        authenticated: false,
        offlineGrace: false,
        user: null,
        driveConnected: false,
      },
    });

    await waitFor(() => {
      expect(screen.getByTestId("location-display")).toHaveTextContent(
        "/signin?redirect=%2Fconversations%3Fproject%3Dfoo",
      );
    });
    expect(screen.queryByTestId("conversations-page")).not.toBeInTheDocument();
    first.unmount();

    renderWithAuth({
      initialEntry: "/sync",
      sessionPayload: {
        authenticated: false,
        offlineGrace: false,
        user: null,
        driveConnected: false,
      },
    });

    await waitFor(() => {
      expect(screen.getByTestId("location-display")).toHaveTextContent(
        "/signin?redirect=%2Fsync",
      );
    });
    expect(screen.queryByTestId("sync-page")).not.toBeInTheDocument();
  });

  it("renders protected routes when authenticated and sanitizes external ?redirect= on /signin", async () => {
    renderWithAuth({
      initialEntry: "/signin?redirect=https://evil.com",
      sessionPayload: {
        authenticated: true,
        offlineGrace: false,
        user: {
          ownerId: "u1",
          email: "dev@example.com",
          name: "Dev",
          picture: "",
        },
        driveConnected: true,
      },
    });

    await waitFor(() => {
      expect(screen.getByTestId("location-display")).toHaveTextContent("/");
      expect(screen.getByTestId("home-page")).toBeInTheDocument();
    });
  });

  it("keeps local routes accessible in offline grace mode and displays offline banner in Sidebar", async () => {
    renderWithAuth({
      initialEntry: "/conversations",
      sessionPayload: {
        authenticated: true,
        offlineGrace: true,
        user: {
          ownerId: "u1",
          email: "dev@example.com",
          name: "Dev",
          picture: "",
        },
        driveConnected: false,
      },
    });

    await waitFor(() => {
      expect(screen.getByTestId("conversations-page")).toBeInTheDocument();
    });

    expect(
      screen.getByText(/offline mode — local hub active; drive sync paused/i),
    ).toBeInTheDocument();
  });

  it("AuthProvider production onUnauthorized clears non-auth cache, shows toast, and navigates to /signin?error=session_expired on 401", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    queryClient.setQueryData(["conversations", "list"], [{ id: "c1" }]);

    globalThis.fetch = vi.fn(async (url) => {
      const urlStr = String(url);
      if (urlStr.includes("/api/auth/session")) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => "application/json" },
          json: async () => ({
            authenticated: true,
            offlineGrace: false,
            user: {
              ownerId: "u1",
              email: "dev@example.com",
              name: "Dev",
              picture: "",
            },
            driveConnected: true,
          }),
        };
      }
      if (urlStr.includes("/api/auth/config")) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => "application/json" },
          json: async () => ({
            configured: true,
            credentialSource: "env",
            electronLoopback: true,
          }),
        };
      }
      if (urlStr.includes("/api/conversations")) {
        return {
          ok: false,
          status: 401,
          statusText: "Unauthorized",
          headers: { get: () => "application/json" },
          json: async () => ({
            error: { message: "Session expired", code: "UNAUTHORIZED" },
          }),
        };
      }
      return {
        ok: false,
        status: 404,
        headers: { get: () => "application/json" },
        json: async () => ({ error: "Not found" }),
      };
    });

    function Trigger401Button() {
      return (
        <button
          type="button"
          onClick={() => {
            apiClient("/api/conversations").catch(() => {});
          }}
        >
          Trigger 401
        </button>
      );
    }

    const user = userEvent.setup();
    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <MemoryRouter initialEntries={["/conversations"]}>
            <AuthProvider>
              <LocationDisplay />
              <Routes>
                <Route path="/signin" element={<SignInPage />} />
                <Route element={<ProtectedRoute />}>
                  <Route path="/conversations" element={<Trigger401Button />} />
                </Route>
              </Routes>
            </AuthProvider>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>,
    );

    const btn = await screen.findByRole("button", { name: /trigger 401/i });
    await user.click(btn);

    await waitFor(() => {
      expect(screen.getByTestId("location-display")).toHaveTextContent(
        "/signin?error=session_expired",
      );
    });

    expect(queryClient.getQueryData(["auth", "session"])).toMatchObject({
      authenticated: false,
    });
    expect(queryClient.getQueryData(["conversations", "list"])).toBeUndefined();
    expect(screen.getByText("Session expired")).toBeInTheDocument();
  });
});
