import * as React from "react";
import { cn } from "../../lib/utils.js";
import { useSafeReducedMotion } from "../../lib/motion.js";

/**
 * Magic UI-inspired BorderBeam: animated light beam orbiting a rounded container.
 */
export const BorderBeam = React.memo(function BorderBeam({
  className,
  size = 110,
  duration = 8,
  borderWidth = 1.5,
  colorFrom = "#4285f4",
  colorTo = "#8430ce",
  delay = 0,
  active = true,
}) {
  const prefersReducedMotion = useSafeReducedMotion();

  const beamStyle = React.useMemo(
    () => ({
      "--size": size,
      "--duration": duration,
      "--border-width": `${borderWidth}px`,
      "--color-from": colorFrom,
      "--color-to": colorTo,
      "--delay": `-${delay}s`,
    }),
    [size, duration, borderWidth, colorFrom, colorTo, delay],
  );

  if (prefersReducedMotion) return null;

  return (
    <div
      aria-hidden="true"
      style={beamStyle}
      className={cn(
        "pointer-events-none absolute inset-0 rounded-[inherit] [border:calc(var(--border-width))_solid_transparent]",
        "![mask-clip:padding-box,border-box] ![mask-composite:intersect] [mask:linear-gradient(transparent,transparent),linear-gradient(white,white)]",
        "after:absolute after:aspect-square after:w-[calc(var(--size)*1px)] after:animate-border-beam after:[animation-delay:var(--delay)]",
        "after:[background:linear-gradient(to_left,var(--color-from),var(--color-to),transparent)]",
        "after:[offset-anchor:90%_50%] after:[offset-path:rect(0_auto_auto_0_round_calc(var(--size)*1px))]",
        !active && "animation-paused",
        className,
      )}
    />
  );
});
