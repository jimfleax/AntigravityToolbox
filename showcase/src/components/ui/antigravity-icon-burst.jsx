import * as React from "react";
import { m } from "framer-motion";
import { cn } from "../../lib/utils.js";
import { useSafeReducedMotion } from "../../lib/motion.js";

const BURST_DURATION_MS = 950;

/**
 * Exact color zones sampled from /icon-512x512.png with angular bias (radians)
 * so each gas puff exhales from its corresponding region of the emblem.
 */
const ICON_GAS_ZONES = [
  { rgb: "255, 179, 0", angle: -Math.PI * 0.56 },   // Top peak: warm amber-gold
  { rgb: "255, 59, 48", angle: -Math.PI * 0.34 },   // Upper-right: vivid coral-red
  { rgb: "132, 204, 22", angle: -Math.PI * 0.72 },  // Upper-left: lime-green
  { rgb: "16, 185, 129", angle: Math.PI * 0.92 },   // Mid-left: emerald-teal
  { rgb: "147, 51, 234", angle: -Math.PI * 0.14 },  // Mid-right: magenta-violet
  { rgb: "26, 115, 232", angle: Math.PI * 0.72 },   // Lower-left leg: electric blue
  { rgb: "34, 211, 238", angle: Math.PI * 0.18 },   // Lower-right arc: bright sky cyan
];

function getSizeMetrics(size) {
  const clamped = Math.max(20, size || 56);
  const ratio = clamped / 112;
  return {
    canvasSize: Math.round(Math.max(136, clamped * 3.1)),
    particleCount: Math.round(12 + Math.min(1, clamped / 152) * 14),
    baseRadius: Math.max(5, clamped * 0.16),
    radiusSpread: Math.max(4, clamped * 0.12),
    growthRate: Math.max(0.24, 0.52 * ratio),
    baseSpeed: Math.max(0.55, 1.15 * Math.pow(ratio, 0.72)),
    buoyancy: Math.max(0.012, 0.024 * ratio),
    spawnRadius: clamped * 0.22,
  };
}

const GasBurstCanvas = React.memo(function GasBurstCanvas({
  burstId,
  metrics,
}) {
  const canvasRef = React.useRef(null);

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

    const {
      canvasSize,
      particleCount,
      baseRadius,
      radiusSpread,
      growthRate,
      baseSpeed,
      buoyancy,
      spawnRadius,
    } = metrics;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = canvasSize * dpr;
    canvas.height = canvasSize * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const center = canvasSize / 2;
    const particles = Array.from({ length: particleCount }, (_, idx) => {
      const zone = ICON_GAS_ZONES[idx % ICON_GAS_ZONES.length];
      const angle = zone.angle + (Math.random() - 0.5) * 0.95;
      const speed = baseSpeed * (0.65 + Math.random() * 0.95);
      const startOffset = Math.random() * spawnRadius;

      return {
        x: center + Math.cos(angle) * startOffset,
        y: center + Math.sin(angle) * startOffset,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        swirl: (Math.random() - 0.5) * 0.035,
        radius: baseRadius + Math.random() * radiusSpread,
        growth: growthRate * (0.75 + Math.random() * 0.7),
        rgb: zone.rgb,
        peakAlpha: 0.42 + Math.random() * 0.22,
        lifeOffset: Math.random() * 0.08,
      };
    });

    const startTime = performance.now();
    let lastTime = startTime;
    let rafId = 0;

    const renderFrame = (now) => {
      const dt = Math.min(2.2, (now - lastTime) / 16.667);
      lastTime = now;

      const progress = Math.min(1, (now - startTime) / BURST_DURATION_MS);
      ctx.clearRect(0, 0, canvasSize, canvasSize);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const localProgress = Math.max(
          0,
          Math.min(1, (progress - p.lifeOffset) / (1 - p.lifeOffset)),
        );
        if (localProgress >= 1) continue;

        // Smooth gas billow: quick bloom then gradual atmospheric dissipation
        const bloom =
          localProgress < 0.18
            ? localProgress / 0.18
            : Math.pow(1 - (localProgress - 0.18) / 0.82, 1.45);
        const alpha = p.peakAlpha * bloom;
        if (alpha <= 0.008) continue;

        // Air drag, subtle curl swirl, and upward gas buoyancy
        const drag = Math.pow(0.962, dt);
        const prevVx = p.vx;
        p.vx = (p.vx - p.vy * p.swirl * dt) * drag;
        p.vy = (p.vy + prevVx * p.swirl * dt) * drag - buoyancy * dt;

        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.radius += p.growth * (1 - localProgress * 0.45) * dt;

        const grad = ctx.createRadialGradient(
          p.x,
          p.y,
          0,
          p.x,
          p.y,
          p.radius,
        );
        grad.addColorStop(0, `rgba(${p.rgb}, ${(alpha * 0.85).toFixed(3)})`);
        grad.addColorStop(0.45, `rgba(${p.rgb}, ${(alpha * 0.36).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${p.rgb}, 0)`);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      if (progress < 1) {
        rafId = window.requestAnimationFrame(renderFrame);
      } else {
        ctx.clearRect(0, 0, canvasSize, canvasSize);
      }
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [burstId, metrics]);

  const half = metrics.canvasSize / 2;

  return (
    <canvas
      ref={canvasRef}
      data-testid="icon-gas-burst"
      aria-hidden="true"
      style={{
        width: metrics.canvasSize,
        height: metrics.canvasSize,
        left: "50%",
        top: "50%",
        marginLeft: -half,
        marginTop: -half,
      }}
      className="pointer-events-none absolute z-0"
    />
  );
});

