import * as React from "react";
import { m } from "framer-motion";
import { Terminal as TerminalIcon } from "lucide-react";
import { cn } from "../../lib/utils.js";
import { ZERO_DURATION, useSafeReducedMotion } from "../../lib/motion.js";
import { CopyButton } from "./copy-button.jsx";

const SPAN_HIDDEN = { opacity: 0, y: 4 };
const SPAN_VISIBLE = { opacity: 1, y: 0 };

/**
 * Magic UI-inspired Terminal container styled cleanly for the showcase.
 */
export const Terminal = React.memo(function Terminal({
  title = "antigravity-hub — zsh",
  copyText,
  children,
  className,
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border-subtle/90 bg-white/80 backdrop-blur-md shadow-md overflow-hidden",
        className,
      )}
    >
      <div className="flex items-center justify-between px-4 py-2.5 bg-surface-hover/85 border-b border-border-subtle">
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5" aria-hidden="true">
            <span className="w-2.5 h-2.5 rounded-full bg-google-red/85" />
            <span className="w-2.5 h-2.5 rounded-full bg-google-yellow/85" />
            <span className="w-2.5 h-2.5 rounded-full bg-google-green/85" />
          </span>
          <span className="ml-2 inline-flex items-center gap-1.5 text-[11px] font-mono text-text-muted font-medium">
            <TerminalIcon className="h-3.5 w-3.5 text-accent-blue" />
            {title}
          </span>
        </div>

        {copyText && <CopyButton text={copyText} />}
      </div>

      <pre className="p-4 sm:p-5 text-xs sm:text-[13px] font-mono leading-relaxed overflow-x-auto bg-white/65 text-text-main">
        <code className="grid gap-y-1.5">{children}</code>
      </pre>
    </div>
  );
});

export const TypingAnimation = React.memo(function TypingAnimation({
  children,
  delay = 0,
  active = true,
  className,
}) {
  const prefersReducedMotion = useSafeReducedMotion();
  const text = typeof children === "string" ? children : String(children ?? "");
  const [displayed, setDisplayed] = React.useState(
    prefersReducedMotion ? text : "",
  );

  React.useEffect(() => {
    if (prefersReducedMotion) {
      setDisplayed(text);
      return undefined;
    }
    if (!active) {
      setDisplayed("");
      return undefined;
    }
    setDisplayed("");
    let i = 0;
    let intervalId = null;
    const timeoutId = setTimeout(() => {
      intervalId = setInterval(() => {
        i += 1;
        setDisplayed(text.slice(0, i));
        if (i >= text.length) {
          clearInterval(intervalId);
        }
      }, 16);
    }, delay);

    return () => {
      clearTimeout(timeoutId);
      if (intervalId) clearInterval(intervalId);
    };
  }, [text, delay, active, prefersReducedMotion]);

  return (
    <span className={cn("font-mono font-semibold text-text-main", className)}>
      {displayed}
    </span>
  );
});

export const AnimatedSpan = React.memo(function AnimatedSpan({
  children,
  delay = 0,
  active = true,
  className,
}) {
  const prefersReducedMotion = useSafeReducedMotion();
  const shouldShow = prefersReducedMotion || active;

  const transition = React.useMemo(
    () =>
      prefersReducedMotion
        ? ZERO_DURATION
        : {
            duration: 0.18,
            delay: shouldShow ? delay / 1000 : 0,
          },
    [prefersReducedMotion, shouldShow, delay],
  );

  return (
    <m.span
      initial={prefersReducedMotion ? false : SPAN_HIDDEN}
      animate={shouldShow ? SPAN_VISIBLE : SPAN_HIDDEN}
      transition={transition}
      className={cn("block font-mono", className)}
    >
      {children}
    </m.span>
  );
});
