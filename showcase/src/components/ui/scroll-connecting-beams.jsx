import * as React from "react";
import { m } from "framer-motion";
import { cn } from "../../lib/utils.js";
import {
  BEAM_EASE,
  EASE_OUT_EXPO,
  ZERO_DURATION,
  useObservedElementResize,
  useSafeReducedMotion,
} from "../../lib/motion.js";

const GRADIENT_INITIAL = { x1: "0%", x2: "0%", y1: "0%", y2: "0%" };
const GRADIENT_ACTIVE = {
  x1: ["5%", "105%"],
  x2: ["-10%", "90%"],
  y1: ["0%", "0%"],
  y2: ["0%", "0%"],
};
const PULSE_INITIAL = { opacity: 0 };
const PULSE_VISIBLE = { opacity: 1 };
const PATH_ACTIVE = { pathLength: 1 };
const PATH_HIDDEN = { pathLength: 0 };

function geometriesEqual(a, b) {
  if (a.width !== b.width || a.height !== b.height) return false;
  if (a.paths.length !== b.paths.length) return false;
  for (let i = 0; i < a.paths.length; i += 1) {
    if (a.paths[i].d !== b.paths[i].d) return false;
  }
  return true;
}

/**
 * Scroll-triggered animated SVG Bezier connectors combining one-shot staggered
 * pathLength drawing after Stage 1 icon settlement with visibility-gated light pulses.
 */
export const ScrollConnectingBeams = React.memo(function ScrollConnectingBeams({
  containerRef,
  fromRef,
  targets = [],
  activeIndex = null,
  settled = false,
  visible = true,
  className,
}) {
  const prefersReducedMotion = useSafeReducedMotion();
  const baseId = React.useId();
  const hasTriggered = prefersReducedMotion || settled;
  const shouldPulse = !prefersReducedMotion && hasTriggered && visible;

  const [geometry, setGeometry] = React.useState({
    width: 0,
    height: 0,
    paths: [],
  });

  const updatePaths = React.useCallback(() => {
    const container = containerRef?.current;
    const fromEl = fromRef?.current;
    if (!container || !fromEl) return;

    const cRect = container.getBoundingClientRect();
    const fRect = fromEl.getBoundingClientRect();
    const width = Math.max(1, cRect.width || 800);
    const height = Math.max(1, cRect.height || 420);

    const cx = fRect.left - cRect.left + fRect.width / 2;
    const cy = fRect.top - cRect.top + fRect.height / 2;
    const ringRadius = Math.max(24, (fRect.width || 128) / 2);

    const nextPaths = [];
    for (let idx = 0; idx < targets.length; idx += 1) {
      const target = targets[idx];
      const toEl = target.ref?.current;
      if (!toEl) continue;

      const tRect = toEl.getBoundingClientRect();
      const isStackedBelow =
        tRect.top - fRect.bottom > 24 &&
        Math.abs(tRect.left - fRect.left) < 120;

      const endX = isStackedBelow
        ? tRect.left - cRect.left + tRect.width / 2
        : tRect.left - cRect.left;
      const endY = isStackedBelow
        ? tRect.top - cRect.top
        : tRect.top - cRect.top + tRect.height / 2;

      const dx = endX - cx;
      const dy = endY - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const theta = Math.atan2(dy, dx);

      const startX = cx + Math.cos(theta) * ringRadius;
      const startY = cy + Math.sin(theta) * ringRadius;

      const radialLead = Math.min(84, dist * 0.28);
      const cp1X = startX + Math.cos(theta) * radialLead;
      const cp1Y = startY + Math.sin(theta) * radialLead;

      const cp2X = isStackedBelow
        ? endX
        : endX - Math.max(52, Math.abs(endX - startX) * 0.42);
      const cp2Y = isStackedBelow
        ? endY - Math.max(32, Math.abs(endY - startY) * 0.42)
        : endY;

      nextPaths.push({
        id: target.id || String(idx),
        d: `M ${startX},${startY} C ${cp1X},${cp1Y} ${cp2X},${cp2Y} ${endX},${endY}`,
        color: target.color || "#4285f4",
        stopColor: target.stopColor || "#8430ce",
      });
    }

    const nextGeometry = { width, height, paths: nextPaths };
    setGeometry((prev) => (geometriesEqual(prev, nextGeometry) ? prev : nextGeometry));
  }, [containerRef, fromRef, targets]);

  useObservedElementResize(containerRef, updatePaths);

  if (!geometry.paths.length) return null;

  return (
    <svg
      data-testid="scroll-connecting-beams"
      fill="none"
      width={geometry.width}
      height={geometry.height}
      viewBox={`0 0 ${geometry.width} ${geometry.height}`}
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 z-0 overflow-visible",
        className,
      )}
    >
      <defs>
        {geometry.paths.map((item, idx) => (
          <m.linearGradient
            key={`grad-${item.id}`}
            id={`hub-beam-${baseId}-${idx}`}
            gradientUnits="userSpaceOnUse"
            initial={GRADIENT_INITIAL}
            animate={shouldPulse ? GRADIENT_ACTIVE : GRADIENT_INITIAL}
            transition={
              shouldPulse
                ? {
                    delay: 0.45 + idx * 0.3,
                    duration: 2.8,
                    ease: BEAM_EASE,
                    repeat: Infinity,
                    repeatDelay: 0.5,
                  }
                : ZERO_DURATION
            }
          >
            <stop stopColor={item.color} stopOpacity="0" />
            <stop offset="45%" stopColor={item.color} stopOpacity="0.95" />
            <stop offset="100%" stopColor={item.stopColor} stopOpacity="0" />
          </m.linearGradient>
        ))}
      </defs>

      {geometry.paths.map((item, idx) => {
        const isHighlighted = activeIndex === idx;
        return (
          <g key={item.id}>
            <path
              d={item.d}
              stroke="#d5e1f5"
              strokeWidth={isHighlighted ? 2 : 1.5}
              strokeDasharray="4 6"
              strokeOpacity={isHighlighted ? 0.95 : 0.65}
            />

            <m.path
              d={item.d}
              stroke={item.color}
              strokeWidth={isHighlighted ? 2.5 : 1.75}
              strokeOpacity={isHighlighted ? 0.9 : 0.48}
              strokeLinecap="butt"
              initial={prefersReducedMotion ? PATH_ACTIVE : PATH_HIDDEN}
              animate={hasTriggered ? PATH_ACTIVE : PATH_HIDDEN}
              transition={
                prefersReducedMotion
                  ? ZERO_DURATION
                  : {
                      duration: 0.36,
                      delay: idx * 0.045,
                      ease: EASE_OUT_EXPO,
                    }
              }
            />

            {shouldPulse && (
              <m.path
                d={item.d}
                stroke={`url(#hub-beam-${baseId}-${idx})`}
                strokeWidth={isHighlighted ? 3 : 2.25}
                strokeLinecap="butt"
                initial={PULSE_INITIAL}
                animate={PULSE_VISIBLE}
                transition={{ delay: 0.18 + idx * 0.04, duration: 0.22 }}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
});
