import * as React from "react";
import { useAltHoldTrigger } from "../../hooks/useAltHoldTrigger.js";
import { useSettings } from "../../hooks/useSettings.js";

const GravityStage = React.lazy(() => import("./GravityStage.jsx"));

function isPrefersReducedMotion() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return Boolean(window.matchMedia("(prefers-reduced-motion: reduce)")?.matches);
}

/**
 * Dormant global controller for the hidden 3-second Alt-hold gravity easter egg.
 * Keeps zero physics/DOM-cloning code in the main bundle until triggered.
 */
export function GravityEasterEggController() {
  const [active, setActive] = React.useState(false);
  const { settings } = useSettings();

  const reduceMotion = Boolean(
    settings?.animationsEnabled === false || isPrefersReducedMotion(),
  );

  const handleTrigger = React.useCallback(() => {
    setActive((prev) => (prev ? prev : true));
  }, []);

  const handleExit = React.useCallback(() => {
    setActive(false);
  }, []);

  useAltHoldTrigger(handleTrigger, {
    holdMs: 3000,
    enabled: !active,
  });

  // Fallback Escape handler covering the async Suspense chunk-loading window
  React.useEffect(() => {
    if (!active || typeof window === "undefined") {
      return undefined;
    }

    const handleEscape = (event) => {
      if (event.key === "Escape" && !event.repeat) {
        event.preventDefault();
        event.stopImmediatePropagation?.();
        event.stopPropagation();
        setActive(false);
      }
    };

    window.addEventListener("keydown", handleEscape, { capture: true });
    return () => {
      window.removeEventListener("keydown", handleEscape, { capture: true });
    };
  }, [active]);

  if (!active) {
    return null;
  }

  return (
    <React.Suspense fallback={null}>
      <GravityStage onExit={handleExit} reduceMotion={reduceMotion} />
    </React.Suspense>
  );
}
