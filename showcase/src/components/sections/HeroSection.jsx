import * as React from "react";
import { m } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { AmbientBackdrop } from "../ui/ambient-backdrop.jsx";
import { AuroraBackground, HeroTopAurora } from "../ui/aurora-background.jsx";
import { ShinyText } from "../ui/text-effects.jsx";
import RotatingText from "../ui/rotating-text.jsx";
import {
  ChoreoAnchor,
  useChoreoSelector,
  useChoreographyActions,
} from "../ui/choreography-stage.jsx";
import { cn } from "../../lib/utils.js";
import { EASE_OUT_EXPO, ZERO_DURATION } from "../../lib/motion.js";

const ROTATING_WORDS = ["Searchable.", "Organized.", "Synced."];

const TITLE_WORDS = [
  { text: "Antigravity", isAccent: false },
  { text: "Toolbox", isAccent: true },
];

const TOTAL_TITLE_CHARS = TITLE_WORDS.reduce(
  (acc, word) => acc + word.text.length,
  0,
);

const CHAR_REVEAL_MS = 40;
const INITIAL_BOOT_DELAY_MS = 120;
const POST_TITLE_HOLD_MS = 220;
const MORPH_SETTLE_MS = 520;

const H1_BOOT_ANIMATE = { scale: 0.44, y: 12 };
const H1_SETTLED_ANIMATE = { scale: 1, y: 0 };
const H1_SPRING = {
  type: "spring",
  stiffness: 145,
  damping: 20,
  mass: 0.95,
};
const H1_ORIGIN_STYLE = { transformOrigin: "center top" };

const SUBTITLE_INITIAL = { opacity: 0, y: 8 };
const SUBTITLE_ANIMATE = { opacity: 1, y: 0 };
const SUBTITLE_TRANSITION = { duration: 0.25, ease: EASE_OUT_EXPO };

const SCROLL_CUE_HIDDEN = { opacity: 0, y: 8 };
const SCROLL_CUE_VISIBLE = { opacity: 1, y: 0 };
const SCROLL_CUE_SHOW_TRANSITION = { duration: 0.25, delay: 0.14 };
const SCROLL_CUE_HIDE_TRANSITION = { duration: 0.25, delay: 0 };
const SCROLL_CUE_BOUNCE = { y: [0, 5, 0] };
const SCROLL_CUE_IDLE = { y: 0 };
const SCROLL_CUE_BOUNCE_TRANSITION = {
  duration: 1.8,
  ease: "easeInOut",
  repeat: Infinity,
};

function selectHeroSlice(s) {
  return {
    bootPhase: s.bootPhase,
    isHeroStage: s.activeStage === 0,
    isVisible: s.visibleStages.has(0) && s.documentVisible,
    prefersReducedMotion: s.prefersReducedMotion,
  };
}

function heroSlicesEqual(a, b) {
  return (
    a.bootPhase === b.bootPhase &&
    a.isHeroStage === b.isHeroStage &&
    a.isVisible === b.isVisible &&
    a.prefersReducedMotion === b.prefersReducedMotion
  );
}

