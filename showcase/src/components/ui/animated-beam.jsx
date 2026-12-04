import * as React from "react";
import { m } from "framer-motion";
import { cn } from "../../lib/utils.js";
import {
  BEAM_EASE,
  ZERO_DURATION,
  useObservedElementResize,
  useSafeReducedMotion,
} from "../../lib/motion.js";

const GRADIENT_INITIAL = { x1: "0%", x2: "0%", y1: "0%", y2: "0%" };
const GRADIENT_STATIC = { x1: "0%", x2: "0%", y1: "0%", y2: "0%" };
const GRADIENT_FORWARD = {
  x1: ["10%", "110%"],
  x2: ["0%", "100%"],
  y1: ["0%", "0%"],
  y2: ["0%", "0%"],
};
const GRADIENT_REVERSE = {
  x1: ["90%", "-10%"],
  x2: ["100%", "0%"],
  y1: ["0%", "0%"],
  y2: ["0%", "0%"],
};

/**
 * Magic UI-inspired AnimatedBeam: connects two DOM refs inside a shared container
 * with a curved SVG path and a traveling light pulse gated on visibility.
 */
export const AnimatedBeam = React.memo(function AnimatedBeam({
  containerRef,
  fromRef,
  toRef,
  curvature = 0,
  reverse = false,
  duration = 3.2,
  delay = 0,
  pathColor = "#d2e3fc",
  pathWidth = 2,
  gradientStartColor = "#4285f4",
  gradientStopColor = "#8430ce",
  active = true,
  className,
}) {
  const prefersReducedMotion = useSafeReducedMotion();
  const id = React.useId();
  const [geometry, setGeometry] = React.useState({
    pathD: "",
    width: 0,
    height: 0,
  });

  const updatePath = React.useCallback(() => {
    const container = containerRef?.current;
    const fromEl = fromRef?.current;
    const toEl = toRef?.current;
    if (!container || !fromEl || !toEl) return;

    const containerRect = container.getBoundingClientRect();
    const fromRect = fromEl.getBoundingClientRect();
    const toRect = toEl.getBoundingClientRect();

    const width = containerRect.width || 600;
    const height = containerRect.height || 300;
    const startX = fromRect.left - containerRect.left + fromRect.width / 2;
    const startY = fromRect.top - containerRect.top + fromRect.height / 2;
    const endX = toRect.left - containerRect.left + toRect.width / 2;
    const endY = toRect.top - containerRect.top + toRect.height / 2;
    const midX = (startX + endX) / 2;
    const controlY = (startY + endY) / 2 - curvature;
    const pathD = `M ${startX},${startY} Q ${midX},${controlY} ${endX},${endY}`;

    setGeometry((prev) =>
      prev.pathD === pathD && prev.width === width && prev.height === height
        ? prev
        : { pathD, width, height },
    );
  }, [containerRef, fromRef, toRef, curvature]);

  useObservedElementResize(containerRef, updatePath);

  const shouldAnimate = active && !prefersReducedMotion;
  const gradientTransition = React.useMemo(
    () =>
      shouldAnimate
        ? {
            delay,
            duration,
            ease: BEAM_EASE,
            repeat: Infinity,
            repeatDelay: 0.4,
          }
        : ZERO_DURATION,
    [shouldAnimate, delay, duration],
  );

  if (!geometry.pathD) return null;

  return (
    <svg
      fill="none"
      width={geometry.width}
      height={geometry.height}
      viewBox={`0 0 ${geometry.width} ${geometry.height}`}
      className={cn(
        "pointer-events-none absolute left-0 top-0 stroke-2",
        className,
      )}
      aria-hidden="true"
    >
      <path
        d={geometry.pathD}
        stroke={pathColor}
        strokeWidth={pathWidth}
        strokeOpacity="0.65"
        strokeLinecap="round"
      />
      {shouldAnimate && (
        <path
          d={geometry.pathD}
          stroke={`url(#beam-grad-${id})`}
          strokeWidth={pathWidth + 0.5}
          strokeLinecap="round"
        />
      )}
      <defs>
        <m.linearGradient
          id={`beam-grad-${id}`}
          gradientUnits="userSpaceOnUse"
          initial={GRADIENT_INITIAL}
          animate={
            shouldAnimate
              ? reverse
                ? GRADIENT_REVERSE
                : GRADIENT_FORWARD
              : GRADIENT_STATIC
          }
          transition={gradientTransition}
        >
          <stop stopColor={gradientStartColor} stopOpacity="0" />
          <stop stopColor={gradientStartColor} />
          <stop offset="50%" stopColor={gradientStopColor} />
          <stop offset="100%" stopColor={gradientStopColor} stopOpacity="0" />
        </m.linearGradient>
      </defs>
    </svg>
  );
});
