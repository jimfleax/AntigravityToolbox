import * as React from "react";
import { useReducedMotion } from "framer-motion";

export const EASE_OUT_EXPO = [0.22, 1, 0.36, 1];
export const BEAM_EASE = [0.16, 1, 0.3, 1];

export const SECTION_HEADER_INITIAL = { opacity: 0, y: 12 };
export const SECTION_HEADER_VISIBLE = { opacity: 1, y: 0 };
export const SECTION_HEADER_TRANSITION = { duration: 0.24, ease: EASE_OUT_EXPO };
export const ZERO_DURATION = { duration: 0 };

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Resolves reduced-motion preference across both Framer Motion and direct
 * matchMedia (so runtime test mocks immediately take effect).
 */
export function useSafeReducedMotion() {
  const framerReducedMotion = useReducedMotion();
  return Boolean(
    framerReducedMotion ||
      (typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches),
  );
}

/**
 * Tracks browser tab visibility so background tabs pause JS/SVG motion loops.
 */
export function useDocumentVisible() {
  const [visible, setVisible] = React.useState(() =>
    typeof document === "undefined" ? true : document.visibilityState !== "hidden",
  );

  React.useEffect(() => {
    if (typeof document === "undefined") return undefined;
    const handleVisibility = () => {
      setVisible(document.visibilityState !== "hidden");
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  return visible;
}

/**
 * Shared ResizeObserver + window resize subscription returning latest
 * callback without re-registering observers when dependencies stabilize.
 */
export function useObservedElementResize(containerRef, onMeasure) {
  const measureRef = React.useRef(onMeasure);
  measureRef.current = onMeasure;

  React.useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const run = () => measureRef.current?.();
    run();

    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(run) : null;
    if (ro && containerRef?.current) {
      ro.observe(containerRef.current);
    }

    window.addEventListener("resize", run, { passive: true });
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", run);
    };
  }, [containerRef]);
}
