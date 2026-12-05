import * as React from "react";
import { m, useMotionTemplate, useMotionValue } from "framer-motion";
import { cn } from "../../lib/utils.js";
import { useSafeReducedMotion } from "../../lib/motion.js";

const GRID_GAP = 16;
const DOT_RADIUS = 1.1;
const HIGHLIGHT_RADIUS = 180;
const RIPPLE_DURATION_MS = 720;
const MAX_RIPPLE_RADIUS = 190;
const WAVE_WIDTH = 44;
const MAX_DISPLACEMENT = 4.5;
const CANVAS_PAD = MAX_RIPPLE_RADIUS + GRID_GAP;
const CANVAS_SIZE = CANVAS_PAD * 2 + GRID_GAP;

/**
 * Elements treated as foreground UI components rather than empty background.
 * Clicking inside any matching element suppresses the background dot ripple.
 */
const COMPONENT_SELECTOR = [
  "button",
  "a",
  "input",
  "select",
  "textarea",
  "label",
  "img",
  "svg",
  "code",
  "pre",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "ul",
  "ol",
  "li",
  "header",
  "footer",
  "nav",
  "[role='button']",
  "[role='link']",
  "[role='tab']",
  "[role='slider']",
  "[role='dialog']",
  "[data-testid='antigravity-icon-trigger']",
  "[data-testid='desktop-window-replica']",
  "[data-testid^='workflow-step-']",
  ".glass-panel",
  ".glass-dropdown",
  "[class*='bg-white']",
  "[class*='bg-card']",
  "[class*='border']",
].join(",");

const BASE_DOT_STYLE = {
  backgroundImage: `radial-gradient(circle, #c2d4f0 ${DOT_RADIUS}px, transparent ${DOT_RADIUS}px)`,
  backgroundSize: `${GRID_GAP}px ${GRID_GAP}px`,
};

const DotRippleCanvas = React.memo(function DotRippleCanvas({ ripple }) {
  const canvasRef = React.useRef(null);

  const originX = Math.floor((ripple.x - CANVAS_PAD) / GRID_GAP) * GRID_GAP;
  const originY = Math.floor((ripple.y - CANVAS_PAD) / GRID_GAP) * GRID_GAP;
  const localCenterX = ripple.x - originX;
  const localCenterY = ripple.y - originY;

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    let ctx = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) return undefined;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = CANVAS_SIZE * dpr;
    canvas.height = CANVAS_SIZE * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const gridCols = Math.floor(CANVAS_SIZE / GRID_GAP);
    const gridRows = Math.floor(CANVAS_SIZE / GRID_GAP);
    const startTime = performance.now();
    let rafId = 0;

    const renderFrame = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / RIPPLE_DURATION_MS);
      const eased = 1 - Math.pow(1 - progress, 3);
      const waveRadius = 12 + eased * (MAX_RIPPLE_RADIUS - 12);
      const fadeOut = 1 - Math.pow(progress, 1.8);

      ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

      const minR = Math.max(0, waveRadius - WAVE_WIDTH);
      const maxR = waveRadius + WAVE_WIDTH;
      const minR2 = minR * minR;
      const maxR2 = maxR * maxR;

      const colStart = Math.max(
        0,
        Math.floor((localCenterX - maxR) / GRID_GAP),
      );
      const colEnd = Math.min(
        gridCols - 1,
        Math.ceil((localCenterX + maxR) / GRID_GAP),
      );
      const rowStart = Math.max(
        0,
        Math.floor((localCenterY - maxR) / GRID_GAP),
      );
      const rowEnd = Math.min(
        gridRows - 1,
        Math.ceil((localCenterY + maxR) / GRID_GAP),
      );

      for (let row = rowStart; row <= rowEnd; row++) {
        const dotY = row * GRID_GAP + GRID_GAP / 2;
        const dy = dotY - localCenterY;
        const dy2 = dy * dy;

        for (let col = colStart; col <= colEnd; col++) {
          const dotX = col * GRID_GAP + GRID_GAP / 2;
          const dx = dotX - localCenterX;
          const dist2 = dx * dx + dy2;

          if (dist2 < minR2 || dist2 > maxR2 || dist2 === 0) continue;

          const dist = Math.sqrt(dist2);
          const waveFactor =
            0.5 *
            (1 + Math.cos((Math.PI * (dist - waveRadius)) / WAVE_WIDTH));
          const intensity = waveFactor * fadeOut;

          if (intensity < 0.03) continue;

          const push = (intensity * MAX_DISPLACEMENT) / dist;
          const drawX = dotX + dx * push;
          const drawY = dotY + dy * push;
          const drawR = DOT_RADIUS + intensity * 1.45;

          const alpha =
            intensity > 0.55
              ? (0.35 + intensity * 0.6).toFixed(2)
              : (0.2 + intensity * 0.65).toFixed(2);
          ctx.fillStyle =
            intensity > 0.55
              ? `rgba(26, 115, 232, ${alpha})`
              : `rgba(66, 133, 244, ${alpha})`;

          ctx.beginPath();
          ctx.arc(drawX, drawY, drawR, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (progress < 1) {
        rafId = window.requestAnimationFrame(renderFrame);
      } else {
        ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
      }
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [localCenterX, localCenterY]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="dot-grid-ripple"
      aria-hidden="true"
      style={{
        left: originX,
        top: originY,
        width: CANVAS_SIZE,
        height: CANVAS_SIZE,
      }}
      className="pointer-events-none absolute z-0"
    />
  );
});

/**
 * Full-page interactive DotGrid layer with a faded resting grid, a slight
 * pointer-centered dot span with radial fade-out, and lightweight ReactBits-inspired
 * dotted shockwave ripples. Renders dot layers at z-0 below foreground content (z-[1]).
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
      const targetEl =
        e.target instanceof Element ? e.target : e.target?.parentElement;
      if (!targetEl || targetEl.closest(COMPONENT_SELECTOR)) return;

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

  const maskImage = useMotionTemplate`radial-gradient(${HIGHLIGHT_RADIUS}px circle at ${mouseX}px ${mouseY}px, black 0%, transparent 100%)`;
  const highlightStyle = React.useMemo(
    () => ({
      backgroundImage:
        "radial-gradient(circle, #4285f4 1.35px, transparent 1.35px)",
      backgroundSize: `${GRID_GAP}px ${GRID_GAP}px`,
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
      {/* Faint resting dot grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 opacity-15"
        style={BASE_DOT_STYLE}
      />

      {/* Slight Google-blue dot span with radial fade-out around pointer */}
      <m.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 opacity-75"
        style={highlightStyle}
      />

      {/* ReactBits-inspired grid-aligned dotted shockwave ripples */}
      {ripples.map((ripple) => (
        <DotRippleCanvas key={ripple.id} ripple={ripple} />
      ))}

      <div className="relative z-[1]">{children}</div>
    </div>
  );
});
