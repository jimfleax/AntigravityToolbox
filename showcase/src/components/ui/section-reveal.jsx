import * as React from "react";
import { m } from "framer-motion";
import {
  SECTION_HEADER_INITIAL,
  SECTION_HEADER_TRANSITION,
  SECTION_HEADER_VISIBLE,
  ZERO_DURATION,
  useSafeReducedMotion,
} from "../../lib/motion.js";

/**
 * Shared section header reveal wrapper synced to ChoreoAnchor settle state.
 */
export const SectionReveal = React.memo(function SectionReveal({
  settled,
  className,
  children,
}) {
  const prefersReducedMotion = useSafeReducedMotion();

  return (
    <m.div
      initial={prefersReducedMotion ? false : SECTION_HEADER_INITIAL}
      animate={settled ? SECTION_HEADER_VISIBLE : SECTION_HEADER_INITIAL}
      transition={prefersReducedMotion ? ZERO_DURATION : SECTION_HEADER_TRANSITION}
      className={className}
    >
      {children}
    </m.div>
  );
});
