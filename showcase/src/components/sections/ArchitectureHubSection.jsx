import * as React from "react";
import { m } from "framer-motion";
import { Search, Monitor, Zap, ShieldCheck } from "lucide-react";
import { AuroraBackground } from "../ui/aurora-background.jsx";
import { ChoreoAnchor, useStageSection } from "../ui/choreography-stage.jsx";
import { ScrollConnectingBeams } from "../ui/scroll-connecting-beams.jsx";
import { SectionReveal } from "../ui/section-reveal.jsx";
import { TiltedCard } from "../ui/tilted-card.jsx";
import { NumberTicker } from "../ui/number-ticker.jsx";
import { cn } from "../../lib/utils.js";
import { EASE_OUT_EXPO, ZERO_DURATION } from "../../lib/motion.js";

const CONNECTED_FEATURES = [
  {
    id: "fts5",
    title: "IDE & CLI Session Hub",
    description:
      "Unifies Antigravity IDE workspaces and terminal agent transcripts in a single instant index.",
    metricValue: 12,
    metricSuffix: "ms",
    metricLabel: "Instant Search",
    accent: "blue",
    color: "#4285f4",
    stopColor: "#1a73e8",
    iconBg: "bg-accent-blue-surface text-accent-blue border-accent-blue-border",
    icon: Search,
  },
  {
    id: "platforms",
    title: "Native Desktop & Terminal",
    description:
      "Runs natively across every major developer workstation or directly over npx CLI.",
    metricValue: 3,
    metricSuffix: " OS",
    metricLabel: "Desktop Platforms",
    accent: "red",
    color: "#ea4335",
    stopColor: "#8430ce",
    iconBg:
      "bg-presence-destructive-surface text-google-red border-presence-destructive-border",
    icon: Monitor,
  },
  {
    id: "reader",
    title: "Fluid Transcript Reader",
    description:
      "Scrolls long agent reasoning chains, tool diffs, and subagent threads effortlessly.",
    metricValue: 60,
    metricSuffix: "fps",
    metricLabel: "Smooth Reading",
    accent: "green",
    color: "#34a853",
    stopColor: "#4285f4",
    iconBg:
      "bg-presence-active-surface text-presence-active border-presence-active-border",
    icon: Zap,
  },
  {
    id: "sync",
    title: "Passphrase Drive Snapshots",
    description:
      "Encrypts selected workspaces and skills locally before syncing snapshots to Google Drive.",
    metricValue: 256,
    metricSuffix: "-bit",
    metricLabel: "Encrypted Sync",
    accent: "amber",
    color: "#d29d00",
    stopColor: "#34a853",
    iconBg:
      "bg-presence-warning-surface text-presence-warning border-presence-warning-border",
    icon: ShieldCheck,
  },
];

const RING_INITIAL = { opacity: 0.35, scale: 0.92 };
const RING_SETTLED = { opacity: 1, scale: 1 };
const RING_TRANSITION = { duration: 0.22, ease: EASE_OUT_EXPO };
const LABEL_INITIAL = { opacity: 0, y: 6 };
const LABEL_SETTLED = { opacity: 1, y: 0 };
const LABEL_TRANSITION = { duration: 0.2, delay: 0.04 };
const CARD_INITIAL = { opacity: 0, x: -20, scale: 0.96 };
const CARD_SETTLED = { opacity: 1, x: 0, scale: 1 };

/**
 * Section 2: Hero icon glides left, shrinks slightly, and turns in 3D.
 * Only once settled do the orbital rings, SVG connecting beams, and 4 Tilted
 * feature + KPI cards animate smoothly into place.
 */
