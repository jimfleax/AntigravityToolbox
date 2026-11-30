import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, fireEvent, cleanup } from "@testing-library/react";
import { GravityEasterEggController } from "../components/easter-egg/GravityEasterEggController.jsx";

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

    // Repeat events must keep the existing 3000ms timer alive without resetting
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

    // Flush lazy React.lazy(() => import("./GravityStage.jsx")) module load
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

    // 1. Early keyup
    act(() => {
      dispatchAltKeyDown();
      vi.advanceTimersByTime(1500);
      window.dispatchEvent(
        new KeyboardEvent("keyup", { key: "Alt", code: "AltLeft", bubbles: true }),
      );
    });
    await assertNotActivatedAfterWait();

    // 2. Alt + K combo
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

    // 3. AltGraph press
    act(() => {
      dispatchAltKeyDown({
        key: "AltGraph",
        code: "AltRight",
      });
    });
    await assertNotActivatedAfterWait();

    // 3b. Alt with getModifierState("AltGraph")
    act(() => {
      dispatchAltKeyDown({
        code: "AltRight",
        getModifierState: (mod) => mod === "AltGraph",
      });
    });
    await assertNotActivatedAfterWait();

    // 4. Pointerdown (Alt+Click)
    act(() => {
      dispatchAltKeyDown();
      vi.advanceTimersByTime(1000);
      window.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    await assertNotActivatedAfterWait();

    // 5. Window blur (Alt+Tab)
    act(() => {
      dispatchAltKeyDown();
      vi.advanceTimersByTime(1000);
      window.dispatchEvent(new Event("blur"));
    });
    await assertNotActivatedAfterWait();

    // 6. Document visibilitychange -> hidden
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

  it("locks underlying UI with inert + event shield and cleanly reverts on Escape", async () => {
    const onBtn = vi.fn();
    const onCmdK = vi.fn();
    const host = createTestHost(onBtn, onCmdK);
    host.button.focus();
    expect(document.activeElement).toBe(host.button);

    render(<GravityEasterEggController />);

    // Activate via 3000ms Alt hold
    await act(async () => {
      dispatchAltKeyDown();
      vi.advanceTimersByTime(3000);
    });
    await act(async () => {
      await vi.dynamicImportSettled();
    });

    const portal = document.querySelector('[data-gravity-portal="true"]');
    expect(portal).toBeInTheDocument();

    // Original UI is hidden & inert; sibling portals are inert; overlay is focused
    expect(host.root.inert).toBe(true);
    expect(host.externalPortal.inert).toBe(true);
    expect(host.button.style.visibility).toBe("hidden");
    expect(document.activeElement).toBe(portal);
    expect(window.requestAnimationFrame).toHaveBeenCalled();

    // Underlying button clicks and Cmd+K shortcut must be blocked while active
    act(() => {
      fireEvent.click(host.button);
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

    // Escape reverts cleanly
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

    // Can re-trigger a second time via another 3000ms Alt hold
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

    // Advance rAF frames (~5 seconds at 60Hz) until bodies settle and sleep
    let now = performance.now();
    for (let frame = 0; frame < 320; frame += 1) {
      if (rafQueue.size === 0) break;
      const callbacks = Array.from(rafQueue.entries());
      rafQueue.clear();
      now += 16.666;
      for (const [, cb] of callbacks) {
        cb(now);
      }
    }

    // Once allSleeping() === true, rAF stops scheduling new frames (0% idle CPU)
    expect(rafQueue.size).toBe(0);
    expect(host.button.style.visibility).toBe("hidden");

    host.cleanup();
  });
});