/**
 * Interactive wrapper for any Antigravity Toolbox emblem/icon.
 * On click, triggers a size-adapted tactile pop and exhales soft gas clouds
 * using the exact color palette of the icon.
 */
export const AntigravityIconBurst = React.memo(function AntigravityIconBurst({
  size = 56,
  className,
  onClick,
  children,
}) {
  const prefersReducedMotion = useSafeReducedMotion();
  const [bursts, setBursts] = React.useState([]);
  const [pulseCount, setPulseCount] = React.useState(0);
  const timersRef = React.useRef(new Set());

  const metrics = React.useMemo(() => getSizeMetrics(size), [size]);

  React.useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((id) => clearTimeout(id));
      timers.clear();
    };
  }, []);

  const handleClick = React.useCallback(
    (e) => {
      onClick?.(e);
      if (prefersReducedMotion) return;

      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setPulseCount((c) => c + 1);
      setBursts((prev) => [...prev.slice(-2), id]);

      const timerId = setTimeout(() => {
        timersRef.current.delete(timerId);
        setBursts((prev) => prev.filter((item) => item !== id));
      }, BURST_DURATION_MS);
      timersRef.current.add(timerId);
    },
    [onClick, prefersReducedMotion],
  );

  // Subtle squeeze-and-pop scaled to icon size so small 28px icons stay crisp
  const popScale = size <= 36 ? [1, 0.88, 1.09, 1] : [1, 0.9, 1.06, 1];

  return (
    <span
      data-testid="antigravity-icon-trigger"
      onClick={handleClick}
      className={cn(
        "relative inline-flex items-center justify-center cursor-pointer select-none pointer-events-auto",
        className,
      )}
    >
      {bursts.map((burstId) => (
        <GasBurstCanvas key={burstId} burstId={burstId} metrics={metrics} />
      ))}

      <m.span
        key={pulseCount}
        animate={
          pulseCount > 0 && !prefersReducedMotion
            ? { scale: popScale }
            : undefined
        }
        transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 inline-flex items-center justify-center w-full h-full"
      >
        {children}
      </m.span>
    </span>
  );
});
