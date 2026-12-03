import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  waitFor,
  fireEvent,
  act,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TitleBar } from "../../components/layout/TitleBar.jsx";

describe("TitleBar", () => {
  const originalElectronAPI = window.electronAPI;

  beforeEach(() => {
    window.electronAPI = {
      isElectron: true,
      isMaximized: vi.fn().mockResolvedValue(false),
      onMaximizedChange: vi.fn(() => () => {}),
      getAppVersion: vi.fn().mockResolvedValue("1.0.0"),
      reload: vi.fn(),
      minimize: vi.fn(),
      maximize: vi.fn(),
      close: vi.fn(),
      openExternal: vi.fn().mockResolvedValue({ success: true }),
    };
  });

  afterEach(() => {
    window.electronAPI = originalElectronAPI;
    vi.restoreAllMocks();
  });

  it("hides the version tag from the top toolbar and renders reload and info buttons", async () => {
    render(<TitleBar />);

    expect(await screen.findByText("Antigravity Toolbox")).toBeInTheDocument();
    await waitFor(() => {
      expect(window.electronAPI.getAppVersion).toHaveBeenCalled();
    });

    // Version tag must not be displayed in the top window toolbar
    expect(screen.queryByText("v1.0.0")).not.toBeInTheDocument();

    expect(
      screen.getByRole("button", { name: /reload window/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /about antigravity toolbox/i }),
    ).toBeInTheDocument();
  });

  it("soft-refreshes app data with rotating spin on normal click without hard-reloading", async () => {
    const queryClient = new QueryClient();
    const invalidateSpy = vi
      .spyOn(queryClient, "invalidateQueries")
      .mockResolvedValue();
    const user = userEvent.setup();

    render(
      <QueryClientProvider client={queryClient}>
        <TitleBar />
      </QueryClientProvider>,
    );

    const reloadBtn = await screen.findByRole("button", {
      name: /reload window/i,
    });
    const icon = reloadBtn.querySelector("svg");
    expect(icon).toHaveClass("transition-transform", "group-hover:rotate-45");
    expect(icon).not.toHaveClass("animate-spin");

    await user.click(reloadBtn);

    expect(invalidateSpy).toHaveBeenCalledTimes(1);
    expect(window.electronAPI.reload).not.toHaveBeenCalled();
    expect(reloadBtn).toHaveAttribute("aria-busy", "true");
    expect(reloadBtn).toBeDisabled();
    expect(icon).toHaveClass("animate-spin");

    await waitFor(() => {
      expect(reloadBtn).not.toBeDisabled();
    });
  });

  it("hard-reloads the window on long click (>= 600ms)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<TitleBar />);

    const reloadBtn = await screen.findByRole("button", {
      name: /reload window/i,
    });
    const icon = reloadBtn.querySelector("svg");

    fireEvent.pointerDown(reloadBtn, { pointerType: "mouse", button: 0 });
    expect(icon).toHaveClass("rotate-180", "scale-90");
    expect(window.electronAPI.reload).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(600);
    });

    expect(window.electronAPI.reload).toHaveBeenCalledTimes(1);
    expect(reloadBtn).toHaveAttribute("aria-busy", "true");
    expect(icon).toHaveClass("animate-spin");

    // Subsequent click after long-press release must not trigger an extra soft refresh
    fireEvent.pointerUp(reloadBtn);
    fireEvent.click(reloadBtn);
    expect(window.electronAPI.reload).toHaveBeenCalledTimes(1);

    vi.useRealTimers();
  });

  it("opens the About modal with app details and developer info/links when info icon is clicked", async () => {
    const user = userEvent.setup();
    render(<TitleBar />);

    const infoBtn = await screen.findByRole("button", {
      name: /about antigravity toolbox/i,
    });
    await user.click(infoBtn);

    // App details (non-dev)
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toBeInTheDocument();
    expect(
      screen.getByText(
        /your local hub to catalog, search, view, and organize/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("v1.0.0")).toBeInTheDocument();

    // About Developer section
    expect(screen.getByText(/about developer/i)).toBeInTheDocument();
    expect(screen.getByText("Reetabrata Bhandari")).toBeInTheDocument();
    expect(screen.getByText("@jimfleax")).toBeInTheDocument();

    const devImg = screen.getByAltText("Reetabrata Bhandari (Jim Fleax)");
    expect(devImg).toHaveAttribute("src", "/developer-icon.png");

    // Developer links from JimFleax_Portfolio
    const expectedLinks = [
      { name: /portfolio/i, href: "https://jimfleax.in" },
      { name: /github/i, href: "https://github.com/jimfleax" },
      { name: /linkedin/i, href: "https://www.linkedin.com/in/jimfleax" },
      { name: /x \(twitter\)/i, href: "https://x.com/jimfleax" },
      { name: /substack/i, href: "https://jimfleax.substack.com" },
      { name: /whatsapp/i, href: "https://wa.link/q4kxyg" },
      { name: /email/i, href: "mailto:reetabrata.bhandari@gmail.com" },
    ];

    for (const item of expectedLinks) {
      const link = screen.getByRole("link", { name: item.name });
      expect(link).toHaveAttribute("href", item.href);
    }

    // Clicking an external https link invokes electronAPI.openExternal
    await user.click(screen.getByRole("link", { name: /portfolio/i }));
    expect(window.electronAPI.openExternal).toHaveBeenCalledWith(
      "https://jimfleax.in",
    );
  });
});
