import * as React from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { useIsFetching } from '@tanstack/react-query';
import { TypewriterEffectSmooth } from '@/components/ui/typewriter-effect';

export function BootScreen() {
  const [isBooting, setIsBooting] = React.useState(true);
  const [typewriterDone, setTypewriterDone] = React.useState(false);
  const [readyToDismiss, setReadyToDismiss] = React.useState(false);
  const isFetching = useIsFetching();
  const shouldReduceMotion = useReducedMotion();

  // 1. Once the typewriter finishes, wait 0.5s before allowing fade out
  React.useEffect(() => {
    if (typewriterDone) {
      const waitTimer = setTimeout(() => {
        setReadyToDismiss(true);
      }, 500); // 0.5s pause after typewriter completes
      return () => clearTimeout(waitTimer);
    }
  }, [typewriterDone]);

  // 2. Safety fallbacks:
  React.useEffect(() => {
    // Generous fallback (3.5s) in case onComplete didn't fire due to background tab
    const typingFallbackTimer = setTimeout(() => {
      setTypewriterDone(true);
    }, 3500);

    // Hard ceiling safety fallback (5.0s) so the screen never hangs
    const safetyTimer = setTimeout(() => {
      setIsBooting(false);
    }, 5000);

    return () => {
      clearTimeout(typingFallbackTimer);
      clearTimeout(safetyTimer);
    };
  }, []);

  // 3. Dismiss once the 0.5s post-typewriter wait has elapsed and initial queries have finished
  React.useEffect(() => {
    if (readyToDismiss && isFetching === 0) {
      setIsBooting(false);
    }
  }, [readyToDismiss, isFetching]);

  return (
    <AnimatePresence>
      {isBooting && (
        <motion.div
          key="app-boot-screen"
          initial={{ opacity: 1 }}
          exit={{
            opacity: 0,
            transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] }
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
                      opacity: [0.22, 0.32, 0.22]
                    }
              }
              transition={{
                duration: 9,
                ease: 'easeInOut',
                repeat: Infinity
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
                      opacity: [0.2, 0.3, 0.2]
                    }
              }
              transition={{
                duration: 11,
                ease: 'easeInOut',
                repeat: Infinity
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
                      opacity: [0.15, 0.25, 0.15]
                    }
              }
              transition={{
                duration: 8,
                ease: 'easeInOut',
                repeat: Infinity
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
              animate={
                shouldReduceMotion
                  ? {}
                  : {
                      y: [-12, 12, -12],
                      scale: [1, 1.025, 1]
                    }
              }
              transition={{
                duration: 3.4,
                ease: 'easeInOut',
                repeat: Infinity
              }}
              exit={{
                scale: 1.06,
                opacity: 0,
                filter: 'blur(6px)',
                transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] }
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
                      scale: [0.82, 1.15, 0.82],
                      opacity: [0.2, 0.42, 0.2]
                    }
              }
              transition={{
                duration: 3.4,
                ease: 'easeInOut',
                repeat: Infinity
              }}
              exit={{
                opacity: 0,
                transition: { duration: 0.3 }
              }}
              className="w-24 h-3.5 mt-7 rounded-full bg-blue-950/20 blur-[4px] pointer-events-none"
            />

            {/* Typewriter Title */}
            <motion.div
              initial={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } }}
              className="mt-6 font-sans"
            >
              <TypewriterEffectSmooth
                words={[
                  {
                    text: 'Antigravity',
                    className: 'text-[#202124] dark:text-[#202124] font-semibold tracking-tight'
                  },
                  {
                    text: 'Toolbox',
                    className: 'text-[#1a73e8] dark:text-[#1a73e8] font-semibold tracking-tight'
                  }
                ]}
                className="text-xl md:text-2xl font-bold text-center tracking-tight"
                cursorClassName="h-5 md:h-6 bg-[#1a73e8]"
                duration={shouldReduceMotion ? 0 : 1.6}
                delay={shouldReduceMotion ? 0 : 0.15}
                onComplete={() => setTypewriterDone(true)}
              />
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default BootScreen;
