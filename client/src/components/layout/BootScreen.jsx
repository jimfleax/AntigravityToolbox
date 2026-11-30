import * as React from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { TypewriterEffectSmooth } from "@/components/ui/typewriter-effect";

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

function BootScreenOverlay({ onDismissed }) {
  const [isBooting, setIsBooting] = React.useState(true);
  const [typewriterDone, setTypewriterDone] = React.useState(false);
  const framerReduceMotion = useReducedMotion();
  const shouldReduceMotion = Boolean(
    framerReduceMotion ||
    (typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches),
  );

  // Dismiss immediately when prefers-reduced-motion is enabled
  React.useEffect(() => {
    if (shouldReduceMotion) {
      setTypewriterDone(true);
      setIsBooting(false);
    }
  }, [shouldReduceMotion]);

  // Fade out exactly 1.5s after typing has fully completed
  React.useEffect(() => {
    if (!typewriterDone || shouldReduceMotion) return undefined;

    const fadeTimer = setTimeout(() => {
      setIsBooting(false);
    }, POST_TYPING_HOLD_MS);

    return () => clearTimeout(fadeTimer);
  }, [typewriterDone, shouldReduceMotion]);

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
          {/* Ambient Glassmorphism Gradient Layer */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden">
            {/* Google Blue Gradient Orb */}
            <motion.div
              animate={
                shouldReduceMotion
                  ? { opacity: 0.25 }
                  : {
                      x: [-30, 25, -30],
                      y: [-25, 20, -25],
                      scale: [1, 1.1, 1],
                      opacity: [0.22, 0.32, 0.22],
                    }
              }
              transition={{
                duration: 9,
                ease: "easeInOut",
                repeat: Infinity,
              }}
              className="absolute -top-24 -left-24 w-[520px] h-[520px] rounded-full bg-gradient-to-br from-blue-400/40 via-blue-500/25 to-transparent blur-[110px]"
            />

            {/* Google Purple / Violet Gradient Orb */}
            <motion.div
              animate={
                shouldReduceMotion
                  ? { opacity: 0.22 }
                  : {
                      x: [35, -25, 35],
                      y: [30, -20, 30],
                      scale: [1.08, 0.95, 1.08],
                      opacity: [0.2, 0.3, 0.2],
                    }
              }
              transition={{
                duration: 11,
                ease: "easeInOut",
                repeat: Infinity,
              }}
              className="absolute -bottom-28 -right-24 w-[480px] h-[480px] rounded-full bg-gradient-to-tl from-purple-500/35 via-indigo-500/25 to-transparent blur-[110px]"
            />

            {/* Soft Cyan Ambient Center Glow */}
            <motion.div
              animate={
                shouldReduceMotion
                  ? { opacity: 0.18 }
                  : {
                      x: [-15, 20, -15],
                      y: [15, -25, 15],
                      scale: [0.95, 1.05, 0.95],
                      opacity: [0.15, 0.25, 0.15],
                    }
              }
              transition={{
                duration: 8,
                ease: "easeInOut",
                repeat: Infinity,
              }}
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[420px] h-[420px] rounded-full bg-gradient-to-tr from-sky-400/30 via-blue-300/20 to-transparent blur-[100px]"
            />

            {/* Frosted Glass Backdrop Diffusion */}
            <div className="absolute inset-0 backdrop-blur-[50px] bg-white/40" />
          </div>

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

export function BootScreen() {
  const [dismissed, setDismissed] = React.useState(false);
  const handleDismissed = React.useCallback(() => setDismissed(true), []);

  if (dismissed) {
    return null;
  }

  return <BootScreenOverlay onDismissed={handleDismissed} />;
}

export default BootScreen;