export const ArchitectureHubSection = React.memo(
  function ArchitectureHubSection() {
    const { sectionRef, settled, isVisible, prefersReducedMotion } =
      useStageSection(1);

    const stageContainerRef = React.useRef(null);
    const hubSourceRef = React.useRef(null);
    const card0Ref = React.useRef(null);
    const card1Ref = React.useRef(null);
    const card2Ref = React.useRef(null);
    const card3Ref = React.useRef(null);

    const [activeBeamIndex, setActiveBeamIndex] = React.useState(null);

    const cardRefs = React.useMemo(
      () => [card0Ref, card1Ref, card2Ref, card3Ref],
      [],
    );

    const beamTargets = React.useMemo(
      () =>
        CONNECTED_FEATURES.map((item, idx) => ({
          id: item.id,
          ref: cardRefs[idx],
          color: item.color,
          stopColor: item.stopColor,
        })),
      [cardRefs],
    );

    const handleCardHoverChange = React.useCallback((hovering, idx) => {
      setActiveBeamIndex(hovering ? idx : null);
    }, []);

    return (
      <section
        id="hub"
        ref={sectionRef}
        data-testid="architecture-hub-section"
        data-stage-settled={settled ? "true" : "false"}
        aria-label="Antigravity Toolbox architecture hub"
        className="relative snap-center md:snap-always px-4 sm:px-6 py-20 sm:py-28"
      >
        <AuroraBackground
          variant="subtle"
          active={isVisible && !prefersReducedMotion}
          className="z-0"
        />

        <div className="max-w-5xl mx-auto relative z-10">
          <SectionReveal
            settled={settled}
            className="text-center max-w-xl mx-auto mb-12 sm:mb-16"
          >
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-text-main">
              One Workspace for Every Agent Thread
            </h2>
            <p className="mt-3 text-sm sm:text-base text-text-muted leading-relaxed">
              Every conversation, subagent branch, and snapshot radiates cleanly
              from your local Antigravity hub.
            </p>
          </SectionReveal>

          <div
            ref={stageContainerRef}
            className="relative grid grid-cols-1 lg:grid-cols-12 items-center gap-10 lg:gap-8"
          >
            {/* Animated Scroll-Drawn Vector Lines emitted after icon settles */}
            <ScrollConnectingBeams
              containerRef={stageContainerRef}
              fromRef={hubSourceRef}
              targets={beamTargets}
              activeIndex={activeBeamIndex}
              settled={settled}
              visible={isVisible}
            />

            {/* Left Column: Transparent border ring where all 4 radial lines merge smoothly */}
            <div className="lg:col-span-4 flex flex-col items-center justify-center relative z-10 py-6">
              <m.div
                ref={hubSourceRef}
                initial={prefersReducedMotion ? false : RING_INITIAL}
                animate={settled ? RING_SETTLED : RING_INITIAL}
                transition={
                  prefersReducedMotion ? ZERO_DURATION : RING_TRANSITION
                }
                className="relative w-32 h-32 sm:w-36 sm:h-36 rounded-full border-2 border-accent-blue-border/90 bg-transparent flex items-center justify-center"
              >
                <ChoreoAnchor stage={1} size={84} />
              </m.div>

              <m.p
                initial={prefersReducedMotion ? false : LABEL_INITIAL}
                animate={settled ? LABEL_SETTLED : LABEL_INITIAL}
                transition={
                  prefersReducedMotion ? ZERO_DURATION : LABEL_TRANSITION
                }
                className="mt-4 text-xs font-mono font-semibold text-accent-blue tracking-tight"
              >
                Local Antigravity Hub
              </m.p>
            </div>

            {/* Right Column: 4 Connected Tilted Feature + KPI Metric Cards */}
            <div className="lg:col-span-8 flex flex-col gap-4 relative z-10">
              {CONNECTED_FEATURES.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <m.div
                    key={item.id}
                    initial={prefersReducedMotion ? false : CARD_INITIAL}
                    animate={settled ? CARD_SETTLED : CARD_INITIAL}
                    transition={{
                      type: "spring",
                      stiffness: 280,
                      damping: 24,
                      delay: prefersReducedMotion ? 0 : 0.06 + idx * 0.045,
                    }}
                  >
                    <TiltedCard
                      ref={cardRefs[idx]}
                      accent={item.accent}
                      hoverKey={idx}
                      onHoverChange={handleCardHoverChange}
                      className={cn(
                        "p-4 sm:p-5",
                        idx % 2 === 1 && "lg:ml-6",
                      )}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-start gap-3.5 min-w-0">
                          <div
                            className={cn(
                              "w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 mt-0.5",
                              item.iconBg,
                            )}
                          >
                            <Icon className="h-4.5 w-4.5" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm sm:text-base font-bold text-text-main tracking-tight">
                              {item.title}
                            </h3>
                            <p className="text-xs sm:text-sm text-text-muted mt-1 leading-relaxed">
                              {item.description}
                            </p>
                          </div>
                        </div>

                        <div className="sm:text-right shrink-0 pl-13 sm:pl-4 sm:border-l sm:border-border-subtle/75">
                          <p
                            style={{ color: item.color }}
                            className="text-xl sm:text-2xl font-bold tracking-tight tabular-nums leading-none"
                          >
                            <NumberTicker
                              value={item.metricValue}
                              suffix={item.metricSuffix}
                              active={settled}
                            />
                          </p>
                          <p className="text-[11px] font-medium text-text-muted mt-1 whitespace-nowrap">
                            {item.metricLabel}
                          </p>
                        </div>
                      </div>
                    </TiltedCard>
                  </m.div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    );
  },
);
