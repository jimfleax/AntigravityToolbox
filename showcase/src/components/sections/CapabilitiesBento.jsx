import * as React from "react";
import { m } from "framer-motion";
import {
  MessageSquare,
  Search,
  Layers,
  Cloud,
  GitBranch,
  Radio,
  Lock,
  HardDrive,
  ChevronRight,
} from "lucide-react";
import { BentoGridItem } from "../ui/bento-grid.jsx";
import { BorderBeam } from "../ui/border-beam.jsx";
import { AnimatedBeam } from "../ui/animated-beam.jsx";
import { AuroraBackground } from "../ui/aurora-background.jsx";
import { ChoreoAnchor, useStageSection } from "../ui/choreography-stage.jsx";
import { SectionReveal } from "../ui/section-reveal.jsx";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "../ui/dialog.jsx";
import { cn } from "../../lib/utils.js";
import { EASE_OUT_EXPO, ZERO_DURATION } from "../../lib/motion.js";

const MiniHubPreview = React.memo(function MiniHubPreview() {
  return (
    <div className="space-y-2.5">
      <div className="rounded-lg border border-presence-active-border border-l-4 border-l-google-green bg-white px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Radio className="h-3.5 w-3.5 text-presence-active shrink-0" />
          <span className="text-xs font-semibold text-text-main truncate">
            api-rate-limiter
          </span>
        </div>
        <span className="text-[11px] font-mono text-presence-active font-semibold">
          Live
        </span>
      </div>
      <div className="rounded-lg border border-accent-purple-border border-l-4 border-l-accent-purple bg-white px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <GitBranch className="h-3.5 w-3.5 text-accent-purple shrink-0" />
          <span className="text-xs font-semibold text-text-main truncate">
            subagent · schema-audit
          </span>
        </div>
        <span className="text-[11px] font-mono text-accent-purple font-semibold">
          Nested
        </span>
      </div>
    </div>
  );
});

const MiniSearchPreview = React.memo(function MiniSearchPreview() {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2 rounded-lg bg-white border border-accent-blue-border px-3.5 py-2 text-xs">
        <Search className="h-3.5 w-3.5 text-accent-blue shrink-0" />
        <span className="font-mono text-text-main truncate">
          oauth token refresh
        </span>
        <kbd className="ml-auto px-1.5 py-0.5 rounded bg-surface-hover border border-border-subtle text-[10px] font-mono text-text-muted">
          Cmd+K
        </kbd>
      </div>
      <div className="rounded-lg bg-white border border-border-subtle px-3.5 py-2 text-xs text-text-muted leading-snug">
        ...updated{" "}
        <mark className="bg-presence-warning-surface text-text-main px-1 rounded font-medium">
          OAuth token refresh
        </mark>{" "}
        with exponential backoff...
      </div>
    </div>
  );
});

const MiniTranscriptPreview = React.memo(function MiniTranscriptPreview() {
  return (
    <div className="space-y-2.5 text-xs font-mono">
      <div className="flex items-center justify-between rounded-lg bg-white border border-accent-purple-border px-3.5 py-2">
        <span className="text-accent-purple font-semibold">
          Thought · 1.4s
        </span>
        <ChevronRight className="h-3.5 w-3.5 text-text-muted" />
      </div>
      <div className="rounded-lg bg-white border border-border-subtle px-3.5 py-2 text-text-main truncate">
        <span className="text-google-blue font-semibold">Edited</span>{" "}
        src/auth/refresh.js · Export Markdown / JSON
      </div>
    </div>
  );
});

