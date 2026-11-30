import * as React from "react";
import { createPortal } from "react-dom";
import { collectGravityElements } from "../../lib/gravity/domCollector.js";
import { createPhysicsWorld } from "../../lib/gravity/physicsEngine.js";

const RESIZE_DEBOUNCE_MS = 120;
const THROW_SAMPLE_WINDOW_MS = 90;
const MIN_THROW_DT_SEC = 0.008;

const REVERT_DURATION_MS = 1100;
const REVERT_MAX_STAGGER_MS = 320;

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
[data-gravity-portal="true"].is-reverting [data-gravity-body="true"] {
  pointer-events: none !important;
  cursor: default !important;
}
`;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function normalizeAngle(angle) {
  const twoPi = Math.PI * 2;
  let wrapped = (angle + Math.PI) % twoPi;
  if (wrapped < 0) wrapped += twoPi;
  return wrapped - Math.PI;
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2;
}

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

export default function GravityStage({
  onReady,
  onExit,
  reduceMotion = false,
}) {
  const overlayRef = React.useRef(null);
  const stageRef = React.useRef(null);
  const onReadyRef = React.useRef(onReady);
  const onExitRef = React.useRef(onExit);
  onReadyRef.current = onReady;
  onExitRef.current = onExit;

  React.useEffect(() => {
    const overlayEl = overlayRef.current;
    const stageEl = stageRef.current;
    if (!overlayEl || !stageEl || typeof window === "undefined") {
      return undefined;
    }
    onReadyRef.current?.();

    let disposed = false;
    let mode = "falling"; // "falling" | "reverting"
    let rafId = null;
    let resizeTimer = null;
    let didResize = false;

    const previousActiveElement = document.activeElement;
    const restoreInert = applyInertToSiblings(overlayEl);

    try {
      overlayEl.focus({ preventScroll: true });
    } catch {
      // ignore focus failures in non-browser test environments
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

    const tickPhysics = (now) => {
      rafId = null;
      if (disposed || mode !== "falling") return;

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

      rafId = window.requestAnimationFrame(tickPhysics);
    };

    const startPhysicsLoop = () => {
      if (disposed || mode !== "falling" || rafId !== null || entries.length === 0) {
        return;
      }
      lastTime = performance.now();
      rafId = window.requestAnimationFrame(tickPhysics);
    };

    const wakeAllEntries = () => {
      if (mode !== "falling") return;
      world.wakeAll();
      for (let i = 0; i < entries.length; i += 1) {
        entries[i].settledWritten = false;
        entries[i].item.clone.style.willChange = "transform";
      }
      startPhysicsLoop();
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
      if (mode === "falling") {
        wakeAllEntries();
      }
    };

    const startRevertAnimation = () => {
      if (disposed) return;

      // Second Escape press mid-revert snaps immediately back to app
      if (mode === "reverting") {
        onExitRef.current?.();
        return;
      }

      mode = "reverting";
      endDrag(false);

      if (rafId !== null) {
        window.cancelAnimationFrame?.(rafId);
        rafId = null;
      }
      if (resizeTimer !== null) {
        window.clearTimeout(resizeTimer);
        resizeTimer = null;
      }

      if (reduceMotion || entries.length === 0) {
        onExitRef.current?.();
        return;
      }

      overlayEl.classList.add("is-reverting");

      // Batched read of current original rects only if viewport changed while fallen
      const targetOffsets = new Array(entries.length);
      if (didResize) {
        for (let i = 0; i < entries.length; i += 1) {
          const { item } = entries[i];
          const rect = item.el.isConnected
            ? item.el.getBoundingClientRect()
            : item.rect;
          targetOffsets[i] = {
            dx: rect.left + rect.width * 0.5 - item.initialX,
            dy: rect.top + rect.height * 0.5 - item.initialY,
          };
        }
      } else {
        for (let i = 0; i < entries.length; i += 1) {
          targetOffsets[i] = { dx: 0, dy: 0 };
        }
      }

      const count = entries.length;
      const revertStates = new Array(count);
      const vh = Math.max(1, window.innerHeight || 800);

      for (let i = 0; i < count; i += 1) {
        const { body, item } = entries[i];
        item.clone.style.willChange = "transform";
        const delay =
          count <= 1
            ? 0
            : clamp(item.initialY / vh, 0, 1) * REVERT_MAX_STAGGER_MS;

        revertStates[i] = {
          clone: item.clone,
          startDx: body.x - item.initialX,
          startDy: body.y - item.initialY,
          startAngle: normalizeAngle(body.angle),
          targetDx: targetOffsets[i].dx,
          targetDy: targetOffsets[i].dy,
          delay,
        };
      }

      const startTime = performance.now();

      const tickRevert = (now) => {
        rafId = null;
        if (disposed || mode !== "reverting") return;

        const elapsed = Math.max(0, now - startTime);
        let allDone = true;

        for (let i = 0; i < revertStates.length; i += 1) {
          const s = revertStates[i];
          const localElapsed = elapsed - s.delay;
          if (localElapsed <= 0) {
            allDone = false;
            continue;
          }

          const rawT = clamp(localElapsed / REVERT_DURATION_MS, 0, 1);
          if (rawT < 1) {
            allDone = false;
          }

          const eased = easeInOutCubic(rawT);
          const dx = s.startDx + (s.targetDx - s.startDx) * eased;
          const dy = s.startDy + (s.targetDy - s.startDy) * eased;
          const angle = s.startAngle * (1 - eased);

          s.clone.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) rotate(${angle.toFixed(4)}rad)`;
        }

        if (allDone) {
          onExitRef.current?.();
          return;
        }

        rafId = window.requestAnimationFrame(tickRevert);
      };

      rafId = window.requestAnimationFrame(tickRevert);
    };

    const handleShieldEvent = (event) => {
      if (event.type === "keydown" && event.key === "Escape" && !event.repeat) {
        event.preventDefault();
        event.stopImmediatePropagation?.();
        event.stopPropagation();
        startRevertAnimation();
        return;
      }

      // Allow pointerdown to reach overlayEl for grip-and-throw while falling
      if (
        mode === "falling" &&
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

    const handlePointerDown = (event) => {
      if (disposed || mode !== "falling" || dragState) return;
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
      if (mode !== "falling" || !dragState || event.pointerId !== dragState.pointerId) {
        return;
      }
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
      endDrag(mode === "falling");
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
      didResize = true;
      if (mode !== "falling") return;

      if (resizeTimer !== null) {
        window.clearTimeout(resizeTimer);
      }
      resizeTimer = window.setTimeout(() => {
        resizeTimer = null;
        if (disposed || mode !== "falling") return;

        world.setBounds(window.innerWidth, window.innerHeight);
        wakeAllEntries();
      }, RESIZE_DEBOUNCE_MS);
    };

    window.addEventListener("resize", handleResize);
    startPhysicsLoop();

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
