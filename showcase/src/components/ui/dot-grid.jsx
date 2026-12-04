import * as React from "react";
import {
  AnimatePresence,
  m,
  useMotionTemplate,
  useMotionValue,
} from "framer-motion";
import { cn } from "../../lib/utils.js";
import { EASE_OUT_EXPO, useSafeReducedMotion } from "../../lib/motion.js";

const RIPPLE_DURATION_MS = 720;
const RIPPLE_INITIAL = { scale: 0.14, opacity: 0.7 };
const RIPPLE_ANIMATE = { scale: 1.9, opacity: 0 };
const RIPPLE_EXIT = { opacity: 0 };
const RIPPLE_TRANSITION = {
  duration: RIPPLE_DURATION_MS / 1000,
  ease: EASE_OUT_EXPO,
};

const BASE_DOT_STYLE = {
  backgroundImage:
    "radial-gradient(circle, #c2d4f0 1.25px, transparent 1.25px)",
  backgroundSize: "24px 24px",
};

const RIPPLE_GRADIENT =
  "radial-gradient(circle, transparent 38%, rgba(66, 133, 244, 0.22) 56%, rgba(26, 115, 232, 0.1) 68%, transparent 76%)";

/**
 * Full-page interactive DotGrid layer with pointer highlight and lightweight
 * GPU-composited click ripples. Renders dot layers at z-[1] without isolating
 * child stacking contexts so section AuroraBackgrounds (z-0) and foreground
 * content (z-10) interleave cleanly.
 */
export const DotGrid = React.memo(function DotGrid({ className, children }) {
  const prefersReducedMotion = useSafeReducedMotion();
  const mouseX = useMotionValue(-400);
  const mouseY = useMotionValue(-400);
  const [ripples, setRipples] = React.useState([]);
  const timersRef = React.useRef(new Set());

  React.useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((id) => clearTimeout(id));
      timers.clear();
    };
  }, []);

  const handleMouseMove = React.useCallback(
    (e) => {
      const rect = e.currentTarget.getBoundingClientRect();
      mouseX.set(e.clientX - rect.left);
      mouseY.set(e.clientY - rect.top);
    },
    [mouseX, mouseY],
  );

  const handlePointerDown = React.useCallback(
    (e) => {
      if (prefersReducedMotion) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const x = Number.isFinite(e.clientX)
        ? e.clientX - rect.left
        : rect.width / 2;
      const y = Number.isFinite(e.clientY)
        ? e.clientY - rect.top
        : rect.height / 2;
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      setRipples((prev) => [...prev.slice(-1), { id, x, y }]);

      const timerId = setTimeout(() => {
        timersRef.current.delete(timerId);
        setRipples((prev) => prev.filter((item) => item.id !== id));
      }, RIPPLE_DURATION_MS);
      timersRef.current.add(timerId);
    },
    [prefersReducedMotion],
  );

  const maskImage = useMotionTemplate`radial-gradient(260px circle at ${mouseX}px ${mouseY}px, black 0%, transparent 100%)`;
  const highlightStyle = React.useMemo(
    () => ({
      backgroundImage:
        "radial-gradient(circle, #4285f4 1.5px, transparent 1.5px)",
      backgroundSize: "24px 24px",
      WebkitMaskImage: maskImage,
      maskImage,
    }),
    [maskImage],
  );

  return (
    <div
      data-testid="dot-grid"
      onMouseMove={handleMouseMove}
      onPointerDown={handlePointerDown}
      className={cn("relative w-full overflow-x-clip", className)}
    >
      {/* Base subtle dot grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1] opacity-55"
        style={BASE_DOT_STYLE}
      />

      {/* Interactive Google-blue highlighted dot grid near pointer */}
      <m.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1] opacity-90"
        style={highlightStyle}
      />

      {/* Lightweight GPU-composited click ripples */}
      <AnimatePresence>
        {ripples.map((ripple) => (
          <m.div
            key={ripple.id}
            data-testid="dot-grid-ripple"
            aria-hidden="true"
            initial={RIPPLE_INITIAL}
            animate={RIPPLE_ANIMATE}
            exit={RIPPLE_EXIT}
            transition={RIPPLE_TRANSITION}
            style={{
              left: ripple.x - 140,
              top: ripple.y - 140,
              background: RIPPLE_GRADIENT,
            }}
            className="pointer-events-none absolute z-[1] w-[280px] h-[280px] rounded-full border border-google-blue/20"
          />
        ))}
      </AnimatePresence>

      <div className="relative">{children}</div>
    </div>
  );
});
