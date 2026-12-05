import * as React from "react";
import { m, useTransform } from "framer-motion";
import {
  ChoreoAnchor,
  useChoreoSelector,
  useChoreographyActions,
} from "./choreography-stage.jsx";
import { cn } from "../../lib/utils.js";
import { ZERO_DURATION } from "../../lib/motion.js";

const STEP_COLORS = ["#4285f4", "#8430ce", "#34a853"];
const TRACK_VISIBLE = { opacity: 1 };
const TRACK_HIDDEN = { opacity: 0 };
const TRACK_FADE_TRANSITION = { duration: 0.2 };
const FILL_ORIGIN_STYLE = { transformOrigin: "top" };
const DOT_SPRING = { type: "spring", stiffness: 360, damping: 22 };
const RING_INITIAL = { opacity: 0, scale: 0.7 };
const RING_SETTLED = { opacity: 1, scale: 1 };
const RING_TRANSITION = { duration: 0.3 };
const CARD_HIDDEN = { opacity: 0, x: -16 };
const CARD_ACTIVE = { opacity: 1, x: 0 };
const CARD_INACTIVE = { opacity: 0.5, x: 0 };
const CARD_HOVER_ACTIVE = { opacity: 1, x: 4 };
const CARD_HOVER_INACTIVE = { opacity: 0.78, x: 4 };

function selectWorkflowSliderSlice(s) {
  return {
    activeStep: s.activeStep,
    activeStage: s.activeStage,
    settled: s.prefersReducedMotion || s.settledStages.has(3),
    prefersReducedMotion: s.prefersReducedMotion,
  };
}

function sliderSlicesEqual(a, b) {
  return (
    a.activeStep === b.activeStep &&
    a.activeStage === b.activeStage &&
    a.settled === b.settled &&
    a.prefersReducedMotion === b.prefersReducedMotion
  );
}

/**
 * Interactive workflow step slider fusing Aceternity TracingBeam with
 * ReactBits ElasticSlider: the 28px emblem lands first on Step 01's notch,
 * then the track fill and step cards animate cleanly in sequence.
 */
