import * as React from "react";
import { createPortal } from "react-dom";
import { collectGravityElements } from "../../lib/gravity/domCollector.js";
import { createPhysicsWorld } from "../../lib/gravity/physicsEngine.js";

const RESIZE_DEBOUNCE_MS = 120;
const INITIAL_JITTER_VX = 28;
const INITIAL_JITTER_OMEGA = 0.12;

const PASSIVE_FALSE_EVENTS = new Set(["wheel", "touchstart"]);
const SHIELD_EVENTS = [
  "pointerdown",
  "mousedown",
  "mouseup",
  "click",
  "dblclick",
  "contextmenu",
  "wheel",
  "touchstart",
  "keydown",
  "keypress",
  "keyup",
];

function applyInertToSiblings(portalEl) {
  const restored = [];
  const targets = new Set();

  const rootEl = document.getElementById("root");
  if (rootEl && rootEl !== portalEl && !rootEl.contains(portalEl)) {
    targets.add(rootEl);
  }

  const bodyChildren = document.body.children;
  for (let i = 0; i < bodyChildren.length; i += 1) {
    const child = bodyChildren[i];
    if (child === portalEl || child.contains(portalEl)) continue;
    targets.add(child);
  }

  for (const el of targets) {
    restored.push({ el, prevInert: Boolean(el.inert) });
    el.inert = true;
  }

  return () => {
    for (let i = 0; i < restored.length; i += 1) {
      const { el, prevInert } = restored[i];
      if (el.isConnected) {
        el.inert = prevInert;
      }
    }
  };
}

export default function GravityStage({ onExit, reduceMotion = false }) {
  const overlayRef = React.useRef(null);
  const onExitRef = React.useRef(onExit);
  onExitRef.current = onExit;

  React.useEffect(() => {
    const overlayEl = overlayRef.current;
    if (!overlayEl || typeof window === "undefined") {
      return undefined;
    }

    let disposed = false;
    let rafId = null;
    let resizeTimer = null;

    const previousActiveElement = document.activeElement;
    const restoreInert = applyInertToSiblings(overlayEl);

    try {
      overlayEl.focus({ preventScroll: true });
    } catch {
      // ignore focus failures in non-browser test environments
    }

    const handleShieldEvent = (event) => {
      if (event.type === "keydown" && event.key === "Escape" && !event.repeat) {
        event.preventDefault();
        event.stopImmediatePropagation?.();
        event.stopPropagation();
        onExitRef.current?.();
        return;
      }

      event.preventDefault();
      event.stopImmediatePropagation?.();
      event.stopPropagation();
    };

    for (let i = 0; i < SHIELD_EVENTS.length; i += 1) {
      const type = SHIELD_EVENTS[i];
      const options = PASSIVE_FALSE_EVENTS.has(type)
        ? { capture: true, passive: false }
        : { capture: true };
      window.addEventListener(type, handleShieldEvent, options);
    }

    const rootEl = document.getElementById("root") || document.body;
    const { items, fragment, restore } = collectGravityElements({
      root: rootEl,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    });

    if (fragment && items.length > 0) {
      overlayEl.appendChild(fragment);
    }

    const world = createPhysicsWorld({
      width: window.innerWidth,
      height: window.innerHeight,
    });

    const entries = items.map((item) => {
      const vx = reduceMotion
        ? 0
        : (Math.random() * 2 - 1) * INITIAL_JITTER_VX;
      const omega = reduceMotion
        ? 0
        : (Math.random() * 2 - 1) * INITIAL_JITTER_OMEGA;

      const body = world.addBody({
        x: item.initialX,
        y: item.initialY,
        w: item.rect.width,
        h: item.rect.height,
        vx,
        vy: 0,
        omega,
        isRound: item.isRound,
      });

      return {
        body,
        item,
        settledWritten: false,
      };
    });

    const renderPositions = () => {
      for (let i = 0; i < entries.length; i += 1) {
        const entry = entries[i];
        const { body, item, settledWritten } = entry;
        if (body.sleeping && settledWritten) continue;

        const dx = body.x - item.initialX;
        const dy = body.y - item.initialY;
        item.clone.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) rotate(${body.angle.toFixed(4)}rad)`;
        entry.settledWritten = body.sleeping;
      }
    };

    let lastTime = performance.now();

    const tick = (now) => {
      rafId = null;
      if (disposed) return;

      const dt = Math.max(0, (now - lastTime) / 1000);
      lastTime = now;

      world.step(dt);
      renderPositions();

      if (world.allSleeping()) {
        for (let i = 0; i < entries.length; i += 1) {
          entries[i].item.clone.style.willChange = "auto";
        }
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (disposed || rafId !== null || entries.length === 0) return;
      lastTime = performance.now();
      rafId = window.requestAnimationFrame(tick);
    };

    const handleResize = () => {
      if (resizeTimer !== null) {
        window.clearTimeout(resizeTimer);
      }
      resizeTimer = window.setTimeout(() => {
        resizeTimer = null;
        if (disposed) return;

        world.setBounds(window.innerWidth, window.innerHeight);
        world.wakeAll();
        for (let i = 0; i < entries.length; i += 1) {
          entries[i].settledWritten = false;
          entries[i].item.clone.style.willChange = "transform";
        }
        startLoop();
      }, RESIZE_DEBOUNCE_MS);
    };

    window.addEventListener("resize", handleResize);
    startLoop();

    return () => {
      disposed = true;
      if (rafId !== null) {
        window.cancelAnimationFrame?.(rafId);
        rafId = null;
      }
      if (resizeTimer !== null) {
        window.clearTimeout(resizeTimer);
        resizeTimer = null;
      }

      window.removeEventListener("resize", handleResize);
      for (let i = 0; i < SHIELD_EVENTS.length; i += 1) {
        const type = SHIELD_EVENTS[i];
        const options = PASSIVE_FALSE_EVENTS.has(type)
          ? { capture: true, passive: false }
          : { capture: true };
        window.removeEventListener(type, handleShieldEvent, options);
      }

      overlayEl.replaceChildren?.();
      restore();
      restoreInert();

      if (
        previousActiveElement &&
        previousActiveElement.isConnected &&
        typeof previousActiveElement.focus === "function"
      ) {
        try {
          previousActiveElement.focus({ preventScroll: true });
        } catch {
          // ignore focus restore failures
        }
      }
    };
  }, [reduceMotion]);

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      ref={overlayRef}
      data-gravity-portal="true"
      role="presentation"
      tabIndex={-1}
      className="fixed inset-0 z-[70] pointer-events-auto select-none overflow-hidden outline-none"
      style={{ WebkitAppRegion: "no-drag" }}
    />,
    document.body,
  );
}