const MiniSyncBeamPreview = React.memo(function MiniSyncBeamPreview({
  active = true,
}) {
  const containerRef = React.useRef(null);
  const localRef = React.useRef(null);
  const lockRef = React.useRef(null);
  const driveRef = React.useRef(null);

  return (
    <div
      ref={containerRef}
      className="relative flex items-center justify-between px-4 py-4"
    >
      <AnimatedBeam
        containerRef={containerRef}
        fromRef={localRef}
        toRef={lockRef}
        active={active}
        gradientStartColor="#137333"
        gradientStopColor="#4285f4"
      />
      <AnimatedBeam
        containerRef={containerRef}
        fromRef={lockRef}
        toRef={driveRef}
        active={active}
        delay={0.6}
        gradientStartColor="#4285f4"
        gradientStopColor="#34a853"
      />

      <div
        ref={localRef}
        className="relative z-10 w-10 h-10 rounded-lg bg-white border border-border-subtle flex items-center justify-center text-text-main shadow-2xs"
        title="This device"
      >
        <HardDrive className="h-4 w-4 text-accent-blue" />
      </div>
      <div
        ref={lockRef}
        className="relative z-10 w-10 h-10 rounded-lg bg-presence-active-surface border border-presence-active-border flex items-center justify-center text-presence-active shadow-2xs"
        title="Passphrase encrypted"
      >
        <Lock className="h-4 w-4" />
      </div>
      <div
        ref={driveRef}
        className="relative z-10 w-10 h-10 rounded-lg bg-white border border-presence-active-border flex items-center justify-center text-presence-active shadow-2xs"
        title="Google Drive"
      >
        <Cloud className="h-4 w-4" />
      </div>
    </div>
  );
});

function renderFeatureHeader(id, beamActive) {
  switch (id) {
    case "hub":
      return <MiniHubPreview />;
    case "search":
      return <MiniSearchPreview />;
    case "transcript":
      return <MiniTranscriptPreview />;
    case "sync":
      return <MiniSyncBeamPreview active={beamActive} />;
    default:
      return null;
  }
}

const FEATURES = [
  {
    id: "hub",
    title: "Unified Session Hub",
    description:
      "Browse IDE and terminal sessions across every repository, with live activity indicators and nested subagent threads.",
    icon: MessageSquare,
    iconClassName:
      "bg-accent-blue-surface text-accent-blue border-accent-blue-border",
    accent: "blue",
    hasBorderBeam: true,
    gridSlot: "lg:col-start-1 lg:row-start-1",
    burstOffset: { x: 145, y: 95 },
    details: [
      "Detects currently active agent sessions in real time.",
      "Groups spawned subagents neatly under their parent conversation.",
      "Supports right-click menus to resume in terminal, copy IDs, or export.",
    ],
  },
  {
    id: "search",
    title: "Instant Full-Text Search",
    description:
      "Press Cmd+K anywhere to search across thousands of prompts, replies, and code snippets in milliseconds.",
    icon: Search,
    iconClassName:
      "bg-accent-blue-surface text-accent-blue border-accent-blue-border",
    accent: "blue",
    gridSlot: "lg:col-start-3 lg:row-start-1",
    burstOffset: { x: -145, y: 95 },
    details: [
      "Global Cmd+K / Ctrl+K shortcut opens search from any view.",
      "Highlights matching terms in context so you can jump right to the turn.",
      "Filter results by workspace, source, or active status.",
    ],
  },
  {
    id: "transcript",
    title: "Clean Transcript Reader",
    description:
      "Read long agent conversations smoothly with collapsible reasoning steps, syntax-highlighted code, and Markdown export.",
    icon: Layers,
    iconClassName:
      "bg-accent-purple-surface text-accent-purple border-accent-purple-border",
    accent: "purple",
    gridSlot: "lg:col-start-1 lg:row-start-2",
    burstOffset: { x: 145, y: -95 },
    details: [
      "Keeps large transcripts responsive while scrolling.",
      "Also includes split and grid views for browsing saved plans and skills.",
      "One-click export to clean Markdown or JSON files.",
    ],
  },
  {
    id: "sync",
    title: "Encrypted Drive Sync",
    description:
      "Back up selected conversations and skills to Google Drive, encrypted with your passphrase before leaving your device.",
    icon: Cloud,
    iconClassName:
      "bg-presence-active-surface text-presence-active border-presence-active-border",
    accent: "green",
    gridSlot: "lg:col-start-3 lg:row-start-2",
    burstOffset: { x: -145, y: -95 },
    details: [
      "Everything is encrypted with your passphrase prior to upload.",
      "Choose exactly which sessions or skills to include in each snapshot.",
      "Remap workspace paths cleanly when restoring onto another machine.",
    ],
  },
];

