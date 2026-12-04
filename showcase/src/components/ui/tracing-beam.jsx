import * as React from "react";
import { motion, useScroll, useSpring, useTransform, useReducedMotion } from "framer-motion";
import { cn } from "../../lib/utils.js";

/**
 * Aceternity UI-inspired TracingBeam adapted with Google Blue -> Purple -> Green gradient.
 */
export function TracingBeam({ children, className }) {
  const prefersReducedMotion = useReducedMotion();
  const ref = React.useRef(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 75%", "end 65%"],
  });

  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 32,
  });

  const beamScale = useTransform(smoothProgress, [0, 1], [0, 1]);

  return (
    <div ref={ref} className={cn("relative pl-8 sm:pl-10", className)}>
      {/* Vertical track */}
      <div
        aria-hidden="true"
        className="absolute left-3 sm:left-4 top-2 bottom-2 w-[2px] rounded-full bg-border-subtle overflow-hidden"
      >
        <motion.div
          style={{
            scaleY: prefersReducedMotion ? 1 : beamScale,
            transformOrigin: "top",
          }}
          className="w-full h-full bg-gradient-to-b from-google-blue via-accent-purple to-google-green"
        />
      </div>

      {/* Top anchor dot */}
      <div
        aria-hidden="true"
        className="absolute left-[7px] sm:left-[11px] top-1.5 w-3.5 h-3.5 rounded-full border-2 border-accent-blue bg-white shadow-xs"
      />

      {children}
    </div>
  );
}
