import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  within,
  act,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LazyMotion, domMax } from "framer-motion";
import App from "../App.jsx";
import RotatingText from "../components/ui/rotating-text.jsx";
import { AntigravityIconBurst } from "../components/ui/antigravity-icon-burst.jsx";
import { mapRailRatioToRealRatio } from "../components/ui/magnetic-metro-rail.jsx";
import { DownloadCtaSection } from "../components/sections/DownloadCtaSection.jsx";
import { ChoreographyProvider } from "../components/ui/choreography-stage.jsx";
import releaseDownloads from "../data/releaseDownloads.json";

const FORBIDDEN_INTERNAL_ROUTE_RE =
  /^(\/(conversations|artifacts|skills|usage|sync|settings|signin)|https?:\/\/localhost:(3000|3001))/i;

describe("Antigravity Toolbox Choreographed Showcase App", () => {
  beforeEach(() => {
    Object.defineProperty(window, "scrollY", {
      writable: true,
      configurable: true,
      value: 0,
    });
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("shrinks RotatingText highlight container cleanly without gradual width creep", async () => {
    const originalResizeObserver = window.ResizeObserver;
    const observers = [];
    window.ResizeObserver = class MockResizeObserver {
      constructor(cb) {
        this._cb = cb;
        observers.push(this);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    };

    try {
      let currentWidth = 140.4;
      const { container } = render(
        <LazyMotion features={domMax}>
          <RotatingText
            texts={["Searchable.", "Synced."]}
            highlight={true}
            highlightColor="#1a73e8"
            auto={false}
          />
        </LazyMotion>,
      );

      const outer = container.querySelector(".text-rotate-highlight");
      const content = container.querySelector(".text-rotate-highlight-content");
      expect(outer).toBeTruthy();
      expect(content).toBeTruthy();

      content.getBoundingClientRect = () => ({ width: currentWidth });

      // Initial measurement rounds 140.4 -> 141px and does NOT ratchet up on repeated ResizeObserver notifications
      await act(async () => {
        observers.forEach((o) => o._cb());
        await new Promise((r) => setTimeout(r, 50));
        observers.forEach((o) => o._cb());
        observers.forEach((o) => o._cb());
        await new Promise((r) => setTimeout(r, 50));
      });
      expect(outer.style.width).toBe("141px");

      // Shrinks back cleanly to 89px when narrower text (88.2px) renders
      currentWidth = 88.2;
      await act(async () => {
        observers.forEach((o) => o._cb());
        await new Promise((r) => setTimeout(r, 700));
      });
      expect(outer.style.width).toBe("89px");
    } finally {
      window.ResizeObserver = originalResizeObserver;
    }
  });

  it("plays the faithful Boot-to-Hero intro sequence and allows instant skip on scroll", () => {
    vi.useFakeTimers();
    render(<App />);

    const hero = screen.getByTestId("hero-boot-section");
    expect(hero).toHaveAttribute("data-boot-phase", "booting");
    expect(screen.getByTestId("hero-top-aurora")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: /antigravity toolbox/i }),
    ).toBeInTheDocument();

    // Advance past title typing -> morphing -> settled
    act(() => {
      vi.advanceTimersByTime(1400);
    });
    expect(hero).toHaveAttribute("data-boot-phase", "morphing");

    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(hero).toHaveAttribute("data-boot-phase", "settled");
    expect(screen.getByText("Every Session.")).toBeInTheDocument();
    expect(screen.getByText("Searchable.")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2050);
    });
    expect(screen.getByText("Organized.")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2050);
    });
    expect(screen.getByText("Synced.")).toBeInTheDocument();
  });

  it("skips boot intro immediately on scroll and maintains single choreographed emblem across all 5 stages", () => {
    render(<App />);

    const hero = screen.getByTestId("hero-boot-section");
    const emblem = screen.getByTestId("choreographed-emblem");

    expect(hero).toHaveAttribute("data-boot-phase", "booting");
    expect(emblem).toHaveAttribute("data-active-stage", "0");

    // Verify all choreography target anchors exist cleanly
    expect(screen.getByTestId("choreo-anchor-0")).toBeInTheDocument();
    expect(screen.getByTestId("choreo-anchor-1")).toBeInTheDocument();
    expect(screen.getByTestId("choreo-anchor-2")).toBeInTheDocument();
    expect(screen.getByTestId("choreo-anchor-3-step-0")).toBeInTheDocument();
    expect(screen.getByTestId("choreo-anchor-3-step-1")).toBeInTheDocument();
    expect(screen.getByTestId("choreo-anchor-3-step-2")).toBeInTheDocument();
    expect(screen.getByTestId("choreo-anchor-4")).toBeInTheDocument();

    // Early scroll settles boot immediately and triggers stage handoffs
    window.scrollY = 880;
    fireEvent.scroll(window);
    expect(hero).toHaveAttribute("data-boot-phase", "settled");
    expect(screen.getByTestId("choreographed-emblem")).toHaveAttribute(
      "data-active-stage",
      "1",
    );
    expect(screen.getAllByTestId("choreographed-emblem")).toHaveLength(1);

    window.scrollY = 1760;
    fireEvent.scroll(window);
    expect(screen.getByTestId("choreographed-emblem")).toHaveAttribute(
      "data-active-stage",
      "2",
    );

    window.scrollY = 2700;
    fireEvent.scroll(window);
    expect(screen.getByTestId("choreographed-emblem")).toHaveAttribute(
      "data-active-stage",
      "3",
    );

    window.scrollY = 3550;
    fireEvent.scroll(window);
    expect(screen.getByTestId("choreographed-emblem")).toHaveAttribute(
      "data-active-stage",
      "4",
    );

    window.scrollY = 0;
    fireEvent.scroll(window);
    expect(screen.getByTestId("choreographed-emblem")).toHaveAttribute(
      "data-active-stage",
      "0",
    );

    const auroras = screen.getAllByTestId("aurora-background");
    expect(auroras).toHaveLength(5);
    expect(auroras.map((el) => el.getAttribute("data-variant"))).toEqual([
      "hero",
      "subtle",
      "accent",
      "subtle",
      "cta",
    ]);
  });

  it("provides creative interactive right-edge Metro rail navigation and scrubbable scrollbar", async () => {
    const user = userEvent.setup();
    render(<App />);

    const rail = screen.getByTestId("magnetic-metro-rail");
    const slider = screen.getByTestId("metro-scroll-thumb");

    expect(screen.queryByTestId("showcase-navbar")).not.toBeInTheDocument();
    expect(screen.queryByTestId("rail-actions")).not.toBeInTheDocument();
    expect(rail).toBeInTheDocument();
    expect(slider).toHaveAttribute("role", "slider");
    expect(slider).toHaveAttribute("aria-valuenow", "0");

    // All 5 section icon thumbs are evenly spaced along the rail (0%, 25%, 50%, 75%, 100%)
    const waypointIds = ["top", "hub", "features", "workflow", "download"];
    waypointIds.forEach((id, idx) => {
      const btn = screen.getByTestId(`metro-waypoint-${id}`);
      expect(btn.parentElement).toHaveStyle({ top: `${idx * 25}%` });
    });

    // Equal-spaced rail positions inverse-map cleanly to real non-uniform scroll ratios
    expect(
      mapRailRatioToRealRatio(0.75, [0, 0.25, 0.5, 0.75, 1], [0, 0.18, 0.36, 0.58, 1]),
    ).toBeCloseTo(0.58, 5);
    expect(
      mapRailRatioToRealRatio(0.875, [0, 0.25, 0.5, 0.75, 1], [0, 0.18, 0.36, 0.58, 1]),
    ).toBeCloseTo(0.79, 5);

    // Scroll updates slider real progress
    window.scrollY = 1800;
    fireEvent.scroll(window);
    expect(Number(slider.getAttribute("aria-valuenow"))).toBeGreaterThan(20);

    // Waypoint click scrolls smoothly to target section
    await user.click(screen.getByTestId("metro-waypoint-features"));
    expect(window.scrollTo).toHaveBeenCalled();

    // Keyboard End key jumps to final section
    fireEvent.keyDown(slider, { key: "End" });
    expect(window.scrollTo).toHaveBeenCalled();
  });

  it("uses descriptive icon step thumbs with active color fill, removes floating tags/static marker, and shows percentage arrow bubble only while scrolling", () => {
    vi.useFakeTimers();
    render(<App />);

    const rail = screen.getByTestId("magnetic-metro-rail");

    // No floating section text tags or static 00% marker in the rail
    expect(within(rail).queryByText("Intro")).not.toBeInTheDocument();
    expect(within(rail).queryByText("Features")).not.toBeInTheDocument();
    expect(within(rail).queryByText("00%")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("scroll-percentage-bubble"),
    ).not.toBeInTheDocument();

    // Each of the 5 step thumbs renders an SVG icon and tracks active fill state
    const topThumb = screen.getByTestId("metro-waypoint-top");
    const featuresThumb = screen.getByTestId("metro-waypoint-features");
    expect(topThumb.querySelector("svg")).toBeInTheDocument();
    expect(featuresThumb.querySelector("svg")).toBeInTheDocument();
    expect(topThumb).toHaveAttribute("data-active", "true");
    expect(
      within(topThumb).getByTestId("metro-waypoint-active-fill"),
    ).toBeInTheDocument();
    expect(featuresThumb).toHaveAttribute("data-active", "false");

    // Scrolling reveals the arrow percentage bubble and moves active color fill
    window.scrollY = 1760;
    fireEvent.scroll(window);

    const bubble = screen.getByTestId("scroll-percentage-bubble");
    expect(bubble).toBeInTheDocument();
    expect(bubble.textContent).toMatch(/\d+%/);
    expect(featuresThumb).toHaveAttribute("data-active", "true");
    expect(
      within(featuresThumb).getByTestId("metro-waypoint-active-fill"),
    ).toBeInTheDocument();
    expect(topThumb).toHaveAttribute("data-active", "false");

    // After scrolling stops and exit completes, arrow bubble hides again
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(
      screen.queryByTestId("scroll-percentage-bubble"),
    ).not.toBeInTheDocument();
  });

  it("activates a section step only after that section fully comes into view", () => {
    Object.defineProperty(window, "innerHeight", {
      writable: true,
      configurable: true,
      value: 800,
    });

    render(<App />);

    const hero = screen.getByTestId("hero-boot-section");
    const hub = screen.getByTestId("architecture-hub-section");
    const burst = screen.getByTestId("capabilities-burst-section");
    const workflow = screen.getByTestId("workflow-slider-section");
    const cta = screen.getByTestId("download-cta-section");

    let hubRect = { top: 0, bottom: 700, height: 700, left: 0, width: 1024 };
    let burstRect = { top: 700, bottom: 1400, height: 700, left: 0, width: 1024 };

    hero.getBoundingClientRect = () => ({
      top: hubRect.top - 700,
      bottom: hubRect.top,
      height: 700,
      left: 0,
      width: 1024,
    });
    hub.getBoundingClientRect = () => hubRect;
    burst.getBoundingClientRect = () => burstRect;
    workflow.getBoundingClientRect = () => ({
      top: burstRect.bottom,
      bottom: burstRect.bottom + 2000,
      height: 2000,
      left: 0,
      width: 1024,
    });
    cta.getBoundingClientRect = () => ({
      top: burstRect.bottom + 2000,
      bottom: burstRect.bottom + 2700,
      height: 700,
      left: 0,
      width: 1024,
    });

    // Hub is fully inside viewport -> Hub step active
    window.scrollY = 700;
    fireEvent.scroll(window);
    expect(screen.getByTestId("metro-waypoint-hub")).toHaveAttribute(
      "data-active",
      "true",
    );

    // Features enters halfway (top=260, bottom=960) -> NOT fully in view yet, Hub stays active
    hubRect = { top: -440, bottom: 260, height: 700, left: 0, width: 1024 };
    burstRect = { top: 260, bottom: 960, height: 700, left: 0, width: 1024 };
    window.scrollY = 1140;
    fireEvent.scroll(window);
    expect(screen.getByTestId("metro-waypoint-hub")).toHaveAttribute(
      "data-active",
      "true",
    );
    expect(screen.getByTestId("metro-waypoint-features")).toHaveAttribute(
      "data-active",
      "false",
    );

    // Features enters fully into viewport (top=50, bottom=750) -> Features activates
    hubRect = { top: -650, bottom: 50, height: 700, left: 0, width: 1024 };
    burstRect = { top: 50, bottom: 750, height: 700, left: 0, width: 1024 };
    window.scrollY = 1350;
    fireEvent.scroll(window);
    expect(screen.getByTestId("metro-waypoint-features")).toHaveAttribute(
      "data-active",
      "true",
    );
  });

  it("renders Architecture Hub beams with integrated KPI metrics and DotGrid click ripples", () => {
    render(<App />);

    expect(
      screen.getByTestId("architecture-hub-section"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("scroll-connecting-beams")).toBeInTheDocument();
    expect(screen.getByText("Instant Search")).toBeInTheDocument();
    expect(screen.getByText("Desktop Platforms")).toBeInTheDocument();
    expect(screen.getByText("Smooth Reading")).toBeInTheDocument();
    expect(screen.getByText("Encrypted Sync")).toBeInTheDocument();

    const dotGrid = screen.getByTestId("dot-grid");
    expect(screen.queryByTestId("dot-grid-ripple")).not.toBeInTheDocument();

    // Clicking a foreground component (e.g. heading or step card) must NOT trigger background ripple
    fireEvent.pointerDown(
      screen.getByRole("heading", { level: 1, name: /antigravity toolbox/i }),
      { clientX: 160, clientY: 120 },
    );
    expect(screen.queryByTestId("dot-grid-ripple")).not.toBeInTheDocument();

    fireEvent.pointerDown(screen.getByTestId("workflow-step-01"), {
      clientX: 160,
      clientY: 120,
    });
    expect(screen.queryByTestId("dot-grid-ripple")).not.toBeInTheDocument();

    // Clicking the empty background DOES trigger the dotted ripple
    fireEvent.pointerDown(dotGrid, { clientX: 160, clientY: 120 });
    const rippleEl = screen.getByTestId("dot-grid-ripple");
    expect(rippleEl).toBeInTheDocument();
    expect(rippleEl.tagName).toBe("CANVAS");
  });

  it("gates each section's component reveals strictly until after the emblem finishes settling", () => {
    vi.useFakeTimers();
    render(<App />);

    const hub = screen.getByTestId("architecture-hub-section");
    const burst = screen.getByTestId("capabilities-burst-section");
    const workflow = screen.getByTestId("workflow-slider-section");
    const cta = screen.getByTestId("download-cta-section");

    expect(hub).toHaveAttribute("data-stage-settled", "false");
    expect(burst).toHaveAttribute("data-stage-settled", "false");
    expect(workflow).toHaveAttribute("data-stage-settled", "false");
    expect(cta).toHaveAttribute("data-stage-settled", "false");

    // Enter Stage 1 (#hub): components stay gated while icon lands, then reveal
    window.scrollY = 880;
    fireEvent.scroll(window);
    expect(hub).toHaveAttribute("data-stage-settled", "false");
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(hub).toHaveAttribute("data-stage-settled", "true");
    expect(burst).toHaveAttribute("data-stage-settled", "false");

    // Enter Stage 2 (#features): Hub resets out of visibility; Burst settles after emblem lands
    window.scrollY = 1760;
    fireEvent.scroll(window);
    expect(hub).toHaveAttribute("data-stage-settled", "false");
    expect(burst).toHaveAttribute("data-stage-settled", "false");
    act(() => {
      vi.advanceTimersByTime(550);
    });
    expect(burst).toHaveAttribute("data-stage-settled", "true");

    // Revisit Stage 1 (#hub): replays settle animation cleanly
    window.scrollY = 880;
    fireEvent.scroll(window);
    expect(burst).toHaveAttribute("data-stage-settled", "false");
    expect(hub).toHaveAttribute("data-stage-settled", "false");
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(hub).toHaveAttribute("data-stage-settled", "true");

    // Enter Stage 3 (#workflow): settles after emblem docks on Step rail
    window.scrollY = 2700;
    fireEvent.scroll(window);
    expect(workflow).toHaveAttribute("data-stage-settled", "false");
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(workflow).toHaveAttribute("data-stage-settled", "true");

    // Enter Stage 4 (#download): settles after emblem grows centered
    window.scrollY = 3550;
    fireEvent.scroll(window);
    expect(cta).toHaveAttribute("data-stage-settled", "false");
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(cta).toHaveAttribute("data-stage-settled", "true");
  });

  it("opens capability detail modal from radial burst cards and closes cleanly", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getByRole("button", { name: /instant full-text search/i }),
    );

    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText(
        /Global Cmd\+K \/ Ctrl\+K shortcut opens search from any view/i,
      ),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /close/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("updates ElasticStepSlider steps, renders DesktopWindowShowcase with 7-page navigation, and switches to CLI mode", async () => {
    const user = userEvent.setup();
    render(<App />);

    const step1 = screen.getByTestId("workflow-step-01");
    const step2 = screen.getByTestId("workflow-step-02");
    const step3 = screen.getByTestId("workflow-step-03");
    await user.click(step2);
    expect(step2).toHaveAttribute("aria-pressed", "true");
    expect(step2).toHaveAttribute("data-active", "true");
    expect(step1).toHaveAttribute("aria-pressed", "false");
    expect(step1).toHaveAttribute("data-active", "true");
    expect(step3).toHaveAttribute("data-active", "false");
    expect(window.scrollTo).toHaveBeenCalled();

    const step2Notch = screen.getByTestId("choreo-anchor-3-step-1");
    expect(
      within(step2Notch).getByTestId("choreographed-emblem"),
    ).toHaveAttribute("data-active-step", "1");

    // Desktop App is primary default tab showing the replica Electron window
    expect(
      screen.getByText("Here's an interactive preview of the desktop app"),
    ).toBeInTheDocument();
    const replica = screen.getByTestId("desktop-window-replica");
    expect(replica).toBeInTheDocument();
    expect(within(replica).getByTestId("desktop-window-titlebar")).toBeInTheDocument();
    expect(within(replica).getByTestId("desktop-page-home")).toBeInTheDocument();
    expect(within(replica).getByText("Good morning!")).toBeInTheDocument();
    expect(within(replica).getByText("Jim Fleax")).toBeInTheDocument();
    expect(within(replica).getByText("admin@jimfleax.in")).toBeInTheDocument();

    // Non-functional TitleBar / action buttons stay disabled/preview-only
    expect(
      within(replica).getByRole("button", { name: /close window \(preview\)/i }),
    ).toHaveAttribute("aria-disabled", "true");

    // Sidebar navigation switches across all 7 desktop pages
    const pageAssertions = [
      ["conversations", "desktop-page-conversations"],
      ["artifacts", "desktop-page-artifacts"],
      ["skills", "desktop-page-skills"],
      ["usage", "desktop-page-usage"],
      ["sync", "desktop-page-sync"],
      ["settings", "desktop-page-settings"],
      ["home", "desktop-page-home"],
    ];

    for (const [pageId, pageTestId] of pageAssertions) {
      const navBtn = within(replica).getByTestId(`desktop-nav-${pageId}`);
      await user.click(navBtn);
      expect(navBtn).toHaveAttribute("aria-current", "page");
      expect(within(replica).getByTestId(pageTestId)).toBeInTheDocument();

      if (pageId === "artifacts") {
        const splitGrid = within(replica).getByTestId("artifacts-split-grid");
        expect(splitGrid.className).toContain("items-start");
        expect(splitGrid.className).not.toContain("items-stretch");
        const listCol = within(replica).getByTestId("artifacts-list-column");
        Array.from(listCol.children).forEach((card) => {
          expect(card.className).not.toContain("h-full");
        });
      }
      if (pageId === "sync") {
        const controlsStrip = within(replica).getByTestId("sync-controls-strip");
        expect(controlsStrip.className).toContain("flex-col");
      }
    }

    await user.click(
      screen.getByRole("button", { name: /cli \(antigravity-hub\)/i }),
    );
    expect(screen.getByText("antigravity-hub — local CLI")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /desktop app/i }));
    expect(screen.getByTestId("desktop-window-replica")).toBeInTheDocument();
  });

  it("keeps scrolled-past steps activated and deactivates them only when scrolling upwards", async () => {
    Object.defineProperty(window, "innerHeight", {
      writable: true,
      configurable: true,
      value: 800,
    });

    render(<App />);

    const workflow = screen.getByTestId("workflow-slider-section");
    let workflowTop = 0;
    workflow.getBoundingClientRect = () => ({
      top: workflowTop,
      bottom: workflowTop + 2000,
      height: 2000,
      left: 0,
      width: 1024,
    });

    // Enter workflow stage and settle animations
    window.scrollY = 2700;
    fireEvent.scroll(window);
    await vi.waitFor(() => {
      expect(workflow).toHaveAttribute("data-stage-settled", "true");
    });

    const step1 = screen.getByTestId("workflow-step-01");
    const step2 = screen.getByTestId("workflow-step-02");
    const step3 = screen.getByTestId("workflow-step-03");
    const progressFill = screen.getByTestId("workflow-progress-fill");

    expect(step1).toHaveAttribute("data-active", "true");
    expect(step2).toHaveAttribute("data-active", "false");
    expect(step3).toHaveAttribute("data-active", "false");

    await vi.waitFor(() => {
      expect(Number(getComputedStyle(step1).opacity)).toBeCloseTo(1, 1);
      expect(Number(getComputedStyle(step2).opacity)).toBeCloseTo(0.5, 1);
      expect(Number(getComputedStyle(step3).opacity)).toBeCloseTo(0.5, 1);
    });

    // Scroll continuously within Step 01 before Step 02 threshold (0.25 of 1200 = -300)
    workflowTop = -300;
    window.scrollY = 2900;
    fireEvent.scroll(window);

    // Step 01 remains active, while progress fill has already advanced beyond initial 0.06
    expect(step1).toHaveAttribute("data-active", "true");
    await vi.waitFor(() => {
      expect(progressFill.style.transform).not.toContain("scaleY(0.06)");
    });

    // Scroll to Step 02 (0.5 of 1200 = -600): Step 01 stays activated alongside Step 02
    workflowTop = -600;
    window.scrollY = 3200;
    fireEvent.scroll(window);

    expect(step1).toHaveAttribute("data-active", "true");
    expect(step2).toHaveAttribute("data-active", "true");
    expect(step3).toHaveAttribute("data-active", "false");
    expect(screen.getByTestId("choreographed-emblem")).toHaveAttribute(
      "data-active-step",
      "1",
    );
    await vi.waitFor(() => {
      expect(Number(getComputedStyle(step1).opacity)).toBeCloseTo(1, 1);
      expect(Number(getComputedStyle(step2).opacity)).toBeCloseTo(1, 1);
      expect(Number(getComputedStyle(step3).opacity)).toBeCloseTo(0.5, 1);
    });

    // Scroll upwards back to Step 01: Step 02 deactivates while Step 01 stays active
    workflowTop = -200;
    window.scrollY = 2850;
    fireEvent.scroll(window);

    expect(step1).toHaveAttribute("data-active", "true");
    expect(step2).toHaveAttribute("data-active", "false");
    await vi.waitFor(() => {
      expect(Number(getComputedStyle(step1).opacity)).toBeCloseTo(1, 1);
      expect(Number(getComputedStyle(step2).opacity)).toBeCloseTo(0.5, 1);
    });
  });

  it("pins Workflow section while advancing Steps 01 -> 02 -> 03 across sticky runway scroll", () => {
    Object.defineProperty(window, "innerHeight", {
      writable: true,
      configurable: true,
      value: 800,
    });

    render(<App />);

    const hero = screen.getByTestId("hero-boot-section");
    const hub = screen.getByTestId("architecture-hub-section");
    const burst = screen.getByTestId("capabilities-burst-section");
    const workflow = screen.getByTestId("workflow-slider-section");
    const cta = screen.getByTestId("download-cta-section");

    expect(workflow.className).toContain("lg:min-h-[250vh]");
    expect(workflow.firstElementChild?.className).toContain("lg:sticky");
    expect(hero.className).toContain("snap-start");
    expect(hub.className).toContain("snap-center");
    expect(burst.className).toContain("snap-center");
    expect(cta.className).toContain("snap-end");
    expect(screen.getByTestId("workflow-snap-stop-0").className).toContain("snap-start");
    expect(screen.getByTestId("workflow-snap-stop-1").className).toContain("snap-start");
    expect(screen.getByTestId("workflow-snap-stop-2").className).toContain("snap-start");

    let workflowTop = 2200;
    hero.getBoundingClientRect = () => ({ top: -2200, bottom: -1400, height: 800, left: 0, width: 1024 });
    hub.getBoundingClientRect = () => ({ top: -1400, bottom: -700, height: 700, left: 0, width: 1024 });
    burst.getBoundingClientRect = () => ({ top: -700, bottom: 0, height: 700, left: 0, width: 1024 });
    workflow.getBoundingClientRect = () => ({
      top: workflowTop,
      bottom: workflowTop + 2000,
      height: 2000,
      left: 0,
      width: 1024,
    });
    cta.getBoundingClientRect = () => ({
      top: workflowTop + 2000,
      bottom: workflowTop + 2800,
      height: 800,
      left: 0,
      width: 1024,
    });

    // At start of sticky pin (wfRect.top = 0, progress = 0) -> Step 01
    workflowTop = 0;
    window.scrollY = 2200;
    fireEvent.scroll(window);
    expect(screen.getByTestId("workflow-step-01")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("choreographed-emblem")).toHaveAttribute("data-active-step", "0");

    // Mid pinned runway (wfRect.top = -600 / pinTravel 1200 => 0.5) -> Step 02
    workflowTop = -600;
    window.scrollY = 2800;
    fireEvent.scroll(window);
    expect(screen.getByTestId("workflow-step-02")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("choreographed-emblem")).toHaveAttribute("data-active-step", "1");

    // End of pinned runway (wfRect.top = -1050 / 1200 => 0.875) -> Step 03
    workflowTop = -1050;
    window.scrollY = 3250;
    fireEvent.scroll(window);
    expect(screen.getByTestId("workflow-step-03")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("choreographed-emblem")).toHaveAttribute("data-active-step", "2");
  });

  it("opens large targeted-OS download modal with minimal sleek cards linked to all released GitHub Release installer files", async () => {
    const user = userEvent.setup();
    render(<App />);

    // Click Linux download card
    await user.click(screen.getByTestId("os-download-card-linux"));
    const modal = screen.getByTestId("download-files-modal");
    expect(within(modal).getByText("Download for Linux")).toBeInTheDocument();

    const tag = releaseDownloads.releaseTag;
    expect(tag).toMatch(/^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
    const ver = tag.replace(/^v/, "");
    const releaseBase = `https://github.com/jimfleax/AntigravityToolbox/releases/download/${tag}`;
    const linuxExpected = [
      {
        filename: `antigravity-toolbox-${ver}-x86_64.AppImage`,
        href: `${releaseBase}/antigravity-toolbox-${ver}-x86_64.AppImage`,
      },
      {
        filename: `antigravity-toolbox_${ver}_amd64.deb`,
        href: `${releaseBase}/antigravity-toolbox_${ver}_amd64.deb`,
      },
      {
        filename: `antigravity-toolbox-${ver}.x86_64.rpm`,
        href: `${releaseBase}/antigravity-toolbox-${ver}.x86_64.rpm`,
      },
      {
        filename: `antigravity-toolbox-${ver}.pacman`,
        href: `${releaseBase}/antigravity-toolbox-${ver}.pacman`,
      },
      {
        filename: `antigravity-toolbox-${ver}.tar.gz`,
        href: `${releaseBase}/antigravity-toolbox-${ver}.tar.gz`,
      },
    ];
    for (const item of linuxExpected) {
      expect(within(modal).getByText(item.filename)).toBeInTheDocument();
      const link = within(modal).getByRole("link", {
        name: `Download ${item.filename}`,
      });
      expect(link).toHaveAttribute("href", item.href);
      expect(link).toHaveAttribute("download", item.filename);
    }

    // Switch to macOS tab inside modal
    await user.click(within(modal).getByTestId("modal-os-tab-macos"));
    expect(within(modal).getByText("Download for macOS")).toBeInTheDocument();
    const macExpected = [
      {
        filename: `Antigravity Toolbox-${ver}-arm64.dmg`,
        href: `${releaseBase}/Antigravity.Toolbox-${ver}-arm64.dmg`,
      },
      {
        filename: `Antigravity Toolbox-${ver}-x64.dmg`,
        href: `${releaseBase}/Antigravity.Toolbox-${ver}-x64.dmg`,
      },
      {
        filename: `Antigravity Toolbox-${ver}-arm64-mac.zip`,
        href: `${releaseBase}/Antigravity.Toolbox-${ver}-arm64-mac.zip`,
      },
      {
        filename: `Antigravity Toolbox-${ver}-mac.zip`,
        href: `${releaseBase}/Antigravity.Toolbox-${ver}-mac.zip`,
      },
    ];
    for (const item of macExpected) {
      const link = within(modal).getByRole("link", {
        name: `Download ${item.filename}`,
      });
      expect(link).toHaveAttribute("href", item.href);
      expect(link).toHaveAttribute("download", item.filename);
    }

    // Switch to Windows tab inside modal
    await user.click(within(modal).getByTestId("modal-os-tab-windows"));
    expect(
      within(modal).getByText("Download for Windows"),
    ).toBeInTheDocument();
    const winExpected = [
      {
        filename: `Antigravity Toolbox-Setup-${ver}-x64.exe`,
        href: `${releaseBase}/Antigravity.Toolbox-Setup-${ver}-x64.exe`,
      },
      {
        filename: `Antigravity Toolbox-Portable-${ver}-x64.exe`,
        href: `${releaseBase}/Antigravity.Toolbox-Portable-${ver}-x64.exe`,
      },
      {
        filename: `Antigravity Toolbox-${ver}-win.zip`,
        href: `${releaseBase}/Antigravity.Toolbox-${ver}-win.zip`,
      },
    ];
    for (const item of winExpected) {
      const link = within(modal).getByRole("link", {
        name: `Download ${item.filename}`,
      });
      expect(link).toHaveAttribute("href", item.href);
      expect(link).toHaveAttribute("download", item.filename);
    }

    // Switch to All Files tab and confirm exact parity with manifest files
    await user.click(within(modal).getByTestId("modal-os-tab-all"));
    const totalFiles = releaseDownloads.groups.reduce(
      (sum, group) => sum + group.files.length,
      0,
    );
    expect(totalFiles).toBe(12);
    expect(
      within(modal).getAllByTestId(/^download-file-card-/),
    ).toHaveLength(totalFiles);

    // Close modal cleanly, then open directly via Windows card
    await user.click(within(modal).getByRole("button", { name: /close/i }));
    expect(screen.queryByTestId("download-files-modal")).not.toBeInTheDocument();

    await user.click(screen.getByTestId("os-download-card-windows"));
    expect(
      within(screen.getByTestId("download-files-modal")).getByText(
        "Download for Windows",
      ),
    ).toBeInTheDocument();
  });

  it("omits OS cards, modal tabs, and file cards for executables not included in the release", async () => {
    const user = userEvent.setup();
    const partialManifest = {
      releaseTag: "v1.1.1",
      releasesUrl: "https://github.com/jimfleax/AntigravityToolbox/releases",
      downloadBaseUrl:
        "https://github.com/jimfleax/AntigravityToolbox/releases/download/v1.1.1",
      groups: [
        {
          id: "linux",
          os: "Linux",
          formats: "AppImage",
          description: "Linux build",
          files: [
            {
              id: "linux-appimage",
              format: "AppImage",
              title: "Portable AppImage",
              filename: "antigravity-toolbox-1.1.1-x86_64.AppImage",
              arch: "x86_64",
              size: "126.1 MB",
              note: "Single binary",
              url: "https://github.com/jimfleax/AntigravityToolbox/releases/download/v1.1.1/antigravity-toolbox-1.1.1-x86_64.AppImage",
            },
            {
              id: "linux-missing",
              format: ".deb",
              title: "Missing File",
              filename: "",
              arch: "amd64",
              size: "100 MB",
              note: "Should be omitted",
            },
          ],
        },
        {
          id: "macos",
          os: "macOS",
          formats: "",
          description: "Empty OS group",
          files: [],
        },
      ],
    };

    render(
      <LazyMotion features={domMax}>
        <ChoreographyProvider>
          <DownloadCtaSection downloads={partialManifest} />
        </ChoreographyProvider>
      </LazyMotion>,
    );

    expect(screen.getByTestId("os-download-card-linux")).toBeInTheDocument();
    expect(screen.queryByTestId("os-download-card-macos")).not.toBeInTheDocument();
    expect(screen.queryByTestId("os-download-card-windows")).not.toBeInTheDocument();

    await user.click(screen.getByTestId("os-download-card-linux"));
    const modal = screen.getByTestId("download-files-modal");
    expect(within(modal).getByTestId("modal-os-tab-linux")).toBeInTheDocument();
    expect(within(modal).queryByTestId("modal-os-tab-macos")).not.toBeInTheDocument();
    expect(within(modal).queryByTestId("modal-os-tab-windows")).not.toBeInTheDocument();
    expect(within(modal).getByTestId("download-file-card-linux-appimage")).toBeInTheDocument();
    expect(within(modal).queryByTestId("download-file-card-linux-missing")).not.toBeInTheDocument();
  });

  it("renders developer details and legal policy links in the footer", () => {
    render(<App />);

    const footer = screen.getByTestId("showcase-footer");
    expect(within(footer).getByText("Made with")).toBeInTheDocument();
    expect(
      within(footer).getByTestId("beating-heart-icon").querySelector("svg"),
    ).toBeInTheDocument();
    expect(within(footer).getByText("Reetabrata Bhandari")).toBeInTheDocument();
    expect(within(footer).getByText("@jimfleax")).toBeInTheDocument();
    expect(
      within(footer).getByAltText("Reetabrata Bhandari (@jimfleax)"),
    ).toHaveAttribute("src", "/developer-icon.png");

    const footerLinks = within(footer).getAllByRole("link");
    expect(footerLinks).toHaveLength(4);
    expect(footerLinks[0]).toHaveTextContent("Privacy Policy");
    expect(footerLinks[0]).toHaveAttribute("href", "/privacy");
    expect(footerLinks[1]).toHaveTextContent("Terms & Conditions");
    expect(footerLinks[1]).toHaveAttribute("href", "/terms");
    expect(footerLinks[2]).toHaveTextContent("Portfolio");
    expect(footerLinks[2]).toHaveAttribute("href", "https://jimfleax.in");
    expect(footerLinks[3]).toHaveTextContent("GitHub");
    expect(footerLinks[3]).toHaveAttribute(
      "href",
      "https://github.com/jimfleax",
    );
  });

  it("pauses off-screen animations while running animations strictly in the visible viewport portion", () => {
    vi.useFakeTimers();
    render(<App />);

    const hero = screen.getByTestId("hero-boot-section");
    const hub = screen.getByTestId("architecture-hub-section");
    const burst = screen.getByTestId("capabilities-burst-section");
    const workflow = screen.getByTestId("workflow-slider-section");
    const cta = screen.getByTestId("download-cta-section");

    const topAuroraLayers = Array.from(
      screen.getByTestId("hero-top-aurora").children,
    );
    expect(topAuroraLayers).toHaveLength(2);
    const heroAuroraLayer =
      within(hero).getByTestId("aurora-background").firstElementChild;
    const hubAuroraLayer =
      within(hub).getByTestId("aurora-background").firstElementChild;
    const burstAuroraLayer =
      within(burst).getByTestId("aurora-background").firstElementChild;
    const workflowAuroraLayer =
      within(workflow).getByTestId("aurora-background").firstElementChild;
    const ctaAuroraLayer =
      within(cta).getByTestId("aurora-background").firstElementChild;

    // At initial top position, only Hero (#top) animations run actively
    topAuroraLayers.forEach((layer) =>
      expect(layer).not.toHaveClass("animation-paused"),
    );
    expect(heroAuroraLayer).not.toHaveClass("animation-paused");
    expect(hubAuroraLayer).toHaveClass("animation-paused");
    expect(burstAuroraLayer).toHaveClass("animation-paused");
    expect(workflowAuroraLayer).toHaveClass("animation-paused");
    expect(ctaAuroraLayer).toHaveClass("animation-paused");

    // Scrolling down into Stage 2 (#features) pauses Hero/Hub/Workflow/CTA and unpauses Features
    window.scrollY = 1760;
    fireEvent.scroll(window);
    act(() => {
      vi.advanceTimersByTime(400);
    });

    topAuroraLayers.forEach((layer) =>
      expect(layer).toHaveClass("animation-paused"),
    );
    expect(heroAuroraLayer).toHaveClass("animation-paused");
    expect(hubAuroraLayer).toHaveClass("animation-paused");
    expect(burstAuroraLayer).not.toHaveClass("animation-paused");
    expect(workflowAuroraLayer).toHaveClass("animation-paused");
    expect(ctaAuroraLayer).toHaveClass("animation-paused");
  });

  it("releases size-adapted color gas bursts when clicking the Antigravity Toolbox icon", () => {
    vi.useFakeTimers();
    render(<App />);

    const heroTrigger = within(
      screen.getByTestId("choreographed-emblem"),
    ).getByTestId("antigravity-icon-trigger");
    expect(screen.queryByTestId("icon-gas-burst")).not.toBeInTheDocument();

    fireEvent.click(heroTrigger);
    const heroBurst = screen.getByTestId("icon-gas-burst");
    expect(heroBurst).toBeInTheDocument();
    expect(heroBurst.style.width).toBe("471px");

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.queryByTestId("icon-gas-burst")).not.toBeInTheDocument();

    // Small 28px icon adapts gas burst bounds down proportionally
    const { container } = render(
      <LazyMotion features={domMax}>
        <AntigravityIconBurst size={28}>
          <img src="/antigravity-icon.png" alt="Small icon" />
        </AntigravityIconBurst>
      </LazyMotion>,
    );
    const smallTrigger = within(container).getByTestId(
      "antigravity-icon-trigger",
    );
    fireEvent.click(smallTrigger);
    const smallBurst = within(container).getByTestId("icon-gas-burst");
    expect(smallBurst.style.width).toBe("136px");
  });

  it("contains zero public links pointing to internal application routes", () => {
    render(<App />);

    const links = screen.getAllByRole("link");
    expect(links.length).toBeGreaterThan(0);

    for (const link of links) {
      const href = link.getAttribute("href") || "";
      expect(href).not.toMatch(FORBIDDEN_INTERNAL_ROUTE_RE);
      expect(
        href.startsWith("#") ||
          href === "/privacy" ||
          href === "/terms" ||
          href === "https://jimfleax.in" ||
          href === "https://github.com/jimfleax" ||
          href.startsWith("https://github.com/jimfleax/AntigravityToolbox"),
      ).toBe(true);
    }
  });
});
