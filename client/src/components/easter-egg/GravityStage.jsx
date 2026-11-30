import * as React from "react";
import { createPortal } from "react-dom";
import { collectGravityElements } from "../../lib/gravity/domCollector.js";
import { createPhysicsWorld } from "../../lib/gravity/physicsEngine.js";

const RESIZE_DEBOUNCE_MS = 120;
const THROW_SAMPLE_WINDOW_MS = 90;
const MIN_THROW_DT_SEC = 0.008;

const PASSIVE_FALSE_EVENTS = new Set(["wheel", "touchstart"]);
const SHIELD_EVENTS = [
  "pointerdown",
  "mousedown",
  "mouseup",
  "click",
  "dblclick",
  "auxclick",
  "contextmenu",
  "wheel",
  "touchstart",
  "keydown",
  "keypress",
  "keyup",
];

const STAGE_STYLES = `
[data-gravity-body="true"] {
  pointer-events: auto !important;
  cursor: grab;
  touch-action: none;
  user-select: none;
  -webkit-user-drag: none;
}
[data-gravity-body="true"] * {
  pointer-events: none !important;
  user-select: none !important;
}
[data-gravity-portal="true"].is-grabbing,
[data-gravity-portal="true"].is-grabbing [data-gravity-body="true"] {
  cursor: grabbing !important;
}
`;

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

function computeThrowVelocity(samples, now) {
  if (!samples || samples.length < 2) {
    return { vx: 0, vy: 0 };
  }

  const cutoff = now - THROW_SAMPLE_WINDOW_MS;
  let oldest = samples[samples.length - 1];
  for (let i = 0; i < samples.length; i += 1) {
    if (samples[i].t >= cutoff) {
      oldest = samples[i];
      break;
    }
  }
  const latest = samples[samples.length - 1];
  const dt = (latest.t - oldest.t) / 1000;
  if (dt < MIN_THROW_DT_SEC) {
    return { vx: 0, vy: 0 };
  }

  return {
    vx: (latest.x - oldest.x) / dt,
    vy: (latest.y - oldest.y) / dt,
  };
}

export default function GravityStage({ onExit, reduceMotion = false }) {
  const overlayRef = React.useRef(null);
  const stageRef = React.useRef(null);
  const onExitRef = React.useRef(onExit);
  onExitRef.current = onExit;

  React.useEffect(() => {
    const overlayEl = overlayRef.current;
    const stageEl = stageRef.current;
    if (!overlayEl || !stageEl || typeof window === "undefined") {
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

      // Allow pointerdown to reach overlayEl for grip-and-throw on fallen clones
      if (
        event.type === "pointerdown" &&
        event.target instanceof Node &&
        overlayEl.contains(event.target)
      ) {
        event.preventDefault();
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
      stageEl.appendChild(fragment);
    }

    const world = createPhysicsWorld({
      width: window.innerWidth,
      height: window.innerHeight,
    });

    const entryById = new Map();
    const entries = items.map((item) => {
      const body = world.addBody({
        id: item.id,
        x: item.initialX,
        y: item.initialY,
        w: item.rect.width,
        h: item.rect.height,
        vx: 0,
        vy: 0,
        omega: 0,
        isRound: item.isRound,
        borderRadius: item.borderRadius,
        restitution: reduceMotion ? 0.08 : undefined,
      });

      const entry = {
        body,
        item,
        settledWritten: false,
      };
      entryById.set(item.id, entry);
      return entry;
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

    const wakeAllEntries = () => {
      world.wakeAll();
      for (let i = 0; i < entries.length; i += 1) {
        entries[i].settledWritten = false;
        entries[i].item.clone.style.willChange = "transform";
      }
      startLoop();
    };

    // Grip & Throw Pointer Interaction
    let dragState = null;

    const endDrag = (shouldThrow) => {
      if (!dragState) return;
      const { pointerId, entry, samples } = dragState;
      dragState = null;

      overlayEl.classList.remove("is-grabbing");
      if (entry?.item?.clone) {
        entry.item.clone.style.zIndex = "";
      }

      try {
        overlayEl.releasePointerCapture?.(pointerId);
      } catch {
        // ignore if pointer capture already released
      }

      const { vx, vy } = shouldThrow
        ? computeThrowVelocity(samples, performance.now())
        : { vx: 0, vy: 0 };

      world.releaseGrab(vx, vy);
      wakeAllEntries();
    };

    const handlePointerDown = (event) => {
      if (disposed || dragState) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;

      const targetClone =
        event.target instanceof Element
          ? event.target.closest?.('[data-gravity-body="true"]')
          : null;
      const gravityId = targetClone?.getAttribute("data-gravity-id");
      const entry = gravityId ? entryById.get(gravityId) : null;
      const hitBody = entry?.body ?? world.findBodyAt(event.clientX, event.clientY);

      if (!hitBody) return;

      const hitEntry = entry ?? entryById.get(hitBody.id);
      const started = world.startGrab(hitBody, event.clientX, event.clientY);
      if (!started) return;

      event.preventDefault();
      overlayEl.classList.add("is-grabbing");
      if (hitEntry?.item?.clone) {
        hitEntry.item.clone.style.zIndex = "20";
      }

      try {
        overlayEl.setPointerCapture?.(event.pointerId);
      } catch {
        // ignore in synthetic/jsdom environments
      }

      dragState = {
        pointerId: event.pointerId,
        entry: hitEntry,
        samples: [{ x: event.clientX, y: event.clientY, t: performance.now() }],
      };

      wakeAllEntries();
    };

    const handlePointerMove = (event) => {
      if (!dragState || event.pointerId !== dragState.pointerId) return;
      event.preventDefault();

      world.updateGrab(event.clientX, event.clientY);

      const now = performance.now();
      dragState.samples.push({ x: event.clientX, y: event.clientY, t: now });
      if (dragState.samples.length > 8) {
        dragState.samples.shift();
      }
    };

    const handlePointerUp = (event) => {
      if (!dragState || event.pointerId !== dragState.pointerId) return;
      event.preventDefault();
      endDrag(true);
    };

    const handlePointerCancel = (event) => {
      if (!dragState || event.pointerId !== dragState.pointerId) return;
      endDrag(false);
    };

    overlayEl.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);

    const handleResize = () => {
      if (resizeTimer !== null) {
        window.clearTimeout(resizeTimer);
      }
      resizeTimer = window.setTimeout(() => {
        resizeTimer = null;
        if (disposed) return;

        world.setBounds(window.innerWidth, window.innerHeight);
        wakeAllEntries();
      }, RESIZE_DEBOUNCE_MS);
    };

    window.addEventListener("resize", handleResize);
    startLoop();

    return () => {
      disposed = true;
      endDrag(false);

      if (rafId !== null) {
        window.cancelAnimationFrame?.(rafId);
        rafId = null;
      }
      if (resizeTimer !== null) {
        window.clearTimeout(resizeTimer);
        resizeTimer = null;
      }

      overlayEl.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
      window.removeEventListener("resize", handleResize);

      for (let i = 0; i < SHIELD_EVENTS.length; i += 1) {
        const type = SHIELD_EVENTS[i];
        const options = PASSIVE_FALSE_EVENTS.has(type)
          ? { capture: true, passive: false }
          : { capture: true };
        window.removeEventListener(type, handleShieldEvent, options);
      }

      world.destroy();
      stageEl.replaceChildren?.();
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
    >
      <style>{STAGE_STYLES}</style>
      <div ref={stageRef} className="absolute inset-0" />
    </div>,
    document.body,
  );
}
