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
  const stageMountedRef = React.useRef(false);
  const { settings } = useSettings();

  const reduceMotion = Boolean(
    settings?.animationsEnabled === false || isPrefersReducedMotion(),
  );

  const handleTrigger = React.useCallback(() => {
    setActive((prev) => (prev ? prev : true));
  }, []);

  const handleStageReady = React.useCallback(() => {
    stageMountedRef.current = true;
  }, []);

  const handleExit = React.useCallback(() => {
    stageMountedRef.current = false;
    setActive(false);
  }, []);

  useAltHoldTrigger(handleTrigger, {
    holdMs: 3000,
    enabled: !active,
  });

  // Fallback Escape handler covering ONLY the async Suspense chunk-loading window
  React.useEffect(() => {
    if (!active || typeof window === "undefined") {
      return undefined;
    }

    const handleEscape = (event) => {
      if (stageMountedRef.current) return;
      if (event.key === "Escape" && !event.repeat) {
        event.preventDefault();
        event.stopImmediatePropagation?.();
        event.stopPropagation();
        setActive(false);
      }
    };

    window.addEventListener("keydown", handleEscape, { capture: true });
    return () => {
      stageMountedRef.current = false;
      window.removeEventListener("keydown", handleEscape, { capture: true });
    };
  }, [active]);

  if (!active) {
    return null;
  }

  return (
    <React.Suspense fallback={null}>
      <GravityStage
        onReady={handleStageReady}
        onExit={handleExit}
        reduceMotion={reduceMotion}
      />
    </React.Suspense>
  );
}
