import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppLayout } from "../../components/layout/AppLayout.jsx";
import { PageLayout } from "../../components/layout/PageLayout.jsx";
import {
  ScrollTopFade,
  useScrollRefState,
} from "../../components/common/ScrollTopFade.jsx";
import { AuthProvider } from "../../hooks/useAuth.jsx";

function ScrollBoxHarness() {
  const { setRef, isScrolled } = useScrollRefState(2);
  return (
    <div className="relative">
      <ScrollTopFade sticky={false} visible={isScrolled} />
      <div
        ref={setRef}
        data-testid="scroll-box"
        style={{ height: 200, overflowY: "auto" }}
      >
        <div style={{ height: 800 }}>Long content</div>
      </div>
    </div>
  );
}

function ToolbarPageHarness() {
  return (
    <PageLayout>
      <PageLayout.Header title="Test List" />
      <PageLayout.Toolbar data-testid="filters-toolbar">
        <div>Filter controls</div>
      </PageLayout.Toolbar>
      <div style={{ height: 1200 }}>List items</div>
    </PageLayout>
  );
}

describe("ScrollTopFade and floating PageLayout.Toolbar", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: { get: () => "application/json" },
      json: async () => ({
        authRequired: false,
        authenticated: true,
        user: null,
        driveConnected: false,
      }),
    }));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("toggles ScrollTopFade visibility on container scroll and resets at top", () => {
    render(<ScrollBoxHarness />);
    const fade = screen.getByTestId("scroll-top-fade");
    const box = screen.getByTestId("scroll-box");

    expect(fade).toHaveAttribute("data-visible", "false");
    expect(fade.className).toContain("opacity-0");
    expect(fade.className).toContain("pointer-events-none");

    box.scrollTop = 40;
    fireEvent.scroll(box);

    expect(fade).toHaveAttribute("data-visible", "true");
    expect(fade.className).toContain("opacity-100");

    box.scrollTop = 0;
    fireEvent.scroll(box);

    expect(fade).toHaveAttribute("data-visible", "false");
    expect(fade.className).toContain("opacity-0");
  });

  it("renders AppLayout top fade and floats PageLayout.Toolbar with lists visible behind it when scrolled", () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/list"]}>
          <AuthProvider>
            <Routes>
              <Route element={<AppLayout />}>
                <Route path="/list" element={<ToolbarPageHarness />} />
              </Route>
            </Routes>
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const main = document.getElementById("app-main-scroll");
    const fade = screen.getByTestId("scroll-top-fade");
    const toolbar = screen.getByTestId("filters-toolbar");

    expect(main).toBeInTheDocument();
    expect(fade).toHaveAttribute("data-visible", "false");
    expect(toolbar).toHaveAttribute("data-floating", "false");
    expect(toolbar.className).toContain("sticky");
    expect(toolbar.className).toContain("top-4");
    expect(toolbar.className).toContain("sm:top-5");
    expect(toolbar.className).toContain("z-30");

    vi.spyOn(main, "getBoundingClientRect").mockReturnValue({
      top: 36,
      left: 0,
      right: 1000,
      bottom: 800,
      width: 1000,
      height: 764,
    });
    vi.spyOn(toolbar, "getBoundingClientRect").mockReturnValue({
      top: 56, // 20px below main top (floating at sm:top-5)
      left: 32,
      right: 968,
      bottom: 120,
      width: 936,
      height: 64,
    });

    main.scrollTop = 120;
    fireEvent.scroll(main);

    expect(fade).toHaveAttribute("data-visible", "true");
    expect(toolbar).toHaveAttribute("data-floating", "true");
    expect(toolbar.className).toContain("bg-card");
    expect(toolbar.className).toContain("border-accent-blue-border");

    main.scrollTop = 0;
    fireEvent.scroll(main);

    expect(fade).toHaveAttribute("data-visible", "false");
    expect(toolbar).toHaveAttribute("data-floating", "false");
  });

  it("renders PageLayout.Toolbar safely standalone without AppLayout scroll context", () => {
    render(
      <PageLayout>
        <PageLayout.Toolbar data-testid="standalone-toolbar">
          <span>Standalone filters</span>
        </PageLayout.Toolbar>
      </PageLayout>,
    );

    const toolbar = screen.getByTestId("standalone-toolbar");
    expect(toolbar).toHaveAttribute("data-floating", "false");
    expect(toolbar.className).toContain("sticky");
    expect(toolbar.className).toContain("top-4");
  });

  it("renders PageLayout.FilterPills count badges using each pill accent color when inactive", () => {
    render(
      <PageLayout>
        <PageLayout.FilterPills
          activeId="all"
          onChange={() => {}}
          items={[
            {
              id: "all",
              label: "All Items",
              count: 10,
              activeClass: "bg-accent-blue text-white border-accent-blue",
              inactiveClass:
                "bg-accent-blue-surface/45 text-accent-blue border-accent-blue-border",
              countClass: "text-accent-blue border-accent-blue-border/60",
            },
            {
              id: "plans",
              label: "Plans & Specs",
              count: 4,
              activeClass: "bg-accent-purple text-white border-accent-purple",
              inactiveClass:
                "bg-accent-purple-surface/50 text-accent-purple border-accent-purple-border",
              countClass: "text-accent-purple border-accent-purple-border/60",
            },
            {
              id: "code",
              label: "Code",
              count: 6,
              activeClass:
                "bg-presence-active text-white border-presence-active",
              inactiveClass:
                "bg-presence-active-surface/55 text-presence-active border-presence-active-border",
            },
          ]}
        />
      </PageLayout>,
    );

    const activeCount = screen.getByText("10");
    expect(activeCount.className).toContain("text-white");

    const purpleCount = screen.getByText("4");
    expect(purpleCount.className).toContain("text-accent-purple");
    expect(purpleCount.className).toContain("border-accent-purple-border/60");
    expect(purpleCount.className).not.toContain("text-accent-blue");

    const fallbackAccentCount = screen.getByText("6");
    expect(fallbackAccentCount.className).toContain("text-current");
    expect(fallbackAccentCount.className).not.toContain("text-accent-blue");
  });
});