const SVG_INITIAL = { opacity: 0 };
const SVG_REDUCED_INITIAL = { opacity: 0.75 };
const SVG_SETTLED = { opacity: 0.75 };
const SVG_TRANSITION = { duration: 0.28, delay: 0.1 };
const CENTER_RING_INITIAL = { opacity: 0, scale: 0.75 };
const CENTER_RING_SETTLED = { opacity: 1, scale: 1 };
const CENTER_RING_TRANSITION = { duration: 0.22, ease: EASE_OUT_EXPO };
const BURST_SETTLED = { x: 0, y: 0, scale: 1, opacity: 1 };

const RadialBurstCard = React.memo(function RadialBurstCard({
  feature,
  index,
  triggered,
  visible,
  prefersReducedMotion,
  onSelect,
}) {
  const initialState = React.useMemo(
    () =>
      prefersReducedMotion
        ? false
        : {
            x: feature.burstOffset.x,
            y: feature.burstOffset.y,
            scale: 0.35,
            opacity: 0,
          },
    [prefersReducedMotion, feature.burstOffset.x, feature.burstOffset.y],
  );

  const animateState = React.useMemo(
    () =>
      triggered
        ? BURST_SETTLED
        : {
            x: feature.burstOffset.x,
            y: feature.burstOffset.y,
            scale: 0.35,
            opacity: 0,
          },
    [triggered, feature.burstOffset.x, feature.burstOffset.y],
  );

  const transition = React.useMemo(
    () => ({
      type: "spring",
      stiffness: 240,
      damping: 23,
      mass: 0.75,
      delay: prefersReducedMotion ? 0 : index * 0.035,
    }),
    [prefersReducedMotion, index],
  );

  const handleSelect = React.useCallback(() => {
    onSelect(feature);
  }, [onSelect, feature]);

  const activeEffects = triggered && visible && !prefersReducedMotion;
  const headerNode = React.useMemo(
    () => renderFeatureHeader(feature.id, activeEffects),
    [feature.id, activeEffects],
  );
  const overlayNode = React.useMemo(
    () =>
      feature.hasBorderBeam ? (
        <BorderBeam size={140} duration={9} active={activeEffects} />
      ) : undefined,
    [feature.hasBorderBeam, activeEffects],
  );

  return (
    <m.div
      initial={initialState}
      animate={animateState}
      transition={transition}
      className={cn("h-full relative z-10", feature.gridSlot)}
    >
      <BentoGridItem
        title={feature.title}
        description={feature.description}
        icon={feature.icon}
        iconClassName={feature.iconClassName}
        accent={feature.accent}
        header={headerNode}
        overlay={overlayNode}
        onClick={handleSelect}
        className="h-full"
      />
    </m.div>
  );
});

/**
 * Section 3: Scroll-triggered one-shot burst pulling all 4 capability cards
 * radially outward from the centered shrunken Antigravity icon while keeping
 * heading copy cleanly pinned at top.
 */
