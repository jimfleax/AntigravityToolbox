import { useEffect, useRef } from "react";

const DEFAULT_HOLD_MS = 3000;

/**
 * Detects a continuous, uninterrupted Alt-key hold for `holdMs` milliseconds.
 * Cancels cleanly on key release, key combos (e.g. Alt+Tab, Alt+K), AltGraph,
 * pointer/mouse interactions, window blur, or document visibility loss.
 *
 * @param {() => void} onTrigger
 * @param {{ holdMs?: number, enabled?: boolean }} [options]
 */
export function useAltHoldTrigger(
  onTrigger,
  { holdMs = DEFAULT_HOLD_MS, enabled = true } = {},
) {
  const onTriggerRef = useRef(onTrigger);
  onTriggerRef.current = onTrigger;

  useEffect(() => {
    if (!enabled || typeof window === "undefined") {
      return undefined;
    }

    const state = {
      timerId: null,
      activeCode: null,
      holding: false,
    };

    const cancelHold = () => {
      if (state.timerId !== null) {
        window.clearTimeout(state.timerId);
        state.timerId = null;
      }
      state.activeCode = null;
      state.holding = false;
    };

    const handleKeyDown = (event) => {
      const isAltGraph =
        event.key === "AltGraph" ||
        Boolean(event.getModifierState?.("AltGraph"));

      if (state.holding) {
        const isPureAltRepeat =
          event.key === "Alt" &&
          event.repeat &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.shiftKey &&
          !isAltGraph;

        if (isPureAltRepeat) {
          return;
        }

        // Any other key (Alt+Tab, Alt+K, Shift, etc.) aborts the hold
        cancelHold();
        return;
      }

      const isValidInitialAlt =
        event.key === "Alt" &&
        !event.repeat &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey &&
        !isAltGraph;

      if (!isValidInitialAlt) {
        return;
      }

      state.activeCode = event.code || null;
      state.holding = true;
      state.timerId = window.setTimeout(() => {
        cancelHold();
        onTriggerRef.current?.();
      }, holdMs);
    };

    const handleKeyUp = (event) => {
      if (!state.holding) {
        return;
      }

      if (
        event.key === "Alt" ||
        event.key === "AltGraph" ||
        (state.activeCode && event.code === state.activeCode)
      ) {
        cancelHold();
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        cancelHold();
      }
    };

    window.addEventListener("keydown", handleKeyDown, { capture: true });
    window.addEventListener("keyup", handleKeyUp, { capture: true });
    window.addEventListener("pointerdown", cancelHold, { capture: true });
    window.addEventListener("mousedown", cancelHold, { capture: true });
    window.addEventListener("contextmenu", cancelHold, { capture: true });
    window.addEventListener("blur", cancelHold);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelHold();
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
      window.removeEventListener("keyup", handleKeyUp, { capture: true });
      window.removeEventListener("pointerdown", cancelHold, { capture: true });
      window.removeEventListener("mousedown", cancelHold, { capture: true });
      window.removeEventListener("contextmenu", cancelHold, { capture: true });
      window.removeEventListener("blur", cancelHold);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [holdMs, enabled]);
}
