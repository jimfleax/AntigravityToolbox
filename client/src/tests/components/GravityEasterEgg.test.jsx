import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, fireEvent, cleanup } from "@testing-library/react";
import { GravityEasterEggController } from "../../components/easter-egg/GravityEasterEggController.jsx";

function createTestHost(onButtonClick, onCmdK) {
  const root = document.createElement("div");
  root.id = "root";

  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Click Me";
  button.addEventListener("click", onButtonClick);
  button.getBoundingClientRect = () => ({
    left: 40,
    top: 40,
    width: 140,
    height: 40,
    right: 180,
    bottom: 80,
  });

  const externalPortal = document.createElement("div");
  externalPortal.setAttribute("data-testid", "radix-portal");

  root.appendChild(button);
  document.body.appendChild(root);
  document.body.appendChild(externalPortal);

  const handleCmdK = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "k") {
      onCmdK();
    }
  };
  window.addEventListener("keydown", handleCmdK);

  return {
    root,
    button,
    externalPortal,
    cleanup: () => {
      window.removeEventListener("keydown", handleCmdK);
      root.remove();
      externalPortal.remove();
    },
  };
}

function dispatchAltKeyDown(overrides = {}) {
  const event = new KeyboardEvent("keydown", {
    key: "Alt",
    code: "AltLeft",
    altKey: true,
    bubbles: true,
    cancelable: true,
    ...overrides,
  });
  if (typeof overrides.getModifierState === "function") {
    event.getModifierState = overrides.getModifierState;
  }
  window.dispatchEvent(event);
  return event;
}