export const CapabilitiesBento = React.memo(function CapabilitiesBento() {
  const { sectionRef, settled, isVisible, prefersReducedMotion } =
    useStageSection(2);
  const [selectedFeature, setSelectedFeature] = React.useState(null);

  return (
    <section
      id="features"
      ref={sectionRef}
      data-testid="capabilities-burst-section"
      data-stage-settled={settled ? "true" : "false"}
      className="relative snap-center md:snap-always px-4 sm:px-6 py-20 sm:py-28"
    >
      <AuroraBackground
        variant="accent"
        active={isVisible && !prefersReducedMotion}
        className="z-0"
      />
      <div className="max-w-5xl mx-auto relative z-10">
        {/* Heading cleanly pinned at top, revealed once icon arrives center */}
        <SectionReveal
          settled={settled}
          className="text-center max-w-xl mx-auto mb-10 sm:mb-14"
        >
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-text-main">
            Everything Your Agent Sessions Need
          </h2>
          <p className="mt-3 text-sm sm:text-base text-text-muted leading-relaxed">
            Designed to keep every conversation easy to find, read, and carry
            between machines.
          </p>
        </SectionReveal>

        {/* 4-Quadrant Radial Burst Stage */}
        <div className="relative">
          {/* Diagonal hairline tethers clipped smoothly to the outer ring border */}
          <m.svg
            initial={prefersReducedMotion ? SVG_REDUCED_INITIAL : SVG_INITIAL}
            animate={settled ? SVG_SETTLED : SVG_INITIAL}
            transition={prefersReducedMotion ? ZERO_DURATION : SVG_TRANSITION}
            viewBox="0 0 1000 500"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="hidden lg:block pointer-events-none absolute inset-0 w-full h-full z-0"
          >
            <defs>
              <mask id="burst-center-cutout">
                <rect width="1000" height="500" fill="white" />
                <circle cx="500" cy="250" r="46" fill="black" />
              </mask>
            </defs>
            <g mask="url(#burst-center-cutout)">
              <line
                x1="500"
                y1="250"
                x2="240"
                y2="115"
                stroke="#c2d4f0"
                strokeWidth="1.5"
                strokeDasharray="5 5"
              />
              <line
                x1="500"
                y1="250"
                x2="760"
                y2="115"
                stroke="#c2d4f0"
                strokeWidth="1.5"
                strokeDasharray="5 5"
              />
              <line
                x1="500"
                y1="250"
                x2="240"
                y2="385"
                stroke="#c2d4f0"
                strokeWidth="1.5"
                strokeDasharray="5 5"
              />
              <line
                x1="500"
                y1="250"
                x2="760"
                y2="385"
                stroke="#c2d4f0"
                strokeWidth="1.5"
                strokeDasharray="5 5"
              />
            </g>
          </m.svg>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[1fr_132px_1fr] lg:grid-rows-2 gap-5 lg:gap-6 items-center">
            {/* Dead Center Shrunken Core Icon Anchor (transparent background + clean border) */}
            <div className="md:col-span-2 lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:row-span-2 flex flex-col items-center justify-center py-2 relative z-10">
              <div className="relative w-24 h-24 flex items-center justify-center">
                <m.div
                  aria-hidden="true"
                  initial={prefersReducedMotion ? false : CENTER_RING_INITIAL}
                  animate={settled ? CENTER_RING_SETTLED : CENTER_RING_INITIAL}
                  transition={
                    prefersReducedMotion
                      ? ZERO_DURATION
                      : CENTER_RING_TRANSITION
                  }
                  className="absolute inset-0 rounded-full border-2 border-accent-blue-border/85 bg-transparent pointer-events-none"
                />
                <ChoreoAnchor stage={2} size={56} />
              </div>
            </div>

            {FEATURES.map((feature, idx) => (
              <RadialBurstCard
                key={feature.id}
                feature={feature}
                index={idx}
                triggered={settled}
                visible={isVisible}
                prefersReducedMotion={prefersReducedMotion}
                onSelect={setSelectedFeature}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Interactive capability detail modal */}
      <Dialog
        open={Boolean(selectedFeature)}
        onOpenChange={(open) => {
          if (!open) setSelectedFeature(null);
        }}
      >
        <DialogContent>
          {selectedFeature && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-3 mb-1">
                  <div
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center ${selectedFeature.iconClassName}`}
                  >
                    <selectedFeature.icon className="h-5 w-5" />
                  </div>
                  <div>
                    <DialogTitle>{selectedFeature.title}</DialogTitle>
                  </div>
                </div>
                <DialogDescription>
                  {selectedFeature.description}
                </DialogDescription>
              </DialogHeader>

              <div className="rounded-xl bg-canvas border border-border-subtle p-4">
                {renderFeatureHeader(selectedFeature.id, !prefersReducedMotion)}
              </div>

              <ul className="space-y-2.5 text-sm text-text-main">
                {selectedFeature.details.map((detail) => (
                  <li key={detail} className="flex items-start gap-2.5">
                    <span className="mt-2 w-1.5 h-1.5 rounded-full bg-accent-blue shrink-0" />
                    <span>{detail}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
});
