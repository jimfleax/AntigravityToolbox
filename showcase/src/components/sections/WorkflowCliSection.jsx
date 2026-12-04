import * as React from "react";
import { m } from "framer-motion";
import { Monitor, Terminal as TerminalIcon, CheckCircle2 } from "lucide-react";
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

const DESKTOP_PLATFORMS = [
  {
    name: "Linux",
    detail: "AppImage, .deb, .rpm, and portable tarballs",
  },
  {
    name: "macOS",
    detail: "Universal .dmg for Apple Silicon and Intel",
  },
  {
    name: "Windows",
    detail: "Standard installer and portable .exe",
  },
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
      <div className="relative px-4 sm:px-6 py-20 sm:py-24 lg:sticky lg:top-0 lg:min-h-[100dvh] lg:flex lg:flex-col lg:justify-center lg:py-16">
        <AuroraBackground
          variant="subtle"
          active={isVisible && !prefersReducedMotion}
          className="z-0"
        />
        <div id="cli" className="max-w-5xl w-full mx-auto relative z-10">
          <SectionReveal
            settled={settled}
            className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10 sm:mb-12 lg:mb-10"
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

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            {/* Left: Shrunk Antigravity Emblem serves as the animated Step Slider Thumb */}
            <div className="lg:col-span-5">
              <ElasticStepSlider steps={WORKFLOW_STEPS} />
            </div>

            {/* Right: Terminal or Desktop card enters cleanly after icon settles */}
            <m.div
              initial={prefersReducedMotion ? false : PANEL_INITIAL}
              animate={settled ? PANEL_SETTLED : PANEL_INITIAL}
              transition={
                prefersReducedMotion ? ZERO_DURATION : PANEL_TRANSITION
              }
              className="lg:col-span-7 space-y-5"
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
                <div className="rounded-xl border border-accent-blue-border/90 bg-white/80 backdrop-blur-md p-6 sm:p-7 shadow-sm space-y-5">
                  <div className="space-y-1.5">
                    <h3 className="text-lg font-bold text-text-main">
                      Native Desktop Experience
                    </h3>
                    <p className="text-sm text-text-muted leading-relaxed">
                      Includes a custom window title bar, keyboard shortcuts,
                      right-click context menus, and instant local search across
                      all major platforms.
                    </p>
                  </div>

                  <div className="space-y-3">
                    {DESKTOP_PLATFORMS.map((platform) => (
                      <div
                        key={platform.name}
                        className="rounded-xl bg-surface-hover/70 border border-border-subtle px-4 py-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <CheckCircle2 className="h-4 w-4 text-presence-active shrink-0" />
                          <span className="text-sm font-bold text-text-main">
                            {platform.name}
                          </span>
                        </div>
                        <span className="text-xs font-mono text-text-muted text-right">
                          {platform.detail}
                        </span>
                      </div>
                    ))}
                  </div>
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
