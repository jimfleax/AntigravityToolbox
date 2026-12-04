import * as React from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "../../lib/utils.js";

/**
 * Shared clipboard copy button with unmount-safe reset timer used across
 * terminal and code preview cards.
 */
export const CopyButton = React.memo(function CopyButton({
  text,
  className,
  resetDelayMs = 1800,
}) {
  const [copied, setCopied] = React.useState(false);
  const timerRef = React.useRef(null);

  React.useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = React.useCallback(async () => {
    if (!text) return;
    try {
      await navigator.clipboard?.writeText?.(text);
      setCopied(true);
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setCopied(false);
      }, resetDelayMs);
    } catch {
      // Ignore clipboard failures
    }
  }, [text, resetDelayMs]);

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={cn(
        "inline-flex items-center gap-1 text-[11px] font-mono px-2 py-1 rounded-md border border-border-subtle bg-white text-text-muted hover:text-accent-blue hover:border-accent-blue-border transition-colors cursor-pointer",
        className,
      )}
    >
      {copied ? (
        <>
          <Check className="h-3 w-3 text-presence-active" />
          <span className="text-presence-active">Copied</span>
        </>
      ) : (
        <>
          <Copy className="h-3 w-3" />
          <span>Copy</span>
        </>
      )}
    </button>
  );
});
