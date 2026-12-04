import * as React from "react";
import { m } from "framer-motion";
import { ZERO_DURATION, useSafeReducedMotion } from "../../lib/motion.js";

const ORBS = [
  {
    key: "blue",
    className:
      "absolute -top-24 -left-24 w-[520px] h-[520px] rounded-full bg-gradient-to-br from-blue-400/40 via-blue-500/25 to-transparent blur-[110px]",
    subtleStatic: { opacity: 0.16, x: 0, y: 0, scale: 1 },
    bootStatic: { opacity: 0.24, x: 0, y: 0, scale: 1 },
    subtleMotion: {
      x: [-30, 25, -30],
      y: [-25, 20, -25],
      scale: [1, 1.08, 1],
      opacity: [0.14, 0.22, 0.14],
    },
    bootMotion: {
      x: [-30, 25, -30],
      y: [-25, 20, -25],
      scale: [1, 1.08, 1],
      opacity: [0.22, 0.3, 0.22],
    },
    transition: { duration: 9, ease: "easeInOut", repeat: Infinity },
  },
  {
    key: "purple",
    className:
      "absolute -bottom-28 -right-24 w-[480px] h-[480px] rounded-full bg-gradient-to-tl from-purple-500/35 via-indigo-500/25 to-transparent blur-[110px]",
    subtleStatic: { opacity: 0.14, x: 0, y: 0, scale: 1 },
    bootStatic: { opacity: 0.2, x: 0, y: 0, scale: 1 },
    subtleMotion: {
      x: [35, -25, 35],
      y: [30, -20, 30],
      scale: [1.06, 0.96, 1.06],
      opacity: [0.12, 0.2, 0.12],
    },
    bootMotion: {
      x: [35, -25, 35],
      y: [30, -20, 30],
      scale: [1.06, 0.96, 1.06],
      opacity: [0.2, 0.28, 0.2],
    },
    transition: { duration: 11, ease: "easeInOut", repeat: Infinity },
  },
  {
    key: "sky",
    className:
      "absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[420px] h-[420px] rounded-full bg-gradient-to-tr from-sky-400/30 via-blue-300/20 to-transparent blur-[100px]",
    subtleStatic: { opacity: 0.12, x: 0, y: 0, scale: 1 },
    bootStatic: { opacity: 0.18, x: 0, y: 0, scale: 1 },
    subtleMotion: {
      x: [-15, 20, -15],
      y: [15, -25, 15],
      scale: [0.95, 1.05, 0.95],
      opacity: [0.1, 0.16, 0.1],
    },
    bootMotion: {
      x: [-15, 20, -15],
      y: [15, -25, 15],
      scale: [0.95, 1.05, 0.95],
      opacity: [0.15, 0.24, 0.15],
    },
    transition: { duration: 8, ease: "easeInOut", repeat: Infinity },
  },
];

/**
 * Shared ambient orb backdrop paused automatically when offscreen.
 */
export const AmbientBackdrop = React.memo(function AmbientBackdrop({
  intensity = "subtle",
  active = true,
}) {
  const prefersReducedMotion = useSafeReducedMotion();
  const isSubtle = intensity === "subtle";
  const scrimClass = isSubtle ? "bg-canvas/70" : "bg-white/40";
  const shouldAnimate = active && !prefersReducedMotion;

  return (
    <div
      className="absolute inset-0 pointer-events-none overflow-hidden"
      aria-hidden="true"
    >
      {ORBS.map((orb) => {
        const staticTarget = isSubtle ? orb.subtleStatic : orb.bootStatic;
        const motionTarget = isSubtle ? orb.subtleMotion : orb.bootMotion;
        return (
          <m.div
            key={orb.key}
            animate={shouldAnimate ? motionTarget : staticTarget}
            transition={shouldAnimate ? orb.transition : ZERO_DURATION}
            className={orb.className}
          />
        );
      })}

      <div className={`absolute inset-0 ${scrimClass}`} />
    </div>
  );
});
