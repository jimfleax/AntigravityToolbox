import * as React from "react";
import { motion } from "framer-motion";
import { cn } from "../../lib/utils.js";
import { useSafeReducedMotion } from "../../lib/motion.js";

/**
 * Smooth character-by-character typewriter with identical word-group geometry
 * in both measurement and visible layers, binding the caret to the final word
 * so it never wraps onto a new line after typing completes.
 */
export function TypewriterEffectSmooth({
  words = [],
  className,
  cursorClassName,
  delay = 0.22,
  charDuration = 0.038,
  onComplete,
}) {
  const prefersReducedMotion = useSafeReducedMotion();

  const { wordGroups, totalChars } = React.useMemo(() => {
    let cursor = 0;
    const groups = words.map((word, wordIdx) => {
      const letters = Array.from(word.text || "").map((char, charIdx) => {
        const item = {
          key: `${wordIdx}-${charIdx}`,
          char,
          globalIndex: cursor,
        };
        cursor += 1;
        return item;
      });
      return {
        key: `word-${wordIdx}`,
        className: word.className,
        letters,
      };
    });
    return { wordGroups: groups, totalChars: cursor };
  }, [words]);

  const [visibleCount, setVisibleCount] = React.useState(
    prefersReducedMotion ? totalChars : 0,
  );
  const [isComplete, setIsComplete] = React.useState(prefersReducedMotion);
  const onCompleteRef = React.useRef(onComplete);
  onCompleteRef.current = onComplete;

  React.useEffect(() => {
    if (prefersReducedMotion) {
      setVisibleCount(totalChars);
      setIsComplete(true);
      onCompleteRef.current?.();
      return undefined;
    }

    setVisibleCount(0);
    setIsComplete(false);

    if (totalChars === 0) {
      setIsComplete(true);
      onCompleteRef.current?.();
      return undefined;
    }

    let cancelled = false;
    let timerId = null;
    const baseMs = Math.max(16, charDuration * 1000);

    const scheduleNext = (nextIndex) => {
      if (cancelled) return;
      if (nextIndex > totalChars) {
        setIsComplete(true);
        onCompleteRef.current?.();
        return;
      }

      const isEdge = nextIndex <= 2 || nextIndex >= totalChars - 1;
      const stepMs =
        nextIndex === 1
          ? Math.max(0, delay * 1000)
          : isEdge
            ? baseMs * 1.15
            : baseMs * 0.92;

      timerId = setTimeout(() => {
        if (cancelled) return;
        setVisibleCount(nextIndex);
        scheduleNext(nextIndex + 1);
      }, stepMs);
    };

    scheduleNext(1);

    return () => {
      cancelled = true;
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [totalChars, delay, charDuration, prefersReducedMotion]);

  const fullLabel = React.useMemo(
    () => words.map((w) => w.text || "").join(" "),
    [words],
  );

  const activeCaretGroupIdx = React.useMemo(() => {
    if (wordGroups.length === 0) return -1;
    if (visibleCount >= totalChars) return wordGroups.length - 1;
    if (visibleCount <= 0) return 0;
    let active = 0;
    for (let i = 0; i < wordGroups.length; i += 1) {
      const firstIdx = wordGroups[i].letters[0]?.globalIndex;
      if (firstIdx !== undefined && firstIdx < visibleCount) {
        active = i;
      }
    }
    return active;
  }, [wordGroups, visibleCount, totalChars]);

  return (
    <div
      className={cn(
        "relative inline-flex items-center justify-center font-semibold tracking-tight select-none",
        className,
      )}
      aria-label={fullLabel}
    >
      {/* Pre-measured invisible layer with identical word containers & caret */}
      <span
        className="invisible inline-flex flex-wrap sm:flex-nowrap items-center justify-center gap-x-[0.28em] pointer-events-none"
        aria-hidden="true"
      >
        {wordGroups.map((group, groupIdx) => (
          <span
            key={`measure-${group.key}`}
            className={cn("inline-flex items-center whitespace-nowrap", group.className)}
          >
            {group.letters.map((item) => (
              <span key={`m-${item.key}`} className="inline-block">
                {item.char}
              </span>
            ))}
            {groupIdx === wordGroups.length - 1 && (
              <span className="inline-block ml-1.5 w-[2.5px] h-[1.05em]" />
            )}
          </span>
        ))}
      </span>

      {/* Active typed text + caret locked inline to the active/final word */}
      <span
        data-testid="typewriter-visible-layer"
        className="absolute inset-0 inline-flex flex-wrap sm:flex-nowrap items-center justify-center gap-x-[0.28em]"
      >
        {wordGroups.map((group, groupIdx) => {
          if (groupIdx > activeCaretGroupIdx) return null;

          return (
            <span
              key={group.key}
              className={cn(
                "inline-flex items-center whitespace-nowrap",
                group.className,
              )}
            >
              {group.letters.map((item) =>
                item.globalIndex < visibleCount ? (
                  <motion.span
                    key={item.key}
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 2 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.1, ease: [0.22, 1, 0.36, 1] }}
                    className="inline-block"
                  >
                    {item.char}
                  </motion.span>
                ) : null,
              )}

              {groupIdx === activeCaretGroupIdx && (
                <motion.span
                  data-testid="typewriter-caret"
                  aria-hidden="true"
                  animate={
                    isComplete && !prefersReducedMotion
                      ? { opacity: [1, 0.15, 1] }
                      : { opacity: 1 }
                  }
                  transition={
                    isComplete && !prefersReducedMotion
                      ? { duration: 0.95, ease: "easeInOut", repeat: Infinity }
                      : { duration: 0.1 }
                  }
                  className={cn(
                    "inline-block shrink-0 ml-1.5 rounded-full w-[2.5px] h-[1.05em] bg-accent-blue shadow-[0_0_8px_rgba(26,115,232,0.35)]",
                    cursorClassName,
                  )}
                />
              )}
            </span>
          );
        })}
      </span>
    </div>
  );
}