export const ElasticStepSlider = React.memo(function ElasticStepSlider({
  steps = [],
  className,
}) {
  const {
    scrollToStep,
    registerStepNode,
    workflowProgress,
  } = useChoreographyActions();
  const { activeStep, activeStage, settled, prefersReducedMotion } =
    useChoreoSelector(selectWorkflowSliderSlice, sliderSlicesEqual);

  const railRef = React.useRef(null);
  const [hoveredStep, setHoveredStep] = React.useState(null);

  const stepRefCallbacks = React.useMemo(
    () => steps.map((_, idx) => (node) => registerStepNode(idx, node)),
    [steps, registerStepNode],
  );

  const handleRailClick = React.useCallback(
    (e) => {
      if (!railRef.current || steps.length <= 1) return;
      const rect = railRef.current.getBoundingClientRect();
      const ratio =
        rect.height > 0
          ? Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height))
          : 0;
      const nearest = Math.round(ratio * (steps.length - 1));
      scrollToStep(nearest);
    },
    [scrollToStep, steps.length],
  );

  const continuousScaleY = useTransform(workflowProgress, [0, 1], [0.06, 1], {
    clamp: true,
  });
  const fillStyle = React.useMemo(
    () => ({ ...FILL_ORIGIN_STYLE, scaleY: continuousScaleY }),
    [continuousScaleY],
  );

  return (
    <div
      data-testid="elastic-step-slider"
      className={cn("relative pl-12 sm:pl-14", className)}
    >
      {/* Vertical Elastic Slider Rail */}
      <div
        ref={railRef}
        onClick={handleRailClick}
        aria-label="Workflow steps progress track"
        className="absolute left-3 sm:left-4 top-10 bottom-10 w-8 flex flex-col items-center cursor-pointer select-none"
      >
        {/* Center vertical beam track draws cleanly once emblem settles */}
        <m.div
          initial={prefersReducedMotion ? false : TRACK_HIDDEN}
          animate={settled ? TRACK_VISIBLE : TRACK_HIDDEN}
          transition={
            prefersReducedMotion ? ZERO_DURATION : TRACK_FADE_TRANSITION
          }
          className="relative h-full w-[3px] rounded-full bg-border-subtle/85 overflow-hidden"
        >
          <m.div
            data-testid="workflow-progress-fill"
            style={fillStyle}
            className="w-full h-full bg-gradient-to-b from-google-blue via-accent-purple to-google-green"
          />
        </m.div>

        {/* Step waypoint notches hosting in-flow ChoreoAnchor icon thumb slots */}
        {steps.map((item, idx) => {
          const pct = steps.length > 1 ? (idx / (steps.length - 1)) * 100 : 0;
          const isCurrent = activeStep === idx;
          const isEmblemHere = activeStage === 3 && isCurrent;
          const isHovered = hoveredStep === idx;

          return (
            <button
              key={`notch-${item.step}`}
              type="button"
              aria-label={`Select Step ${item.step}: ${item.title}`}
              onClick={(e) => {
                e.stopPropagation();
                scrollToStep(idx);
              }}
              style={{ top: `${pct}%` }}
              className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center focus-visible:outline-none z-20"
            >
              {/* Static track dot underneath when icon is elsewhere */}
              <m.span
                animate={{
                  scale: isCurrent ? 1.2 : isHovered ? 1.15 : 1,
                  opacity: isEmblemHere || !settled ? 0 : 1,
                }}
                transition={DOT_SPRING}
                style={{
                  borderColor:
                    idx <= activeStep ? STEP_COLORS[idx] || "#1a73e8" : "#c2d4f0",
                }}
                className="w-3 h-3 rounded-full border-2 bg-white shadow-2xs transition-colors"
              />

              {/* Active 28px icon thumb cradle */}
              <ChoreoAnchor
                as="span"
                stage={3}
                stepIndex={idx}
                size={28}
                className="absolute inset-0 m-auto pointer-events-none"
              >
                {isEmblemHere && (
                  <m.span
                    aria-hidden="true"
                    initial={prefersReducedMotion ? false : RING_INITIAL}
                    animate={settled ? RING_SETTLED : RING_INITIAL}
                    transition={
                      prefersReducedMotion ? ZERO_DURATION : RING_TRANSITION
                    }
                    className="absolute inset-[-5px] rounded-full border border-accent-blue-border bg-transparent pointer-events-none"
                  />
                )}
              </ChoreoAnchor>
            </button>
          );
        })}
      </div>

      {/* Step Cards animate smoothly in after the icon thumb settles */}
      <div className="space-y-4">
        {steps.map((item, idx) => {
          const isCurrent = activeStep === idx;
          const isActivated = idx <= activeStep;
          return (
            <m.button
              key={item.step}
              ref={stepRefCallbacks[idx]}
              type="button"
              data-testid={`workflow-step-${item.step}`}
              data-active={isActivated ? "true" : "false"}
              aria-pressed={isCurrent}
              onClick={() => scrollToStep(idx)}
              onMouseEnter={() => setHoveredStep(idx)}
              onMouseLeave={() => setHoveredStep(null)}
              initial={prefersReducedMotion ? false : CARD_HIDDEN}
              animate={
                settled
                  ? isActivated
                    ? CARD_ACTIVE
                    : CARD_INACTIVE
                  : CARD_HIDDEN
              }
              whileHover={
                prefersReducedMotion
                  ? undefined
                  : isActivated
                    ? CARD_HOVER_ACTIVE
                    : CARD_HOVER_INACTIVE
              }
              transition={
                prefersReducedMotion
                  ? ZERO_DURATION
                  : {
                      opacity: { duration: 0.24, ease: "easeOut" },
                      x: {
                        type: "spring",
                        stiffness: 280,
                        damping: 24,
                        delay: settled ? 0 : idx * 0.04,
                      },
                    }
              }
              className={cn(
                "w-full text-left rounded-xl border p-5 sm:p-6 transition-[border-color,box-shadow,background-color] duration-200 cursor-pointer backdrop-blur-md",
                isActivated
                  ? "border-accent-blue-border bg-white/95 shadow-[0_8px_24px_-8px_rgba(26,115,232,0.18)]"
                  : "border-border-subtle/85 bg-white/75 hover:bg-white/90 hover:border-border",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={cn(
                    "text-xs font-mono font-bold tracking-wider uppercase",
                    item.accent,
                  )}
                >
                  Step {item.step}
                </span>
                <span
                  className={cn(
                    "w-2 h-2 rounded-full transition-opacity",
                    isCurrent ? "opacity-100 bg-accent-blue" : "opacity-0",
                  )}
                />
              </div>
              <h3 className="text-base font-bold text-text-main mt-1.5">
                {item.title}
              </h3>
              <p className="text-xs sm:text-sm text-text-muted mt-1.5 leading-relaxed">
                {item.description}
              </p>
            </m.button>
          );
        })}
      </div>
    </div>
  );
});
