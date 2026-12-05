import * as React from "react";
import { m } from "framer-motion";
import { Monitor, Terminal as TerminalIcon } from "lucide-react";
import { ElasticStepSlider } from "../ui/elastic-step-slider.jsx";
import {
  useChoreoSelector,
  useStageSection,
} from "../ui/choreography-stage.jsx";
import { SectionReveal } from "../ui/section-reveal.jsx";
import {
  Terminal,
  TypingAnimation,
  AnimatedSpan,
} from "../ui/terminal.jsx";
import { ModernCodeBlock } from "../ui/modern-code-block.jsx";
import { AuroraBackground } from "../ui/aurora-background.jsx";
import { DesktopWindowShowcase } from "../desktop-preview/DesktopWindowShowcase.jsx";
import { cn } from "../../lib/utils.js";
import { EASE_OUT_EXPO, ZERO_DURATION } from "../../lib/motion.js";

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Connect Automatically",
    description:
      "Detects your local Antigravity IDE and terminal sessions right out of the box—no manual workspace setup required.",
    accent: "text-google-blue",
  },
  {
    step: "02",
    title: "Search Everything Fast",
    description:
      "Keeps a local search index up to date so any past prompt, decision, or code block is a Cmd+K away.",
    accent: "text-accent-purple",
  },
  {
    step: "03",
    title: "Export or Back Up Safely",
    description:
      "Save clean Markdown and JSON copies locally, or sync encrypted snapshots to Google Drive.",
    accent: "text-presence-active",
  },
];

const VIEW_MODES = [
  { id: "desktop", label: "Desktop App", icon: Monitor },
  { id: "cli", label: "CLI (antigravity-hub)", icon: TerminalIcon },
];

const TOGGLE_SPRING = {
  type: "spring",
  stiffness: 400,
  damping: 30,
};
const PANEL_INITIAL = { opacity: 0, y: 16 };
const PANEL_SETTLED = { opacity: 1, y: 0 };
const PANEL_TRANSITION = {
  duration: 0.26,
  delay: 0.06,
  ease: EASE_OUT_EXPO,
};

const QUICKSTART_CODE = `# Run directly with npx
npx antigravity-hub

# Or install globally
npm install -g antigravity-toolbox`;

function selectActiveStep(s) {
  return s.activeStep;
}

