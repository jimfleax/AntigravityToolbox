import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  waitFor,
  act,
  fireEvent,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SignInPage, SIGNIN_ERROR_MESSAGES } from "../../pages/SignInPage.jsx";
import { AuthProvider } from "../../hooks/useAuth.jsx";
import { ToastProvider } from "../../components/ui/toast.jsx";
import { setBrowserRedirectHandler } from "../../api/auth.js";

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
}

function renderSignIn(initialEntry = "/signin") {
  const queryClient = createTestQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <AuthProvider>
            <Routes>
              <Route path="/signin" element={<SignInPage />} />
              <Route
                path="/"
                element={<div data-testid="home-route">Home</div>}
              />
              <Route
                path="/sync"
                element={<div data-testid="sync-route">Sync</div>}
              />
            </Routes>
          </AuthProvider>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

function mockFetchHandlers(overrides = {}) {
  return vi.fn(async (url, options = {}) => {
    const urlStr = String(url);
    if (urlStr.includes("/api/auth/session")) {
      if (overrides.session) return overrides.session(urlStr, options);
      return {
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        json: async () => ({
          authenticated: false,
          offlineGrace: false,
          user: null,
          driveConnected: false,
        }),
      };
    }
    if (
      urlStr.includes("/api/auth/config") &&
      (!options.method || options.method === "GET")
    ) {
      if (overrides.configGet) return overrides.configGet(urlStr, options);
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
    if (urlStr.includes("/api/auth/config") && options.method === "POST") {
      if (overrides.configPost) return overrides.configPost(urlStr, options);
    }
    if (urlStr.endsWith("/api/auth/tx") && options.method === "POST") {
      if (overrides.txCreate) return overrides.txCreate(urlStr, options);
    }
    if (
      urlStr.includes("/api/auth/tx/") &&
      urlStr.endsWith("/cancel") &&
      options.method === "POST"
    ) {
      if (overrides.txCancel) return overrides.txCancel(urlStr, options);
    }
    if (
      urlStr.includes("/api/auth/tx/") &&
      urlStr.endsWith("/claim") &&
      options.method === "POST"
    ) {
      if (overrides.txClaim) return overrides.txClaim(urlStr, options);
    }
    if (
      urlStr.includes("/api/auth/tx/") &&
      (!options.method || options.method === "GET")
    ) {
      if (overrides.txPoll) return overrides.txPoll(urlStr, options);
    }

    return {
      ok: false,
      status: 404,
      statusText: "Not Found",
      headers: { get: () => "application/json" },
      json: async () => ({ error: "Not found" }),
    };
  });
}

describe("SignInPage", () => {
  const originalFetch = globalThis.fetch;
  const originalElectronAPI = window.electronAPI;

  beforeEach(() => {
    vi.restoreAllMocks();
    delete window.electronAPI;
    setBrowserRedirectHandler(null);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalElectronAPI !== undefined) {
      window.electronAPI = originalElectronAPI;
    } else {
      delete window.electronAPI;
    }
    setBrowserRedirectHandler(null);
    vi.useRealTimers();
  });

  it("renders icon, title, prompt copy, and Google button in strict top-to-bottom order without Sidebar", async () => {
    globalThis.fetch = mockFetchHandlers();
    renderSignIn("/signin");

    const img = await screen.findByRole("img", {
      name: /antigravity toolbox/i,
    });
    expect(img).toHaveAttribute("src", "/icon-192x192.png");

    const title = screen.getByRole("heading", { name: /antigravity toolbox/i });
    const promptHeading = screen.getByRole("heading", {
      name: /sign in to continue/i,
    });
    const explanation = screen.getByText(
      /you must sign in with your google account/i,
    );
    const button = screen.getByRole("button", {
      name: /continue with google/i,
    });

    expect(screen.queryByText(/navigation/i)).not.toBeInTheDocument();

    // Verify top-to-bottom DOM order using Node.DOCUMENT_POSITION_FOLLOWING (4)
    expect(
      img.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      title.compareDocumentPosition(promptHeading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      promptHeading.compareDocumentPosition(explanation) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      explanation.compareDocumentPosition(button) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("supports keyboard activation and sets aria-busy + redirects in Web mode", async () => {
    globalThis.fetch = mockFetchHandlers();
    const redirectSpy = vi.fn();
    setBrowserRedirectHandler(redirectSpy);

    const user = userEvent.setup();
    renderSignIn("/signin?redirect=%2Fsync");

    const button = await screen.findByRole("button", {
      name: /continue with google/i,
    });
    button.focus();
    expect(button).toHaveFocus();

    await user.keyboard("{Enter}");

    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText(/redirecting to google/i)).toBeInTheDocument();
    expect(redirectSpy).toHaveBeenCalledTimes(1);
    expect(redirectSpy.mock.calls[0][0]).toContain(
      "/api/auth/google?redirectTo=%2Fsync&mode=web",
    );
  });

  it("supports {Space} keyboard activation in Web mode", async () => {
    globalThis.fetch = mockFetchHandlers();
    const redirectSpy = vi.fn();
    setBrowserRedirectHandler(redirectSpy);

    const user = userEvent.setup();
    renderSignIn("/signin?redirect=%2Fconversations");

    const button = await screen.findByRole("button", {
      name: /continue with google/i,
    });
    button.focus();
    expect(button).toHaveFocus();

    await user.keyboard(" ");

    expect(button).toBeDisabled();
    expect(redirectSpy).toHaveBeenCalledTimes(1);
    expect(redirectSpy.mock.calls[0][0]).toContain(
      "/api/auth/google?redirectTo=%2Fconversations&mode=web",
    );
  });

  it.each(Object.entries(SIGNIN_ERROR_MESSAGES))(
    "maps ?error=%s to a user-safe destructive alert",
    async (code, expectedMessage) => {
      globalThis.fetch = mockFetchHandlers();
      renderSignIn(`/signin?error=${code}`);

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(expectedMessage);
    },
  );

  it("maps unknown ?error= values and Object.prototype keys to a generic safe message without reflecting raw input", async () => {
    globalThis.fetch = mockFetchHandlers();
    const xssView = renderSignIn(
      "/signin?error=raw_xss_%3Cscript%3Ealert(1)%3C%2Fscript%3E",
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/unable to complete google sign-in/i);
    expect(alert.textContent).not.toContain("alert(1)");
    expect(alert.textContent).not.toContain("raw_xss");
    xssView.unmount();

    for (const protoKey of ["toString", "constructor"]) {
      const view = renderSignIn(`/signin?error=${protoKey}`);
      const protoAlert = await screen.findByRole("alert");
      expect(protoAlert).toHaveTextContent(
        /unable to complete google sign-in/i,
      );
      view.unmount();
    }
  });

  it("shows oauth_not_configured error and developer .env hint without exposing an OAuth credential form", async () => {
    globalThis.fetch = mockFetchHandlers({
      configGet: async () => ({
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        json: async () => ({
          configured: false,
          credentialSource: "none",
          electronLoopback: true,
        }),
      }),
    });

    renderSignIn("/signin?error=oauth_not_configured");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(SIGNIN_ERROR_MESSAGES.oauth_not_configured);
    expect(alert).toHaveTextContent(/ANTIGRAVITY_GOOGLE_CLIENT_ID/);
    expect(
      screen.queryByRole("button", { name: /configure google oauth/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText(/google client id/i),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText(/google client secret/i),
    ).not.toBeInTheDocument();
  });

  it("renders TitleBar and supports Electron handshake: openExternal, Re-open Browser, Cancel, and poll->claim->focusWindow", async () => {
    const openExternal = vi.fn().mockResolvedValue(true);
    const focusWindow = vi.fn().mockResolvedValue(true);
    window.electronAPI = {
      isElectron: true,
      openExternal,
      focusWindow,
    };

    const txCancelSpy = vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: { get: () => "application/json" },
      json: async () => ({ status: "cancelled" }),
    }));

    let pollCount = 0;
    globalThis.fetch = mockFetchHandlers({
      txCreate: async () => ({
        ok: true,
        status: 201,
        headers: { get: () => "application/json" },
        json: async () => ({
          txId: "tx-1",
          txSecret: "sec-1",
          authUrl: "https://accounts.google.com/o/oauth2/v2/auth?mock=1",
          expiresAt: new Date(Date.now() + 180_000).toISOString(),
        }),
      }),
      txPoll: async () => {
        pollCount += 1;
        return {
          ok: true,
          status: 200,
          headers: { get: () => "application/json" },
          json: async () => ({
            status: pollCount >= 2 ? "completed" : "pending",
          }),
        };
      },
      txClaim: async () => ({
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        json: async () => ({
          user: {
            ownerId: "u1",
            email: "dev@example.com",
            name: "Dev User",
            picture: "",
          },
          sessionToken: "electron-tok",
        }),
      }),
      txCancel: txCancelSpy,
    });

    const user = userEvent.setup();
    renderSignIn("/signin?redirect=%2Fsync");

    // TitleBar should be mounted in Electron mode
    expect(
      await screen.findByRole("button", { name: /minimize window/i }),
    ).toBeInTheDocument();

    const signInBtn = screen.getByRole("button", {
      name: /continue with google/i,
    });
    await user.click(signInBtn);

    await waitFor(() => {
      expect(openExternal).toHaveBeenCalledWith(
        "https://accounts.google.com/o/oauth2/v2/auth?mock=1",
      );
    });

    expect(
      await screen.findByText(/waiting for google sign-in in your browser/i),
    ).toBeInTheDocument();

    const reopenBtn = screen.getByRole("button", { name: /re-open browser/i });
    await user.click(reopenBtn);
    expect(openExternal).toHaveBeenCalledTimes(2);

    const cancelBtn = screen.getByRole("button", { name: /^cancel$/i });
    await user.click(cancelBtn);

    expect(signInBtn).not.toBeDisabled();
    expect(txCancelSpy).toHaveBeenCalledTimes(1);

    // Now start again and let polling complete
    pollCount = 0;
    await user.click(signInBtn);

    await waitFor(
      () => {
        expect(focusWindow).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId("sync-route")).toBeInTheDocument();
      },
      { timeout: 3000 },
    );
  });

  it("times out Electron polling after 180s and restores sign-in button with error alert", async () => {
    vi.useFakeTimers();
    const openExternal = vi.fn().mockResolvedValue(true);
    window.electronAPI = {
      isElectron: true,
      openExternal,
    };

    globalThis.fetch = mockFetchHandlers({
      txCreate: async () => ({
        ok: true,
        status: 201,
        headers: { get: () => "application/json" },
        json: async () => ({
          txId: "tx-timeout",
          txSecret: "sec-timeout",
          authUrl: "https://accounts.google.com/o/oauth2/v2/auth?mock=timeout",
          expiresAt: new Date(Date.now() + 180_000).toISOString(),
        }),
      }),
      txPoll: async () => ({
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        json: async () => ({ status: "pending" }),
      }),
    });

    renderSignIn("/signin");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });

    const signInBtn = screen.getByRole("button", {
      name: /continue with google/i,
    });
    fireEvent.click(signInBtn);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(openExternal).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(180_000);
    });

    expect(screen.getByRole("alert")).toHaveTextContent(/timed out/i);
    expect(
      screen.getByRole("button", { name: /continue with google/i }),
    ).not.toBeDisabled();
  });

  it("handles Electron openExternal failure and polling status: failed", async () => {
    const openExternal = vi
      .fn()
      .mockResolvedValueOnce({ success: false, error: "Browser launch failed" })
      .mockResolvedValueOnce({ success: true });
    window.electronAPI = {
      isElectron: true,
      openExternal,
    };

    const txCancelSpy = vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: { get: () => "application/json" },
      json: async () => ({ status: "cancelled" }),
    }));

    globalThis.fetch = mockFetchHandlers({
      txCreate: async () => ({
        ok: true,
        status: 201,
        headers: { get: () => "application/json" },
        json: async () => ({
          txId: "tx-fail",
          txSecret: "sec-fail",
          authUrl: "https://accounts.google.com/o/oauth2/v2/auth?mock=fail",
          expiresAt: new Date(Date.now() + 180_000).toISOString(),
        }),
      }),
      txPoll: async () => ({
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        json: async () => ({
          status: "failed",
          errorCode: "auth_failed_token",
        }),
      }),
      txCancel: txCancelSpy,
    });

    const user = userEvent.setup();
    renderSignIn("/signin");

    const signInBtn = await screen.findByRole("button", {
      name: /continue with google/i,
    });
    await user.click(signInBtn);

    // 1. openExternal failure shows error alert and does not enter waiting state
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Browser launch failed",
    );
    expect(
      screen.queryByText(/waiting for google sign-in/i),
    ).not.toBeInTheDocument();
    expect(txCancelSpy).toHaveBeenCalledTimes(1);

    // 2. Second attempt succeeds opening external browser, then polling returns status: 'failed'
    await user.click(signInBtn);

    await waitFor(
      () => {
        expect(screen.getByRole("alert")).toHaveTextContent(
          SIGNIN_ERROR_MESSAGES.auth_failed_token,
        );
      },
      { timeout: 3000 },
    );
    expect(signInBtn).not.toBeDisabled();
  });

  it("maps Electron POST /api/auth/tx 503 OAUTH_NOT_CONFIGURED to oauth_not_configured message and setup hint", async () => {
    window.electronAPI = {
      isElectron: true,
      openExternal: vi.fn(),
    };

    globalThis.fetch = mockFetchHandlers({
      txCreate: async () => ({
        ok: false,
        status: 503,
        headers: { get: () => "application/json" },
        json: async () => ({
          error: {
            code: "OAUTH_NOT_CONFIGURED",
            message: "Google OAuth credentials are not configured",
            retryable: false,
            details: {},
          },
        }),
      }),
    });

    const user = userEvent.setup();
    renderSignIn("/signin");

    const signInBtn = await screen.findByRole("button", {
      name: /continue with google/i,
    });
    await user.click(signInBtn);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(SIGNIN_ERROR_MESSAGES.oauth_not_configured);
    expect(alert).toHaveTextContent(/ANTIGRAVITY_GOOGLE_CLIENT_ID/);
    expect(alert).not.toHaveTextContent(/Internal Server Error/i);
  });
});
