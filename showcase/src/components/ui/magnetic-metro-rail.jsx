import * as React from "react";
import { m, useTransform } from "framer-motion";
import {
  Download,
  Github,
  LayoutGrid,
  Network,
  Sparkles,
  Workflow,
} from "lucide-react";
import { useChoreoSelector, useChoreographyActions } from "./choreography-stage.jsx";
import { cn } from "../../lib/utils.js";
import { ZERO_DURATION, clamp } from "../../lib/motion.js";

const GITHUB_URL = "https://github.com/jimfleax/AntigravityToolbox";
const SCROLL_BUBBLE_IDLE_MS = 650;
const SCROLL_BUBBLE_EXIT_MS = 120;

const ACTIVE_FILL_CLASS =
  "bg-gradient-to-br from-google-blue to-accent-blue shadow-[0_6px_16px_-3px_rgba(26,115,232,0.52)]";
const PASSED_FILL_CLASS =
  "bg-white/95 border-accent-blue/45 text-accent-blue hover:bg-white";
const ACTIVE_RING_STYLE = { boxShadow: "0 0 0 4px rgba(26, 115, 232, 0.22)" };

const STAGE_ICONS = {
  top: Sparkles,
  hub: Network,
  features: LayoutGrid,
  workflow: Workflow,
  download: Download,
};

const WAYPOINT_SPRING = {
  type: "spring",
  stiffness: 580,
  damping: 30,
  mass: 0.5,
};
const FILL_SPRING = {
  type: "spring",
  stiffness: 560,
  damping: 32,
  mass: 0.55,
};
const WAYPOINT_ACTIVE_SCALE = { scale: 1.08 };
const WAYPOINT_IDLE_SCALE = { scale: 1 };
const WAYPOINT_HOVER_ACTIVE = { scale: 1.12 };
const WAYPOINT_HOVER_IDLE = { scale: 1.06 };
const WAYPOINT_TAP = { scale: 0.94 };
const FILL_INITIAL = { opacity: 0, scale: 0.72 };
const FILL_ANIMATE = { opacity: 1, scale: 1 };

function normalizeSectionRatios(sectionRatios, count) {
  const safeCount = Math.max(2, count);
  const out = new Array(safeCount);
  out[0] = 0;
  out[safeCount - 1] = 1;
  for (let i = 1; i < safeCount - 1; i += 1) {
    const minAllowed = out[i - 1] + 0.02;
    const maxAllowed = 1 - (safeCount - 1 - i) * 0.02;
    const raw = Number.isFinite(sectionRatios?.[i])
      ? sectionRatios[i]
      : i / (safeCount - 1);
    out[i] = clamp(raw, minAllowed, maxAllowed);
  }
  return out;
}

export function mapRailRatioToRealRatio(railRatio, equalStops, realStops) {
  const u = clamp(railRatio, 0, 1);
  const last = equalStops.length - 1;
  if (last <= 0) return u;
  if (u <= equalStops[0]) return realStops[0] ?? 0;
  if (u >= equalStops[last]) return realStops[last] ?? 1;

  for (let i = 0; i < last; i += 1) {
    const startRail = equalStops[i];
    const endRail = equalStops[i + 1];
    if (u <= endRail) {
      const span = Math.max(1e-6, endRail - startRail);
      const t = (u - startRail) / span;
      const startReal = realStops[i] ?? startRail;
      const endReal = realStops[i + 1] ?? endRail;
      return startReal + t * (endReal - startReal);
    }
  }
  return 1;
}

function selectRailSlice(s) {
  return {
    sectionRatios: s.sectionRatios,
    activeStage: s.activeStage,
    bootPhase: s.bootPhase,
    prefersReducedMotion: s.prefersReducedMotion,
  };
}

function railSlicesEqual(a, b) {
  return (
    a.sectionRatios === b.sectionRatios &&
    a.activeStage === b.activeStage &&
    a.bootPhase === b.bootPhase &&
    a.prefersReducedMotion === b.prefersReducedMotion
  );
}

/**
 * Creative right-edge interactive scrollbar and section icon rail (md+),
 * plus a slim horizontal progress hairline on narrow mobile viewports.
 */