export const WorkflowCliSection = React.memo(function WorkflowCliSection() {
  const { sectionRef, settled, isVisible, prefersReducedMotion } =
    useStageSection(3);
  const activeStep = useChoreoSelector(selectActiveStep);
  const [mode, setMode] = React.useState("desktop");

  return (
    <section
      id="workflow"
      ref={sectionRef}
      data-testid="workflow-slider-section"
      data-stage-settled={settled ? "true" : "false"}
      className="relative overflow-x-clip snap-start lg:snap-align-none lg:min-h-[250vh]"
    >
      <div className="relative px-4 sm:px-6 py-20 sm:py-24 lg:sticky lg:top-0 lg:min-h-[100dvh] lg:flex lg:flex-col lg:justify-center lg:py-12">
        <AuroraBackground
          variant="subtle"
          active={isVisible && !prefersReducedMotion}
          className="z-0"
        />
        <div id="cli" className="max-w-6xl w-full mx-auto relative z-10">
          <SectionReveal
            settled={settled}
            className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8 sm:mb-10 lg:mb-8"
          >
            <div>
              <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-text-main">
                Desktop App or CLI — Seamless Either Way
              </h2>
              <p className="mt-3 text-sm sm:text-base text-text-muted max-w-xl leading-relaxed">
                Use the native desktop app or launch the local hub straight from
                your terminal.
              </p>
            </div>

            <div
              role="group"
              aria-label="Select workflow mode"
              className="relative inline-flex self-start p-1 rounded-xl bg-accent-blue-surface/65 border border-accent-blue-border/90 shadow-xs"
            >
              {VIEW_MODES.map((opt) => {
                const Icon = opt.icon;
                const isActive = mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMode(opt.id)}
                    aria-pressed={isActive}
                    className={cn(
                      "relative flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer select-none",
                      isActive
                        ? "text-white font-bold"
                        : "text-accent-blue/80 hover:text-accent-blue",
                    )}
                  >
                    {isActive &&
                      (prefersReducedMotion ? (
                        <div className="absolute inset-0 rounded-lg bg-accent-blue shadow-xs" />
                      ) : (
                        <m.div
                          layoutId="workflowViewToggle"
                          className="absolute inset-0 rounded-lg bg-accent-blue shadow-xs"
                          transition={TOGGLE_SPRING}
                        />
                      ))}
                    <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" />
                    <span className="relative z-10">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </SectionReveal>

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(320px,380px)_1fr] gap-8 lg:gap-10 items-center">
            {/* Left: Shrunk Antigravity Emblem serves as the animated Step Slider Thumb */}
            <div className="min-w-0">
              <ElasticStepSlider steps={WORKFLOW_STEPS} />
            </div>

            {/* Right: Terminal or Desktop Window Replica enters cleanly after icon settles */}
            <m.div
              initial={prefersReducedMotion ? false : PANEL_INITIAL}
              animate={settled ? PANEL_SETTLED : PANEL_INITIAL}
              transition={
                prefersReducedMotion ? ZERO_DURATION : PANEL_TRANSITION
              }
              className="min-w-0 space-y-5"
            >
              {mode === "cli" ? (
                <>
                  <Terminal
                    title="antigravity-hub — local CLI"
                    copyText="npx antigravity-hub"
                  >
                    <TypingAnimation delay={80} active={settled}>
                      $ npx antigravity-hub
                    </TypingAnimation>
                    <AnimatedSpan
                      delay={420}
                      active={settled}
                      className={cn(
                        "transition-colors",
                        activeStep === 0
                          ? "text-text-main font-semibold"
                          : "text-text-muted",
                      )}
                    >
                      &gt; Discovering local IDE &amp; CLI workspaces...
                    </AnimatedSpan>
                    <AnimatedSpan
                      delay={620}
                      active={settled}
                      className={cn(
                        "transition-colors",
                        activeStep === 1
                          ? "text-accent-blue font-semibold"
                          : "text-accent-blue/80",
                      )}
                    >
                      &gt; Indexed 142 conversations in 12ms
                    </AnimatedSpan>
                    <AnimatedSpan
                      delay={820}
                      active={settled}
                      className={cn(
                        "transition-colors",
                        activeStep === 2
                          ? "text-presence-active font-semibold"
                          : "text-presence-active/80",
                      )}
                    >
                      &gt; Export &amp; Drive Snapshot Sync ready locally
                    </AnimatedSpan>
                  </Terminal>

                  <ModernCodeBlock
                    language="bash"
                    filename="quickstart.sh"
                    code={QUICKSTART_CODE}
                  />
                </>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <span className="text-xs font-medium text-text-main">
                      Here&apos;s an interactive preview of the desktop app
                    </span>
                    <span className="text-[11px] font-mono text-text-muted">
                      Click sidebar pages to explore
                    </span>
                  </div>
                  <DesktopWindowShowcase />
                </div>
              )}
            </m.div>
          </div>
        </div>
      </div>

      {/* Desktop sticky runway snap stops mapping Steps 01 -> 02 -> 03 */}
      <div
        aria-hidden="true"
        data-testid="workflow-snap-stop-0"
        className="hidden lg:block pointer-events-none absolute inset-x-0 top-0 h-[100dvh] snap-start snap-always"
      />
      <div
        aria-hidden="true"
        data-testid="workflow-snap-stop-1"
        className="hidden lg:block pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-[100dvh] snap-start snap-always"
      />
      <div
        aria-hidden="true"
        data-testid="workflow-snap-stop-2"
        className="hidden lg:block pointer-events-none absolute inset-x-0 bottom-0 h-[100dvh] snap-start snap-always"
      />
    </section>
  );
});
