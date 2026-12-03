import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BootPreflightGate } from "../../components/layout/BootPreflightGate.jsx";
import { ToastProvider } from "../../components/ui/toast.jsx";
import { ContextMenuProvider } from "../../components/ui/context-menu.jsx";

function renderGate({ checkFn, children = <div data-testid="dashboard-shell">Dashboard</div> }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter>
          <ContextMenuProvider>
            <BootPreflightGate checkFn={checkFn}>{children}</BootPreflightGate>
          </ContextMenuProvider>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe("BootPreflightGate & BootUnavailableScreen", () => {
  const originalMatchMedia = window.matchMedia;
  const originalElectronAPI = window.electronAPI;

  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    window.electronAPI = originalElectronAPI;
  });

  it("blocks dashboard mounting and shows branding, plain-language problem, and solution tip when paths are missing", async () => {
    const checkFn = vi.fn().mockResolvedValue({
      ready: false,
      status: "unready",
      reason: "DATA_DIR_MISSING",
      severity: "warning",
      title: "Antigravity workspace data wasn't found",
      message:
        "Antigravity Toolbox couldn't locate your local Antigravity data folder on this device. Without workspace data to read from, the dashboard can't open yet.",
      tip: "Open Antigravity (IDE or CLI) once and start a brief session so it creates your local workspace folder, then check again.",
      missingLabels: ["Antigravity data folder", "Session history index"],
    });

    renderGate({ checkFn });

    expect(
      await screen.findByText("Antigravity workspace data wasn't found"),
    ).toBeInTheDocument();

    // Branding
    expect(screen.getByAltText("Antigravity Toolbox")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Antigravity Toolbox" }),
    ).toBeInTheDocument();

    // Problem & solution tip
    expect(
      screen.getByText(/couldn't locate your local Antigravity data folder/i),
    ).toBeInTheDocument();
    expect(screen.getByText("How to fix this")).toBeInTheDocument();
    expect(
      screen.getByText(/Open Antigravity \(IDE or CLI\) once/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Antigravity data folder")).toBeInTheDocument();
    expect(screen.getByText("Session history index")).toBeInTheDocument();

    // Dashboard must NOT render
    expect(screen.queryByTestId("dashboard-shell")).not.toBeInTheDocument();
  });

  it("renders error state for unreadable index and allows retrying into the dashboard once fixed", async () => {
    const checkFn = vi
      .fn()
      .mockResolvedValueOnce({
        ready: false,
        status: "unready",
        reason: "INDEX_UNREADABLE",
        severity: "error",
        title: "Session history index couldn't be read",
        message:
          "Antigravity Toolbox found your session index file, but couldn't verify or open its contents right now.",
        tip: "Close any running Antigravity sessions that might be updating the file and check again.",
        missingLabels: ["Readable session index"],
      })
      .mockResolvedValueOnce({
        ready: true,
        status: "ready",
        reason: "READY",
        severity: "ok",
      });

    const user = userEvent.setup();
    renderGate({ checkFn });

    expect(
      await screen.findByText("Session history index couldn't be read"),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("dashboard-shell")).not.toBeInTheDocument();

    const retryBtn = screen.getByRole("button", { name: /check again/i });
    await user.click(retryBtn);

    await waitFor(() => {
      expect(checkFn).toHaveBeenCalledTimes(2);
      expect(screen.getByTestId("dashboard-shell")).toBeInTheDocument();
    });
    expect(
      screen.queryByText("Session history index couldn't be read"),
    ).not.toBeInTheDocument();
  });

  it("shows fallback error screen when preflight request fails and never renders dashboard", async () => {
    const checkFn = vi.fn().mockRejectedValue(new Error("Network error"));

    renderGate({ checkFn });

    expect(
      await screen.findByText("Workspace check could not complete"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/background service didn't respond in time/i),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("dashboard-shell")).not.toBeInTheDocument();
  });

  it("renders immediately with prefers-reduced-motion and displays Electron TitleBar when in Electron", async () => {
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

    window.electronAPI = {
      isElectron: true,
      isMaximized: vi.fn().mockResolvedValue(false),
      onMaximizedChange: vi.fn(() => () => {}),
      getAppVersion: vi.fn().mockResolvedValue("1.0.0"),
      minimize: vi.fn(),
      maximize: vi.fn(),
      close: vi.fn(),
    };

    const checkFn = vi.fn().mockResolvedValue({
      ready: false,
      status: "unready",
      reason: "INDEX_MISSING",
      severity: "warning",
      title: "Session history index is missing",
      message: "Your Antigravity folder was found, but the session index isn't there yet.",
      tip: "Launch Antigravity and start a session so it builds your conversation index.",
      missingLabels: ["Session history index"],
    });

    renderGate({ checkFn });

    expect(
      await screen.findByText("Session history index is missing"),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByTestId("boot-screen-overlay")).not.toBeInTheDocument();
    });
    expect(await screen.findByLabelText("Minimize Window")).toBeInTheDocument();
    expect(screen.getByLabelText("Close Window")).toBeInTheDocument();
    expect(screen.queryByTestId("dashboard-shell")).not.toBeInTheDocument();
  });
});
