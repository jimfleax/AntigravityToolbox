import * as React from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Brain, ChevronDown, Copy, Check, Cpu, Clock } from "lucide-react";
import { useSettings } from "../../hooks/useSettings.js";
import { useContextMenu } from "../ui/context-menu.jsx";
import { cn } from "../../lib/utils.js";

/**
 * ThoughtLine: Specialized AI reasoning trace header & collapsible drawer
 * for agent thoughts and internal chain-of-thought traces.
 *
 * Props:
 * - thinking: string | string[] (reasoning text or array of step thoughts)
 * - isExpanded: boolean
 * - defaultExpanded: boolean
 * - onToggle: () => void
 * - duration: string | number (optional elapsed time)
 * - tokens: number (optional token count)
 * - className: string
 */
export const ThoughtLine = React.memo(function ThoughtLine({
  thinking,
  isExpanded: controlledExpanded,
  defaultExpanded = false,
  onToggle,
  duration,
  tokens,
  className,
}) {
  const { settings } = useSettings();
  const { openContextMenu } = useContextMenu();
  const prefersReducedMotion = useReducedMotion();
  const disableMotion =
    prefersReducedMotion || settings?.animationsEnabled === false;
  const [internalExpanded, setInternalExpanded] =
    React.useState(defaultExpanded);
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    setInternalExpanded(defaultExpanded);
  }, [defaultExpanded]);

  const isExpanded =
    controlledExpanded !== undefined ? controlledExpanded : internalExpanded;
  const handleToggle = () => {
    if (onToggle) {
      onToggle();
    } else {
      setInternalExpanded((prev) => !prev);
    }
  };

  const thoughtsArray = React.useMemo(() => {
    if (!thinking) return [];
    if (Array.isArray(thinking)) return thinking.filter(Boolean);
    return [thinking.trim()];
  }, [thinking]);

  const fullThoughtText = thoughtsArray.join("\n\n").trim();
  if (!fullThoughtText) return null;

  const handleCopy = async (e) => {
    e?.stopPropagation?.();
    try {
      await navigator.clipboard.writeText(fullThoughtText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy thought text:", err);
    }
  };

  const handleContextMenu = (e) => {
    openContextMenu(
      e,
      [
        {
          id: "thought-toggle",
          label: isExpanded ? "Collapse Reasoning" : "Expand Reasoning",
          icon: ChevronDown,
          variant: "accent",
          onSelect: handleToggle,
        },
        {
          id: "thought-copy",
          label: "Copy Thinking Trace",
          icon: Copy,
          onSelect: () => handleCopy(e),
        },
      ],
      { label: "Reasoning menu" },
    );
  };

  return (
    <div
      onContextMenu={handleContextMenu}
      className={cn(
        "rounded-lg border border-presence-warning-border bg-presence-warning-surface/40 overflow-hidden transition-all",
        className,
      )}
    >
      {/* Header Bar */}
      <button
        type="button"
        onClick={handleToggle}
        className="w-full flex items-center justify-between px-3.5 py-2 text-xs font-medium text-presence-warning hover:bg-presence-warning-surface/80 transition-colors cursor-pointer select-none"
        aria-expanded={isExpanded}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="relative flex items-center justify-center p-1 rounded-md bg-presence-warning-surface text-presence-warning border border-presence-warning-border">
            <Brain className="h-3.5 w-3.5" />
          </div>

          <span className="font-semibold text-text-main text-xs">
            Internal Reasoning
          </span>

          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-presence-warning-surface text-presence-warning border border-presence-warning-border">
            {thoughtsArray.length}{" "}
            {thoughtsArray.length === 1 ? "thought" : "steps"}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {duration && (
            <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono text-text-muted">
              <Clock className="h-3 w-3" />
              <span>{duration}</span>
            </span>
          )}

          {tokens && (
            <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono text-text-muted">
              <Cpu className="h-3 w-3 text-presence-warning" />
              <span>{tokens.toLocaleString()} tokens</span>
            </span>
          )}

          <motion.div
            animate={{ rotate: isExpanded ? 180 : 0 }}
            transition={{ duration: disableMotion ? 0 : 0.2 }}
            className="text-text-muted"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </motion.div>
        </div>
      </button>

      {/* Collapsible Drawer */}
      <AnimatePresence initial={false}>
        {isExpanded && (
          <motion.div
            initial={disableMotion ? false : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={
              disableMotion
                ? { height: 0, opacity: 0 }
                : { height: 0, opacity: 0 }
            }
            transition={{ duration: disableMotion ? 0 : 0.25, ease: "easeOut" }}
            className="overflow-hidden border-t border-presence-warning-border bg-card p-3.5"
          >
            <div className="flex items-center justify-between pb-2 text-[11px] font-medium text-text-muted border-b border-border-subtle/50 mb-2">
              <span className="flex items-center gap-1">
                <Brain className="h-3 w-3 text-presence-warning" />
                <span>Thinking Trace</span>
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="flex items-center gap-1 text-text-muted hover:text-text-main transition-colors cursor-pointer"
              >
                {copied ? (
                  <Check className="h-3 w-3 text-presence-active" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span>{copied ? "Copied" : "Copy"}</span>
              </button>
            </div>

            <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1 select-text">
              {thoughtsArray.map((thought, idx) => (
                <div
                  key={idx}
                  className="relative pl-3 border-l-2 border-presence-warning-border text-xs font-mono text-text-main leading-relaxed whitespace-pre-wrap"
                >
                  {thoughtsArray.length > 1 && (
                    <div className="text-[10px] font-bold text-presence-warning uppercase tracking-wider mb-0.5 font-sans">
                      Step {idx + 1}
                    </div>
                  )}
                  {thought}
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});

export default ThoughtLine;
