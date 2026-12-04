import * as React from "react";

/**
 * Updates a DOM overlay's radial pointer sheen directly without triggering
 * React state updates on mousemove.
 */
export function usePointerSheen(sheenRef, glowColor, radiusPx = 280) {
  const updateSheen = React.useCallback(
    (e, rectOverride) => {
      const overlay = sheenRef.current;
      if (!overlay) return;
      const rect = rectOverride ?? e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      overlay.style.background = `radial-gradient(${radiusPx}px circle at ${x}px ${y}px, ${glowColor}, transparent 72%)`;
      overlay.style.opacity = "1";
    },
    [sheenRef, glowColor, radiusPx],
  );

  const clearSheen = React.useCallback(() => {
    if (sheenRef.current) {
      sheenRef.current.style.opacity = "0";
    }
  }, [sheenRef]);

  return { updateSheen, clearSheen };
}
