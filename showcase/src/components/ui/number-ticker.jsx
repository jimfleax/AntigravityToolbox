import * as React from "react";
import { cn } from "../../lib/utils.js";
import { useSafeReducedMotion } from "../../lib/motion.js";

/**
 * Magic UI-inspired NumberTicker triggered once visible in viewport.
 */
export const NumberTicker = React.memo(function NumberTicker({
  value = 0,
  suffix = "",
  prefix = "",
  duration = 560,
  active = true,
  className,
}) {
  const prefersReducedMotion = useSafeReducedMotion();
  const ref = React.useRef(null);
  const [displayValue, setDisplayValue] = React.useState(
    prefersReducedMotion ? value : 0,
  );
  const hasAnimatedRef = React.useRef(false);

  React.useEffect(() => {
    if (prefersReducedMotion) {
      setDisplayValue(value);
      return undefined;
    }

    if (!active) {
      hasAnimatedRef.current = false;
      setDisplayValue(0);
      return undefined;
    }

    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setDisplayValue(value);
      return undefined;
    }

    let rafId = null;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !hasAnimatedRef.current) {
          hasAnimatedRef.current = true;
          const start = performance.now();

          const step = (now) => {
            const elapsed = now - start;
            const progress = Math.min(1, elapsed / duration);
            const eased = 1 - Math.pow(1 - progress, 3);
            setDisplayValue(Math.round(eased * value));
            if (progress < 1) {
              rafId = requestAnimationFrame(step);
            } else {
              setDisplayValue(value);
            }
          };

          rafId = requestAnimationFrame(step);
          observer.disconnect();
        }
      },
      { threshold: 0.2 },
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [value, duration, active, prefersReducedMotion]);

  return (
    <span ref={ref} className={cn("font-mono tabular-nums", className)}>
      {`${prefix}${displayValue.toLocaleString()}${suffix}`}
    </span>
  );
});
