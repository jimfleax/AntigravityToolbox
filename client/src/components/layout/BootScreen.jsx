import * as React from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { TypewriterEffectSmooth } from "@/components/ui/typewriter-effect";
import { AmbientBootBackdrop } from "./AmbientBootBackdrop.jsx";

const POST_TYPING_HOLD_MS = 1500;
const FADE_OUT_DURATION_S = 0.45;
const UNMOUNT_FALLBACK_MS = 550;

const BOOT_WORDS = [
  {
    text: "Antigravity",
    className: "text-[#202124] font-semibold tracking-tight",
  },
  {
    text: "Toolbox",
    className: "text-[#1a73e8] font-semibold tracking-tight",
  },
];

function BootScreenOverlay({ holdOpen = false, skipHold = false, onDismissed }) {
  const [isBooting, setIsBooting] = React.useState(true);
  const [typewriterDone, setTypewriterDone] = React.useState(false);
  const framerReduceMotion = useReducedMotion();
  const shouldReduceMotion = Boolean(
    framerReduceMotion ||
    (typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches),
  );

  // Dismiss immediately when prefers-reduced-motion is enabled (once not held open)
  React.useEffect(() => {
    if (shouldReduceMotion) {
      setTypewriterDone(true);
      if (!holdOpen) {
        setIsBooting(false);
      }
    }
  }, [shouldReduceMotion, holdOpen]);

  // Fade out 1.5s after typing completes (or immediately when skipHold is set) once not held open
  React.useEffect(() => {
    if (shouldReduceMotion || holdOpen) return undefined;

    if (skipHold) {
      setIsBooting(false);
      return undefined;
    }

    if (!typewriterDone) return undefined;

    const fadeTimer = setTimeout(() => {
      setIsBooting(false);
    }, POST_TYPING_HOLD_MS);

    return () => clearTimeout(fadeTimer);
  }, [typewriterDone, shouldReduceMotion, holdOpen, skipHold]);

  // Unmount overlay after fade-out animation finishes (with fallback for headless/jsdom)
  React.useEffect(() => {
    if (isBooting) return undefined;
    if (shouldReduceMotion) {
      onDismissed();
      return undefined;
    }
    const unmountTimer = setTimeout(onDismissed, UNMOUNT_FALLBACK_MS);
    return () => clearTimeout(unmountTimer);
  }, [isBooting, shouldReduceMotion, onDismissed]);

  const handleTypingComplete = React.useCallback(() => {
    setTypewriterDone(true);
  }, []);

  if (!isBooting && shouldReduceMotion) {
    return null;
  }

  return (
    <AnimatePresence onExitComplete={onDismissed}>
      {isBooting && (
        <motion.div
          key="app-boot-screen"
          data-testid="boot-screen-overlay"
          initial={{ opacity: 1 }}
          exit={{
            opacity: 0,
            transition: {
              duration: shouldReduceMotion ? 0 : FADE_OUT_DURATION_S,
              ease: [0.22, 1, 0.36, 1],
            },
          }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-white overflow-hidden select-none"
          aria-live="polite"
          aria-busy={isBooting}
        >
          <AmbientBootBackdrop
            shouldReduceMotion={shouldReduceMotion}
            intensity="boot"
          />

          {/* Center Floating Icon Stage */}
          <div className="relative z-10 flex flex-col items-center justify-center">
            {/* Floating Logo Container */}
            <motion.div
              initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.95 }}
              animate={
                shouldReduceMotion
                  ? { opacity: 1 }
                  : {
                      opacity: 1,
                      y: [-8, 8, -8],
                      scale: [1, 1.02, 1],
                    }
              }
              transition={{
                opacity: { duration: 0.35, ease: [0.22, 1, 0.36, 1] },
                y: { duration: 3.6, ease: "easeInOut", repeat: Infinity },
                scale: { duration: 3.6, ease: "easeInOut", repeat: Infinity },
              }}
              exit={{
                scale: 1.04,
                opacity: 0,
                filter: "blur(4px)",
                transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] },
              }}
              className="relative flex items-center justify-center"
            >
              {/* Soft Ambient Icon Glow */}
              <div className="absolute inset-0 -m-6 rounded-full bg-blue-500/15 blur-2xl pointer-events-none" />

              <img
                src="/icon-512x512.png"
                alt="Antigravity Logo"
                className="w-28 h-28 md:w-32 md:h-32 object-contain drop-shadow-sm select-none pointer-events-none"
                draggable={false}
              />
            </motion.div>

            {/* Dynamic Floor Shadow */}
            <motion.div
              animate={
                shouldReduceMotion
                  ? { opacity: 0.3, scale: 1 }
                  : {
                      scale: [0.85, 1.1, 0.85],
                      opacity: [0.2, 0.38, 0.2],
                    }
              }
              transition={{
                duration: 3.6,
                ease: "easeInOut",
                repeat: Infinity,
              }}
              exit={{
                opacity: 0,
                transition: { duration: 0.3 },
              }}
              className="w-24 h-3.5 mt-7 rounded-full bg-blue-950/20 blur-[4px] pointer-events-none"
            />

            {/* Typewriter Title */}
            <motion.div
              initial={{ opacity: 1 }}
              exit={{
                opacity: 0,
                transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] },
              }}
              className="mt-6 font-sans"
            >
              <TypewriterEffectSmooth
                words={BOOT_WORDS}
                className="text-xl md:text-2xl font-bold text-center tracking-tight"
                cursorClassName="h-5 md:h-6 bg-[#1a73e8]"
                delay={shouldReduceMotion ? 0 : 0.18}
                charDuration={shouldReduceMotion ? 0 : 0.048}
                onComplete={handleTypingComplete}
              />
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function BootScreen({ holdOpen = false, skipHold = false, onDismissed } = {}) {
  const [dismissed, setDismissed] = React.useState(false);
  const handleDismissed = React.useCallback(() => {
    setDismissed(true);
    onDismissed?.();
  }, [onDismissed]);

  if (dismissed) {
    return null;
  }

  return (
    <BootScreenOverlay
      holdOpen={holdOpen}
      skipHold={skipHold}
      onDismissed={handleDismissed}
    />
  );
}

export default BootScreen;
