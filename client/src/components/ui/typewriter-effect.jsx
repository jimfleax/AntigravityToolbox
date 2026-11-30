import * as React from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

/**
 * Smooth character-by-character typewriter with pre-measured layout stability,
 * subtle per-glyph entrance, and a soft-blinking caret.
 */
export function TypewriterEffectSmooth({
  words = [],
  className,
  cursorClassName,
  delay = 0.18,
  charDuration = 0.048,
  onComplete
}) {
  const chars = React.useMemo(() => {
    const result = [];
    words.forEach((word, wordIdx) => {
      const letters = Array.from(word.text || '');
      letters.forEach((char, charIdx) => {
        result.push({
          key: `${wordIdx}-${charIdx}`,
          char,
          className: word.className,
          isSpace: char === ' '
        });
      });
      if (wordIdx < words.length - 1) {
        result.push({
          key: `${wordIdx}-space`,
          char: '\u00A0',
          className: word.className,
          isSpace: true
        });
      }
    });
    return result;
  }, [words]);

  const [visibleCount, setVisibleCount] = React.useState(0);
  const [isComplete, setIsComplete] = React.useState(false);
  const onCompleteRef = React.useRef(onComplete);
  onCompleteRef.current = onComplete;

  React.useEffect(() => {
    setVisibleCount(0);
    setIsComplete(false);

    if (chars.length === 0) {
      setIsComplete(true);
      onCompleteRef.current?.();
      return undefined;
    }

    let cancelled = false;
    let timerId = null;
    const baseMs = Math.max(16, charDuration * 1000);

    const scheduleNext = (nextIndex) => {
      if (cancelled) return;

      if (nextIndex > chars.length) {
        setIsComplete(true);
        onCompleteRef.current?.();
        return;
      }

      const prevChar = nextIndex > 1 ? chars[nextIndex - 2] : null;
      const isEdge = nextIndex <= 2 || nextIndex >= chars.length - 1;
      const stepMs =
        nextIndex === 1
          ? Math.max(0, delay * 1000)
          : prevChar?.isSpace
            ? baseMs * 1.9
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
  }, [chars, delay, charDuration]);

  return (
    <div
      className={cn(
        'relative inline-flex items-center justify-center font-bold tracking-tight select-none',
        className
      )}
      aria-label={chars.map((c) => c.char).join('')}
    >
      {/* Pre-measured invisible layer prevents horizontal jitter while typing */}
      <span className="invisible whitespace-pre pointer-events-none" aria-hidden="true">
        {chars.map((item) => (
          <span key={`measure-${item.key}`} className={item.className}>
            {item.char}
          </span>
        ))}
        <span className="inline-block w-[3px] ml-1" />
      </span>

      {/* Active typed text + caret anchored to exact final left edge */}
      <span className="absolute inset-0 flex items-center justify-start whitespace-pre">
        {chars.slice(0, visibleCount).map((item) => (
          <motion.span
            key={item.key}
            initial={{ opacity: 0, y: 2 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.11, ease: [0.22, 1, 0.36, 1] }}
            className={cn('inline-block', item.className)}
          >
            {item.char}
          </motion.span>
        ))}

        <motion.span
          aria-hidden="true"
          animate={
            isComplete
              ? { opacity: [1, 0.15, 1] }
              : { opacity: 1 }
          }
          transition={
            isComplete
              ? { duration: 0.9, ease: 'easeInOut', repeat: Infinity }
              : { duration: 0.1 }
          }
          className={cn(
            'inline-block ml-1 rounded-full w-[2.5px] h-[1.15em] bg-[#1a73e8] shadow-[0_0_8px_rgba(26,115,232,0.4)]',
            cursorClassName
          )}
        />
      </span>
    </div>
  );
}

export default TypewriterEffectSmooth;