export const HeroSection = React.memo(function HeroSection() {
  const { registerSection, setBootPhase, skipBootIntro, scrollToStage } =
    useChoreographyActions();
  const { bootPhase, isHeroStage, isVisible, prefersReducedMotion } =
    useChoreoSelector(selectHeroSlice, heroSlicesEqual);

  const [replayCount, setReplayCount] = React.useState(0);
  const wasOutRef = React.useRef(false);

  React.useEffect(() => {
    if (!isHeroStage) {
      wasOutRef.current = true;
    } else if (
      wasOutRef.current &&
      bootPhase === "settled" &&
      !prefersReducedMotion
    ) {
      wasOutRef.current = false;
      setReplayCount((c) => c + 1);
    }
  }, [isHeroStage, bootPhase, prefersReducedMotion]);

  const [revealedChars, setRevealedChars] = React.useState(() =>
    prefersReducedMotion || bootPhase !== "booting" ? TOTAL_TITLE_CHARS : 0,
  );

  const sectionRef = React.useCallback(
    (node) => {
      registerSection(0, node);
    },
    [registerSection],
  );

  const handleExploreClick = React.useCallback(
    (e) => {
      e.stopPropagation();
      scrollToStage(1);
    },
    [scrollToStage],
  );

  // Faithful BootScreen title typing -> morph -> settled choreography
  React.useEffect(() => {
    if (prefersReducedMotion || bootPhase === "settled") {
      setRevealedChars(TOTAL_TITLE_CHARS);
      return undefined;
    }

    if (bootPhase === "morphing") {
      setRevealedChars(TOTAL_TITLE_CHARS);
      const settleTimer = setTimeout(() => {
        setBootPhase((prev) => (prev === "morphing" ? "settled" : prev));
      }, MORPH_SETTLE_MS);
      return () => clearTimeout(settleTimer);
    }

    let cancelled = false;
    let timerId = null;

    const tick = (nextCount) => {
      if (cancelled) return;
      if (nextCount > TOTAL_TITLE_CHARS) {
        timerId = setTimeout(() => {
          if (!cancelled) {
            setBootPhase((prev) => (prev === "booting" ? "morphing" : prev));
          }
        }, POST_TITLE_HOLD_MS);
        return;
      }
      const delay = nextCount === 1 ? INITIAL_BOOT_DELAY_MS : CHAR_REVEAL_MS;
      timerId = setTimeout(() => {
        if (cancelled) return;
        setRevealedChars(nextCount);
        tick(nextCount + 1);
      }, delay);
    };

    tick(1);

    return () => {
      cancelled = true;
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [bootPhase, prefersReducedMotion, setBootPhase]);

  const isBooting = bootPhase === "booting" && !prefersReducedMotion;
  const isSettled = bootPhase === "settled" || prefersReducedMotion;
  const activeMotion = isVisible && !prefersReducedMotion;

  let runningIndex = 0;

  return (
    <section
      id="top"
      ref={sectionRef}
      data-testid="hero-boot-section"
      data-boot-phase={bootPhase}
      onClick={() => {
        if (bootPhase !== "settled") skipBootIntro();
      }}
      className="relative min-h-[100dvh] snap-start snap-always flex flex-col items-center justify-center px-4 sm:px-6 py-16 sm:py-20"
    >
      {/* Top 10% Fading Aurora Color Ribbon */}
      <HeroTopAurora active={activeMotion} />

      {/* Boot-screen colorful orbs + Aurora ribbon feathered smoothly at bottom */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden [mask-image:linear-gradient(to_bottom,black_70%,transparent_100%)]"
      >
        <AmbientBackdrop intensity="boot" active={activeMotion} />
        <AuroraBackground variant="hero" active={activeMotion} />
      </div>

      <div className="max-w-4xl mx-auto relative z-10 flex flex-col items-center text-center gap-4">
        {/* Stage 0 target anchor where larger ChoreographedEmblem lands during Boot & Hero */}
        <div
          data-testid="hero-emblem-slot"
          className="relative flex flex-col items-center justify-center mb-10 sm:mb-14"
        >
          <ChoreoAnchor stage={0} size={152} showShadow />
        </div>

        {/* Soft radial canvas wash keeping dot grid calm behind typography */}
        <div className="relative w-full max-w-3xl mx-auto px-4 sm:px-10 py-6 bg-[radial-gradient(ellipse_at_center,rgba(245,248,254,0.9)_28%,rgba(245,248,254,0.52)_60%,transparent_82%)] flex flex-col items-center">
          {/* Boot Title Typing -> Vector-Scaled Hero H1 Growth */}
          <m.div
            initial={false}
            animate={isBooting ? H1_BOOT_ANIMATE : H1_SETTLED_ANIMATE}
            transition={prefersReducedMotion ? ZERO_DURATION : H1_SPRING}
            style={H1_ORIGIN_STYLE}
          >
            <h1
              aria-label="Antigravity Toolbox"
              className="text-4xl sm:text-6xl lg:text-[64px] font-bold tracking-tight leading-[1.08] text-text-main inline-flex flex-wrap justify-center items-baseline gap-x-[0.25em]"
            >
              {TITLE_WORDS.map((word) => {
                const startOffset = runningIndex;
                runningIndex += word.text.length;
                const letters = Array.from(word.text);
                const visibleLettersCount = Math.max(
                  0,
                  revealedChars - startOffset,
                );

                return (
                  <span
                    key={word.text}
                    className="relative inline-flex items-baseline whitespace-nowrap"
                  >
                    {word.isAccent &&
                    !isBooting &&
                    revealedChars >= TOTAL_TITLE_CHARS ? (
                      <ShinyText
                        active={activeMotion}
                        className="font-extrabold"
                      >
                        {word.text}
                      </ShinyText>
                    ) : (
                      <span
                        className={cn(
                          word.isAccent
                            ? "text-accent-blue font-extrabold"
                            : "text-text-main",
                        )}
                      >
                        {letters.map((char, idx) => (
                          <span
                            key={`${word.text}-${idx}`}
                            className={cn(
                              "inline-block transition-opacity duration-100",
                              idx < visibleLettersCount
                                ? "opacity-100"
                                : "opacity-0",
                            )}
                          >
                            {char}
                          </span>
                        ))}
                      </span>
                    )}
                  </span>
                );
              })}
            </h1>
          </m.div>

          {/* Generous Spaced Subtitle Slot -> RotatingText highlights Searchable / Organized / Synced */}
          <div className="mt-8 sm:mt-10 min-h-[3rem] flex items-center justify-center w-full">
            {isSettled ? (
              <m.div
                key={`hero-subtitle-${replayCount}`}
                initial={prefersReducedMotion ? false : SUBTITLE_INITIAL}
                animate={SUBTITLE_ANIMATE}
                transition={
                  prefersReducedMotion ? ZERO_DURATION : SUBTITLE_TRANSITION
                }
                className="inline-flex flex-wrap items-center justify-center gap-x-2.5 gap-y-2 text-lg sm:text-2xl font-semibold tracking-tight"
              >
                <span className="text-text-main">Every Session.</span>
                <RotatingText
                  texts={ROTATING_WORDS}
                  effect="slide"
                  direction="up"
                  highlight={true}
                  highlightColor="#1a73e8"
                  auto={activeMotion}
                  staggerFrom="last"
                  staggerDuration={0.025}
                  splitLevelClassName="overflow-hidden pb-0.5 sm:pb-1"
                  rotationInterval={2000}
                  mainClassName="font-bold shadow-xs"
                />
              </m.div>
            ) : (
              <span className="sr-only">
                Every Session. Searchable. Organized. Synced.
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Subtle downward scroll cue arriving quickly after hero settles */}
      <m.button
        type="button"
        data-testid="hero-scroll-cue"
        onClick={handleExploreClick}
        initial={false}
        animate={isSettled ? SCROLL_CUE_VISIBLE : SCROLL_CUE_HIDDEN}
        transition={
          prefersReducedMotion
            ? ZERO_DURATION
            : isSettled
              ? SCROLL_CUE_SHOW_TRANSITION
              : SCROLL_CUE_HIDE_TRANSITION
        }
        className={cn(
          "absolute bottom-7 left-1/2 -translate-x-1/2 z-10 inline-flex flex-col items-center gap-1.5 text-xs font-medium text-text-muted hover:text-accent-blue transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue rounded-full px-3 py-1.5",
          !isSettled && "pointer-events-none",
        )}
      >
        <span>Scroll to explore</span>
        <m.span
          animate={
            activeMotion && isSettled ? SCROLL_CUE_BOUNCE : SCROLL_CUE_IDLE
          }
          transition={
            activeMotion && isSettled
              ? SCROLL_CUE_BOUNCE_TRANSITION
              : ZERO_DURATION
          }
          aria-hidden="true"
        >
          <ChevronDown className="h-4 w-4 text-accent-blue" />
        </m.span>
      </m.button>
    </section>
  );
});
