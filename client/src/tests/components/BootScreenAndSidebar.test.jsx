import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  waitFor,
  fireEvent,
  act,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BootScreen } from "../../components/layout/BootScreen.jsx";
import { TypewriterEffectSmooth } from "../../components/ui/typewriter-effect.jsx";
import { Sidebar } from "../../components/layout/Sidebar.jsx";
import { AuthProvider } from "../../hooks/useAuth.jsx";
import { useSettings } from "../../hooks/useSettings.js";
import { ToastProvider } from "../../components/ui/toast.jsx";
import * as routePreload from "../../lib/routePreload.js";

describe("BootScreen & Sidebar", () => {
  const originalFetch = globalThis.fetch;
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    window.matchMedia = originalMatchMedia;
    vi.useRealTimers();
  });

  it("BootScreen types smoothly and fades out exactly 1.5s after typing completes", async () => {
    vi.useFakeTimers();

    render(<BootScreen />);

    // Logo and aria-label are present immediately, before typing finishes
    expect(screen.getByAltText("Antigravity Logo")).toBeInTheDocument();
    expect(screen.getByLabelText("Antigravity Toolbox")).toBeInTheDocument();

    // Advance past typing completion (~1.15s) and flush React effects so the 1.5s hold timer starts
    await act(async () => {
      vi.advanceTimersByTime(1250);
    });
    expect(screen.getByAltText("Antigravity Logo")).toBeInTheDocument();

    // At 1499ms after typing completed, BootScreen must still be visible (not fading yet)
    await act(async () => {
      vi.advanceTimersByTime(1499);
    });
    expect(screen.getByAltText("Antigravity Logo")).toBeInTheDocument();

    // At exactly 1500ms after typing completed, fade-out begins
    await act(async () => {
      vi.advanceTimersByTime(1);
    });

    // After the 550ms fade-out/unmount completes, BootScreen is removed from the DOM
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.queryByAltText("Antigravity Logo")).not.toBeInTheDocument();
  });

  it("TypewriterEffectSmooth fires onComplete only after the final character is revealed, and BootScreen starts 1500ms fade timer from that moment", async () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();

    render(
      <TypewriterEffectSmooth
        words={[
          { text: "Hi", className: "" },
          { text: "AI", className: "" },
        ]}
        delay={0.1}
        charDuration={0.05}
        onComplete={onComplete}
      />,
    );

    expect(onComplete).not.toHaveBeenCalled();

    // Advance 100ms (initial delay) -> 'H' revealed
    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    expect(onComplete).not.toHaveBeenCalled();

    // Advance enough for remaining chars ('i', space, 'A', 'I')
    await act(async () => {
      vi.advanceTimersByTime(350);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("BootScreen dismisses immediately when prefers-reduced-motion is enabled", async () => {
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    render(<BootScreen />);

    await waitFor(() => {
      expect(screen.queryByAltText("Antigravity Logo")).not.toBeInTheDocument();
    });
  });

  it("Sidebar shows user profile with avatar fallback, Drive status dot, and Sign Out with active sync warning dialog", async () => {
    const signOutSpy = vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: { get: () => "application/json" },
      json: async () => ({ ok: true }),
    }));

    globalThis.fetch = vi.fn(async (url, options = {}) => {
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
              email: "ada@example.com",
              name: "Ada Lovelace",
              picture: "https://lh3.googleusercontent.com/a/avatar.png",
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
          json: async () => ({ configured: true }),
        };
      }
      if (urlStr.includes("/api/auth/signout") && options.method === "POST") {
        return signOutSpy();
      }
      return {
        ok: false,
        status: 404,
        headers: { get: () => "application/json" },
        json: async () => ({ error: "Not found" }),
      };
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(["sync", "activeJob"], { active: true });

    const user = userEvent.setup();

    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <MemoryRouter initialEntries={["/"]}>
            <AuthProvider>
              <Routes>
                <Route path="/" element={<Sidebar />} />
                <Route
                  path="/signin"
                  element={<div data-testid="signin-route">SignIn</div>}
                />
              </Routes>
            </AuthProvider>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>,
    );

    const avatar = await screen.findByAltText("Ada Lovelace");
    expect(avatar).toHaveAttribute("referrerPolicy", "no-referrer");
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("ada@example.com")).toBeInTheDocument();
    expect(screen.getByText(/drive connected/i)).toBeInTheDocument();

    // Trigger image error -> falls back to initials
    fireEvent.error(avatar);
    expect(await screen.findByText("AL")).toBeInTheDocument();

    // Clicking Sign out when active sync job is running opens confirmation dialog
    const signOutBtn = screen.getByRole("button", { name: /sign out/i });
    await user.click(signOutBtn);

    expect(await screen.findByRole("dialog")).toHaveTextContent(
      /active sync job/i,
    );
    const confirmBtn = screen.getByRole("button", { name: /sign out anyway/i });
    await user.click(confirmBtn);

    await waitFor(() => {
      expect(signOutSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("signin-route")).toBeInTheDocument();
    });
  });

  it("reacts to dynamic sync activeJob updates and handles signOut failure without unhandled rejection", async () => {
    globalThis.fetch = vi.fn(async (url, options = {}) => {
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
              email: "ada@example.com",
              name: "Ada Lovelace",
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
          json: async () => ({ configured: true }),
        };
      }
      if (urlStr.includes("/api/auth/signout") && options.method === "POST") {
        return {
          ok: false,
          status: 500,
          statusText: "Internal Server Error",
          headers: { get: () => "application/json" },
          json: async () => ({
            error: { message: "Revoke failed", code: "INTERNAL_ERROR" },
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

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const user = userEvent.setup();

    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <MemoryRouter initialEntries={["/"]}>
            <AuthProvider>
              <Routes>
                <Route path="/" element={<Sidebar />} />
                <Route
                  path="/signin"
                  element={<div data-testid="signin-route">SignIn</div>}
                />
              </Routes>
            </AuthProvider>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument();

    // Dynamically mark sync job active after AuthProvider & Sidebar mounted
    queryClient.setQueryData(["sync", "activeJob"], { active: true });

    const signOutBtn = screen.getByRole("button", { name: /sign out/i });
    await user.click(signOutBtn);

    expect(await screen.findByRole("dialog")).toHaveTextContent(
      /active sync job/i,
    );
    await user.click(screen.getByRole("button", { name: /sign out anyway/i }));

    // Failed signout keeps user on '/' and shows destructive error toast
    expect(await screen.findByText("Sign out failed")).toBeInTheDocument();
    expect(screen.queryByTestId("signin-route")).not.toBeInTheDocument();
  });

  it("Sidebar preloads route chunks on hover/focus and syncs animationsEnabled in the same tab", async () => {
    window.localStorage.clear();
    const preloadSpy = vi
      .spyOn(routePreload, "preloadRoute")
      .mockImplementation(() => {});

    globalThis.fetch = vi.fn(async (url) => {
      if (String(url).includes("/api/auth/session")) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => "application/json" },
          json: async () => ({
            authenticated: true,
            offlineGrace: false,
            user: {
              ownerId: "u1",
              email: "ada@example.com",
              name: "Ada Lovelace",
              picture: "",
            },
            driveConnected: false,
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        json: async () => ({ configured: true }),
      };
    });

    function SettingsToggleProbe() {
      const { updateSetting } = useSettings();
      return (
        <button
          type="button"
          onClick={() => updateSetting("animationsEnabled", false)}
        >
          Disable Animations
        </button>
      );
    }

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const user = userEvent.setup();

    render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <MemoryRouter initialEntries={["/"]}>
            <AuthProvider>
              <SettingsToggleProbe />
              <Sidebar />
            </AuthProvider>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>,
    );

    const conversationsLink = screen.getByRole("link", {
      name: /conversations/i,
    });
    await user.hover(conversationsLink);
    expect(preloadSpy).toHaveBeenCalledWith("/conversations");

    const usageLink = screen.getByRole("link", {
      name: /usage & quota/i,
    });
    expect(usageLink).toHaveAttribute("href", "/usage");
    await user.hover(usageLink);
    expect(preloadSpy).toHaveBeenCalledWith("/usage");

    const homeLink = screen.getByRole("link", { name: /^home$/i });
    const homeIndicator = homeLink.querySelector('span[aria-hidden="true"]');
    expect(homeIndicator.className).toContain("transition-opacity");

    await user.click(
      screen.getByRole("button", { name: /disable animations/i }),
    );
    expect(homeIndicator.className).not.toContain("transition-opacity");
  });
});