describe("GravityEasterEgg integration", () => {
  let rafQueue;
  let rafNextId;
  const originalRAF = window.requestAnimationFrame;
  const originalCancelRAF = window.cancelAnimationFrame;

  beforeEach(() => {
    vi.useFakeTimers();
    rafQueue = new Map();
    rafNextId = 1;

    window.requestAnimationFrame = vi.fn((cb) => {
      const id = rafNextId++;
      rafQueue.set(id, cb);
      return id;
    });
    window.cancelAnimationFrame = vi.fn((id) => {
      rafQueue.delete(id);
    });
  });

  afterEach(() => {
    cleanup();
    window.requestAnimationFrame = originalRAF;
    window.cancelAnimationFrame = originalCancelRAF;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const flushFrames = (count, startNow = performance.now()) => {
    let now = Math.max(startNow, performance.now());
    for (let frame = 0; frame < count; frame += 1) {
      if (rafQueue.size === 0) break;
      const callbacks = Array.from(rafQueue.entries());
      rafQueue.clear();
      now += 16.666;
      for (const [, cb] of callbacks) {
        cb(now);
      }
    }
    return now;
  };

  it("stays dormant below 3000ms and activates lazy GravityStage at 3000ms even with e.repeat", async () => {
    const onBtn = vi.fn();
    const onCmdK = vi.fn();
    const host = createTestHost(onBtn, onCmdK);

    render(<GravityEasterEggController />);

    expect(
      document.querySelector('[data-gravity-portal="true"]'),
    ).not.toBeInTheDocument();

    act(() => {
      dispatchAltKeyDown();
    });

    await act(async () => {
      vi.advanceTimersByTime(1500);
      dispatchAltKeyDown({ repeat: true });
      vi.advanceTimersByTime(1499);
    });

    expect(
      document.querySelector('[data-gravity-portal="true"]'),
    ).not.toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(1);
    });

    await act(async () => {
      await vi.dynamicImportSettled();
    });

    const portal = document.querySelector('[data-gravity-portal="true"]');
    expect(portal).toBeInTheDocument();
    expect(portal.style.webkitAppRegion || portal.style.WebkitAppRegion).toBe(
      "no-drag",
    );

    host.cleanup();
  });

  it("cancels timer cleanly on early keyup, key combos, AltGraph, pointerdown, blur, and visibilitychange", async () => {
    render(<GravityEasterEggController />);

    const assertNotActivatedAfterWait = async () => {
      await act(async () => {
        vi.advanceTimersByTime(3500);
        await Promise.resolve();
      });
      expect(
        document.querySelector('[data-gravity-portal="true"]'),
      ).not.toBeInTheDocument();
    };

    act(() => {
      dispatchAltKeyDown();
      vi.advanceTimersByTime(1500);
      window.dispatchEvent(
        new KeyboardEvent("keyup", {
          key: "Alt",
          code: "AltLeft",
          bubbles: true,
        }),
      );
    });
    await assertNotActivatedAfterWait();

    act(() => {
      dispatchAltKeyDown();
      vi.advanceTimersByTime(1500);
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "k",
          code: "KeyK",
          altKey: true,
          bubbles: true,
        }),
      );
    });
    await assertNotActivatedAfterWait();

    act(() => {
      dispatchAltKeyDown({
        key: "AltGraph",
        code: "AltRight",
      });
    });
    await assertNotActivatedAfterWait();

    act(() => {
      dispatchAltKeyDown({
        code: "AltRight",
        getModifierState: (mod) => mod === "AltGraph",
      });
    });
    await assertNotActivatedAfterWait();

    act(() => {
      dispatchAltKeyDown();
      vi.advanceTimersByTime(1000);
      window.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    await assertNotActivatedAfterWait();

    act(() => {
      dispatchAltKeyDown();
      vi.advanceTimersByTime(1000);
      window.dispatchEvent(new Event("blur"));
    });
    await assertNotActivatedAfterWait();

    const originalHidden = Object.getOwnPropertyDescriptor(
      Document.prototype,
      "hidden",
    );
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => true,
    });
    act(() => {
      dispatchAltKeyDown();
      vi.advanceTimersByTime(1000);
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await assertNotActivatedAfterWait();

    if (originalHidden) {
      Object.defineProperty(Document.prototype, "hidden", originalHidden);
    } else {
      delete document.hidden;
    }
  });

  it("locks UI, supports grip & throw, smoothly animates elements back on Escape, and restores app", async () => {
    const onBtn = vi.fn();
    const onCmdK = vi.fn();
    const host = createTestHost(onBtn, onCmdK);
    host.button.focus();
    expect(document.activeElement).toBe(host.button);

    render(<GravityEasterEggController />);

    await act(async () => {
      dispatchAltKeyDown();
      vi.advanceTimersByTime(3000);
    });
    await act(async () => {
      await vi.dynamicImportSettled();
    });

    const portal = document.querySelector('[data-gravity-portal="true"]');
    expect(portal).toBeInTheDocument();

    const clone = portal.querySelector('[data-gravity-body="true"]');
    expect(clone).toBeInTheDocument();

    expect(host.root.inert).toBe(true);
    expect(host.externalPortal.inert).toBe(true);
    expect(host.button.style.visibility).toBe("hidden");
    expect(document.activeElement).toBe(portal);
    expect(window.requestAnimationFrame).toHaveBeenCalled();

    // Underlying button clicks, cloned button clicks, and Cmd+K shortcut blocked
    act(() => {
      fireEvent.click(host.button);
      fireEvent.click(clone);
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "k",
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    expect(onBtn).not.toHaveBeenCalled();
    expect(onCmdK).not.toHaveBeenCalled();

    // Fall 30 frames then grip & throw via pointer events
    let now = flushFrames(30);
    const transformBeforeGrab = clone.style.transform;

    act(() => {
      clone.dispatchEvent(
        new MouseEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          button: 0,
          clientX: 110,
          clientY: 160,
        }),
      );
    });
    expect(portal.classList.contains("is-grabbing")).toBe(true);
    expect(clone.style.zIndex).toBe("20");

    act(() => {
      window.dispatchEvent(
        new MouseEvent("pointermove", {
          bubbles: true,
          cancelable: true,
          clientX: 400,
          clientY: 120,
        }),
      );
    });
    now = flushFrames(10, now);
    expect(clone.style.transform).not.toBe(transformBeforeGrab);

    act(() => {
      window.dispatchEvent(
        new MouseEvent("pointerup", {
          bubbles: true,
          cancelable: true,
          clientX: 460,
          clientY: 90,
        }),
      );
    });
    expect(portal.classList.contains("is-grabbing")).toBe(false);
    expect(clone.style.zIndex).toBe("");

    // First Escape begins smooth reverse-flight animation (does not snap-unmount immediately)
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        }),
      );
    });

    expect(
      document.querySelector('[data-gravity-portal="true"]'),
    ).toBeInTheDocument();
    expect(portal.classList.contains("is-reverting")).toBe(true);
    expect(host.root.inert).toBe(true);

    // Grabbing must be disabled during revert flight
    act(() => {
      clone.dispatchEvent(
        new MouseEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          button: 0,
          clientX: 100,
          clientY: 100,
        }),
      );
    });
    expect(portal.classList.contains("is-grabbing")).toBe(false);

    // Halfway through revert animation (~580ms): still reverting & translating toward 0
    now = flushFrames(35, now);
    expect(
      document.querySelector('[data-gravity-portal="true"]'),
    ).toBeInTheDocument();

    // Complete revert animation (~1500ms total): clones land at origin & unmount cleanly
    await act(async () => {
      flushFrames(65, now);
    });

    expect(
      document.querySelector('[data-gravity-portal="true"]'),
    ).not.toBeInTheDocument();
    expect(host.root.inert).toBe(false);
    expect(host.externalPortal.inert).toBe(false);
    expect(host.button.style.visibility).toBe("");
    expect(window.cancelAnimationFrame).toHaveBeenCalled();
    expect(document.activeElement).toBe(host.button);

    // Normal shortcuts & clicks work again after revert
    act(() => {
      fireEvent.click(host.button);
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "k",
          ctrlKey: true,
          bubbles: true,
        }),
      );
    });
    expect(onBtn).toHaveBeenCalledTimes(1);
    expect(onCmdK).toHaveBeenCalledTimes(1);

    // Can re-trigger a second time and snap-exit immediately on double Escape
    await act(async () => {
      dispatchAltKeyDown();
      vi.advanceTimersByTime(3000);
    });
    await act(async () => {
      await vi.dynamicImportSettled();
    });

    expect(
      document.querySelector('[data-gravity-portal="true"]'),
    ).toBeInTheDocument();

    // 1st Escape starts revert, 2nd Escape snaps immediately
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    expect(
      document.querySelector('[data-gravity-portal="true"]'),
    ).toBeInTheDocument();

    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    expect(
      document.querySelector('[data-gravity-portal="true"]'),
    ).not.toBeInTheDocument();
    expect(host.root.inert).toBe(false);

    host.cleanup();
  });

  it("skips revert flight and exits immediately when prefers-reduced-motion is enabled", async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));

    const host = createTestHost(vi.fn(), vi.fn());
    render(<GravityEasterEggController />);

    await act(async () => {
      dispatchAltKeyDown();
      vi.advanceTimersByTime(3000);
    });
    await act(async () => {
      await vi.dynamicImportSettled();
    });

    expect(
      document.querySelector('[data-gravity-portal="true"]'),
    ).toBeInTheDocument();

    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        }),
      );
    });

    expect(
      document.querySelector('[data-gravity-portal="true"]'),
    ).not.toBeInTheDocument();
    expect(host.root.inert).toBe(false);

    window.matchMedia = originalMatchMedia;
    host.cleanup();
  });

  it("halts the rAF loop once all bodies sleep", async () => {
    const onBtn = vi.fn();
    const onCmdK = vi.fn();
    const host = createTestHost(onBtn, onCmdK);

    render(<GravityEasterEggController />);

    await act(async () => {
      dispatchAltKeyDown();
      vi.advanceTimersByTime(3000);
    });
    await act(async () => {
      await vi.dynamicImportSettled();
    });

    expect(
      document.querySelector('[data-gravity-portal="true"]'),
    ).toBeInTheDocument();

    flushFrames(360);

    expect(rafQueue.size).toBe(0);
    expect(host.button.style.visibility).toBe("hidden");

    host.cleanup();
  });
});
