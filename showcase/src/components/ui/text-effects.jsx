import * as React from "react";
import { cn } from "../../lib/utils.js";
import { useSafeReducedMotion } from "../../lib/motion.js";

/**
 * ReactBits-inspired ShinyText tuned to the exact #1a73e8 / #1557b0 brand shade.
 */
export const ShinyText = React.memo(function ShinyText({
  children,
  active = true,
  className,
}) {
  const prefersReducedMotion = useSafeReducedMotion();

  if (prefersReducedMotion) {
    return (
      <span className={cn("text-accent-blue", className)}>{children}</span>
    );
  }

  return (
    <span
      className={cn(
        "relative inline-block bg-clip-text text-transparent bg-[length:220%_100%] animate-shiny-text",
        "bg-gradient-to-r from-[#1557b0] via-[#1a73e8] to-[#1557b0]",
        !active && "animation-paused",
        className,
      )}
    >
      {children}
    </span>
  );
});