export const MagneticMetroRail = React.memo(function MagneticMetroRail() {
  const {
    stagesMeta,
    scrollYProgress,
    smoothedProgress,
    snapshotRef,
    scrollToStage,
    skipBootIntro,
  } = useChoreographyActions();

  const { sectionRatios, activeStage, bootPhase, prefersReducedMotion } =
    useChoreoSelector(selectRailSlice, railSlicesEqual);

  const stageCount = Math.max(2, stagesMeta.length);
  const equalStops = React.useMemo(
    () =>
      Array.from({ length: stageCount }, (_, idx) =>
        idx === stageCount - 1 ? 1 : idx / (stageCount - 1),
      ),
    [stageCount],
  );
  const normalizedRatios = React.useMemo(
    () => normalizeSectionRatios(sectionRatios, stageCount),
    [sectionRatios, stageCount],
  );

  const trackRef = React.useRef(null);
  const idleTimerRef = React.useRef(null);
  const exitTimerRef = React.useRef(null);
  const [isDragging, setIsDragging] = React.useState(false);
  const [bubblePhase, setBubblePhase] = React.useState("hidden");
  const [scrollPercent, setScrollPercent] = React.useState(0);

  const clearBubbleTimers = React.useCallback(() => {
    if (idleTimerRef.current !== null) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (exitTimerRef.current !== null) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
  }, []);

  const bumpScrolling = React.useCallback(() => {
    clearBubbleTimers();
    setBubblePhase("visible");

    idleTimerRef.current = setTimeout(() => {
      idleTimerRef.current = null;
      setBubblePhase((prev) => (prev === "hidden" ? "hidden" : "exiting"));
      exitTimerRef.current = setTimeout(() => {
        exitTimerRef.current = null;
        setBubblePhase("hidden");
      }, SCROLL_BUBBLE_EXIT_MS);
    }, SCROLL_BUBBLE_IDLE_MS);
  }, [clearBubbleTimers]);

  React.useEffect(() => clearBubbleTimers, [clearBubbleTimers]);

  const updateScrollPercentFromY = React.useCallback(
    (y) => {
      const maxScroll = Math.max(1, snapshotRef.current.maxScroll);
      const pct = Math.round(clamp(y / maxScroll, 0, 1) * 100);
      setScrollPercent((prev) => (prev === pct ? prev : pct));
    },
    [snapshotRef],
  );

  // Local scroll listener keeps percentage churn completely isolated from sections
  React.useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const handleWindowScroll = () => {
      const y = window.scrollY || window.pageYOffset || 0;
      updateScrollPercentFromY(y);
      bumpScrolling();
    };
    window.addEventListener("scroll", handleWindowScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleWindowScroll);
  }, [bumpScrolling, updateScrollPercentFromY]);

  const scrubToClientY = React.useCallback(
    (clientY) => {
      if (typeof window === "undefined" || !trackRef.current) return;
      const rect = trackRef.current.getBoundingClientRect();
      const railRatio =
        rect.height > 0 ? clamp((clientY - rect.top) / rect.height, 0, 1) : 0;
      const realRatio = mapRailRatioToRealRatio(
        railRatio,
        equalStops,
        normalizedRatios,
      );
      const maxScroll = Math.max(1, snapshotRef.current.maxScroll);
      const nextY = Math.round(realRatio * maxScroll);
      skipBootIntro();
      window.scrollTo({ top: nextY, behavior: "auto" });
      updateScrollPercentFromY(nextY);
      bumpScrolling();
    },
    [
      bumpScrolling,
      equalStops,
      normalizedRatios,
      skipBootIntro,
      snapshotRef,
      updateScrollPercentFromY,
    ],
  );

  React.useEffect(() => {
    if (!isDragging || typeof window === "undefined") return undefined;

    document.documentElement.dataset.railDragging = "true";

    const handleMove = (e) => {
      scrubToClientY(e.clientY);
    };
    const handleUp = () => {
      setIsDragging(false);
      bumpScrolling();
    };

    window.addEventListener("pointermove", handleMove, { passive: true });
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    return () => {
      delete document.documentElement.dataset.railDragging;
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
  }, [bumpScrolling, isDragging, scrubToClientY]);

  const handleSliderKeyDown = React.useCallback(
    (e) => {
      if (typeof window === "undefined") return;
      const maxScroll = Math.max(1, snapshotRef.current.maxScroll);
      const currentY = window.scrollY || window.pageYOffset || 0;
      let delta;

      if (e.key === "ArrowDown" || e.key === "ArrowRight")
        delta = maxScroll * 0.08;
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft")
        delta = -maxScroll * 0.08;
      else if (e.key === "PageDown") delta = maxScroll * 0.22;
      else if (e.key === "PageUp") delta = -maxScroll * 0.22;
      else if (e.key === "Home") {
        e.preventDefault();
        scrollToStage(0);
        bumpScrolling();
        return;
      } else if (e.key === "End") {
        e.preventDefault();
        scrollToStage(stagesMeta.length - 1);
        bumpScrolling();
        return;
      } else {
        return;
      }

      e.preventDefault();
      skipBootIntro();
      const targetY = clamp(Math.round(currentY + delta), 0, maxScroll);
      window.scrollTo({
        top: targetY,
        behavior: prefersReducedMotion ? "auto" : "smooth",
      });
      updateScrollPercentFromY(targetY);
      bumpScrolling();
    },
    [
      bumpScrolling,
      prefersReducedMotion,
      scrollToStage,
      skipBootIntro,
      snapshotRef,
      stagesMeta.length,
      updateScrollPercentFromY,
    ],
  );

  const thumbProgress = clamp(scrollPercent, 0, 100);
  const rawFillProgress =
    prefersReducedMotion || isDragging ? scrollYProgress : smoothedProgress;
  const railProgress = useTransform(
    rawFillProgress,
    normalizedRatios,
    equalStops,
    { clamp: true },
  );
  const thumbTop = useTransform(railProgress, [0, 1], ["0%", "100%"], {
    clamp: true,
  });
  const showBubble = isDragging || bubblePhase !== "hidden";
  const isBubbleExiting = !isDragging && bubblePhase === "exiting";

  return (
    <>
      {/* Mobile top hairline scroll progress */}
      <div
        aria-hidden="true"
        className="md:hidden fixed top-0 inset-x-0 z-50 h-[2.5px] bg-accent-blue-surface/85 pointer-events-none"
      >
        <m.div
          style={{
            scaleX: rawFillProgress,
            transformOrigin: "left",
          }}
          className="h-full w-full bg-gradient-to-r from-google-blue via-accent-blue to-accent-blue-hover"
        />
      </div>

      {/* Mobile constant GitHub & Download quick icons */}
      <div
        data-testid="mobile-rail-actions"
        className="md:hidden fixed top-3 right-3 z-40 flex items-center gap-2"
      >
        <a
          href={GITHUB_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="View source on GitHub"
          className="w-8 h-8 rounded-full bg-white/85 backdrop-blur-md border border-border-subtle/90 text-text-muted hover:text-accent-blue flex items-center justify-center shadow-xs transition-colors"
        >
          <Github className="h-3.5 w-3.5" />
        </a>
        <a
          href="#download"
          aria-label="Jump to downloads"
          onClick={(e) => {
            e.preventDefault();
            scrollToStage(4);
          }}
          className="w-8 h-8 rounded-full bg-accent-blue text-white hover:bg-accent-blue-hover flex items-center justify-center shadow-xs transition-colors"
        >
          <Download className="h-3.5 w-3.5" />
        </a>
      </div>

      {/* Desktop interactive Magnetic Metro Icon Rail + Scrollbar */}
      <aside
        data-testid="magnetic-metro-rail"
        aria-label="Page section progress and scrollbar"
        className="hidden md:flex fixed right-3 lg:right-5 top-1/2 -translate-y-1/2 z-40 flex-col items-center gap-3"
      >
        <div
          className={cn(
            "w-12 py-[23px] rounded-full bg-accent-blue-surface/80 backdrop-blur-md border border-accent-blue-border/90 shadow-[0_10px_28px_-8px_rgba(26,115,232,0.18)] flex flex-col items-center transition-opacity duration-300",
            bootPhase === "booting"
              ? "opacity-35 pointer-events-none"
              : "opacity-100",
          )}
        >
          <div
            ref={trackRef}
            role="slider"
            tabIndex={0}
            data-testid="metro-scroll-thumb"
            aria-label="Page scroll progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={thumbProgress}
            aria-valuetext={`${thumbProgress}% — ${stagesMeta[activeStage]?.label || ""}`}
            onKeyDown={handleSliderKeyDown}
            onPointerDown={(e) => {
              if (e.target.closest("button[data-waypoint]")) return;
              setIsDragging(true);
              scrubToClientY(e.clientY);
            }}
            className="relative h-[min(50vh,340px)] w-8 flex items-center justify-center cursor-pointer select-none touch-none rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue/60"
          >
            {/* Ambient track capsule */}
            <div className="relative h-full w-[4px] rounded-full bg-accent-blue/15 overflow-hidden">
              <m.div
                style={{
                  scaleY: railProgress,
                  transformOrigin: "top",
                }}
                className="w-full h-full rounded-full bg-gradient-to-b from-google-blue via-accent-blue to-accent-blue-hover"
              />
            </div>

            {/* Arrow percentage bubble (visible only while scrolling) */}
            <m.div
              aria-hidden="true"
              style={{ top: thumbTop }}
              className="pointer-events-none absolute right-full mr-5 z-20"
            >
              <div className="-translate-y-1/2">
                {showBubble && (
                  <div
                    data-testid="scroll-percentage-bubble"
                    className={cn(
                      "relative flex items-center justify-center px-2.5 py-1 rounded-lg bg-accent-blue text-white text-[11px] font-mono font-semibold tabular-nums shadow-[0_8px_20px_-4px_rgba(26,115,232,0.42)] whitespace-nowrap transition-all duration-120 ease-out",
                      isBubbleExiting
                        ? "opacity-0 translate-x-1.5 scale-90"
                        : "opacity-100 translate-x-0 scale-100",
                    )}
                  >
                    <span>{thumbProgress}%</span>
                    <span
                      aria-hidden="true"
                      className="absolute -right-[4px] top-1/2 -translate-y-1/2 w-2 h-2 rotate-45 bg-accent-blue rounded-[1px]"
                    />
                  </div>
                )}
              </div>
            </m.div>

            {/* 5 Interactive Descriptive Section Icon Thumbs (equally spaced) */}
            {stagesMeta.map((stage, idx) => {
              const iconRatio = equalStops[idx] ?? idx / (stageCount - 1);
              const isActive = activeStage === idx;
              const isPassed = activeStage > idx;
              const Icon = STAGE_ICONS[stage.id] ?? Sparkles;

              return (
                <div
                  key={stage.id}
                  style={{ top: `${iconRatio * 100}%` }}
                  className="pointer-events-none absolute inset-x-0 -translate-y-1/2 flex items-center justify-center z-10"
                >
                  <m.button
                    type="button"
                    data-waypoint={stage.id}
                    data-testid={`metro-waypoint-${stage.id}`}
                    data-active={isActive ? "true" : "false"}
                    aria-label={`Jump to ${stage.label}`}
                    aria-current={isActive ? "location" : undefined}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      scrollToStage(idx);
                      bumpScrolling();
                    }}
                    animate={
                      prefersReducedMotion
                        ? undefined
                        : isActive
                          ? WAYPOINT_ACTIVE_SCALE
                          : WAYPOINT_IDLE_SCALE
                    }
                    whileHover={
                      prefersReducedMotion
                        ? undefined
                        : isActive
                          ? WAYPOINT_HOVER_ACTIVE
                          : WAYPOINT_HOVER_IDLE
                    }
                    whileTap={prefersReducedMotion ? undefined : WAYPOINT_TAP}
                    transition={
                      prefersReducedMotion ? ZERO_DURATION : WAYPOINT_SPRING
                    }
                    style={isActive ? ACTIVE_RING_STYLE : undefined}
                    className={cn(
                      "pointer-events-auto relative w-8 h-8 rounded-full border backdrop-blur-md flex items-center justify-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue",
                      isActive
                        ? "border-transparent text-white"
                        : isPassed
                          ? `${PASSED_FILL_CLASS} shadow-2xs`
                          : "bg-white/90 border-accent-blue-border/90 text-accent-blue/65 hover:text-accent-blue hover:bg-white hover:border-accent-blue/50 shadow-2xs",
                    )}
                  >
                    {isActive && (
                      <m.span
                        data-testid="metro-waypoint-active-fill"
                        aria-hidden="true"
                        initial={prefersReducedMotion ? false : FILL_INITIAL}
                        animate={FILL_ANIMATE}
                        transition={
                          prefersReducedMotion ? ZERO_DURATION : FILL_SPRING
                        }
                        className={cn(
                          "absolute -inset-px rounded-full",
                          ACTIVE_FILL_CLASS,
                        )}
                      />
                    )}
                    <Icon
                      aria-hidden="true"
                      strokeWidth={isActive ? 2.2 : 1.9}
                      className="relative z-10 h-3.5 w-3.5 shrink-0"
                    />
                  </m.button>
                </div>
              );
            })}
          </div>
        </div>
      </aside>
    </>
  );
});
