import * as React from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  Terminal,
  FileText,
  Edit3,
  FileCode,
  MessageSquare,
  Globe,
  Wrench,
  Activity,
  ChevronDown,
  Copy,
  Check,
  AlertCircle,
  Clock,
} from "lucide-react";
import { useSettings } from "../../hooks/useSettings.js";
import { useContextMenu } from "../ui/context-menu.jsx";
import { cn } from "../../lib/utils.js";

/**
 * Returns tool icon component based on normalized tool name
 */
function getToolIcon(name = "") {
  const normalized = name.toLowerCase();
  if (normalized === "run_command" || normalized === "bash") return Terminal;
  if (normalized === "read_file") return FileText;
  if (normalized === "edit_file") return Edit3;
  if (normalized === "write_file") return FileCode;
  if (normalized === "ask_question" || normalized === "send_message")
    return MessageSquare;
  if (normalized === "search_web" || normalized === "jina_web_fetch")
    return Globe;
  if (normalized === "system_task" || normalized === "system_message")
    return Activity;
  return Wrench;
}

/**
 * CallChip: Modern, fluid tool call chip with status indicators,
 * elapsed execution badge, and smooth Framer Motion expanding drawer.
 *
 * Props:
 * - toolCall: { id, name, summary, args, output, status, duration, timestamp }
 * - defaultExpanded: boolean (default: false)
 * - className: string
 */
export const CallChip = React.memo(function CallChip({
  toolCall,
  defaultExpanded = false,
  className,
}) {
  const { settings } = useSettings();
  const { openContextMenu } = useContextMenu();
  const prefersReducedMotion = useReducedMotion();
  const disableMotion =
    prefersReducedMotion || settings?.animationsEnabled === false;
  const [isExpanded, setIsExpanded] = React.useState(defaultExpanded);
  const [copiedArgs, setCopiedArgs] = React.useState(false);
  const [copiedOutput, setCopiedOutput] = React.useState(false);

  React.useEffect(() => {
    setIsExpanded(defaultExpanded);
  }, [defaultExpanded]);

  if (!toolCall) return null;

  const toolName = toolCall.name || toolCall.tool_name || "tool";
  const IconComponent = getToolIcon(toolName);
  const title =
    toolCall.summary || toolCall.name || toolCall.tool_name || "Tool Execution";
  const rawStatus = (toolCall.status || "DONE").toUpperCase();
  const isRunning = rawStatus === "RUNNING" || rawStatus === "EXECUTING";
  const isFailed = rawStatus === "FAILED" || rawStatus === "ERROR";

  const formatPayload = (payload) => {
    if (payload === null || payload === undefined) return "";
    if (typeof payload === "string") return payload;
    try {
      return JSON.stringify(payload, null, 2);
    } catch {
      return String(payload);
    }
  };

  const argsFormatted = formatPayload(toolCall.args ?? toolCall.arguments);
  const outputFormatted = formatPayload(toolCall.output);
  const hasArgs = Boolean(argsFormatted && argsFormatted.trim());
  const hasOutput = Boolean(outputFormatted && outputFormatted.trim());

  const handleCopyArgs = async (e) => {
    e?.stopPropagation?.();
    try {
      await navigator.clipboard.writeText(argsFormatted);
      setCopiedArgs(true);
      setTimeout(() => setCopiedArgs(false), 2000);
    } catch (err) {
      console.error("Failed to copy args:", err);
    }
  };

  const handleCopyOutput = async (e) => {
    e?.stopPropagation?.();
    try {
      await navigator.clipboard.writeText(outputFormatted);
      setCopiedOutput(true);
      setTimeout(() => setCopiedOutput(false), 2000);
    } catch (err) {
      console.error("Failed to copy output:", err);
    }
  };

  const handleContextMenu = (e) => {
    openContextMenu(
      e,
      [
        {
          id: "tool-toggle",
          label: isExpanded ? "Collapse Tool Details" : "Expand Tool Details",
          icon: ChevronDown,
          variant: "accent",
          onSelect: () => setIsExpanded((prev) => !prev),
        },
        { type: "separator" },
        {
          id: "tool-copy-name",
          label: "Copy Tool Name",
          icon: Wrench,
          onSelect: () => navigator.clipboard?.writeText?.(toolName),
        },
        hasArgs && {
          id: "tool-copy-args",
          label: "Copy Input Arguments",
          icon: Copy,
          onSelect: () => handleCopyArgs(e),
        },
        hasOutput && {
          id: "tool-copy-output",
          label: "Copy Output Result",
          icon: Copy,
          onSelect: () => handleCopyOutput(e),
        },
      ],
      { label: `${toolName} menu` },
    );
  };

  return (
    <div
      onContextMenu={handleContextMenu}
      className={cn(
        "rounded-lg border transition-all overflow-hidden",
        isFailed
          ? "border-presence-destructive-border bg-presence-destructive-surface/25"
          : isRunning
            ? "border-google-blue/60 bg-accent-blue-surface/35"
            : "border-border-subtle bg-card hover:border-google-blue/50",
        isExpanded && "shadow-xs",
        className,
      )}
    >
      {/* Collapsed Header / Single-line chip */}
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        className="w-full text-left flex items-center justify-between gap-3 px-3 py-2 cursor-pointer select-none text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-blue"
        aria-expanded={isExpanded}
      >
        {/* Left: Icon & Human-friendly Title */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="p-1 rounded-md bg-accent-blue-surface text-accent-blue shrink-0">
            <IconComponent className="h-3.5 w-3.5" />
          </div>
          <span
            className="font-mono font-medium text-text-main truncate text-[12px]"
            title={title}
          >
            {title}
          </span>
        </div>

        {/* Right: Duration badge, Status indicator pill & Expand Chevron */}
        <div className="flex items-center gap-2 shrink-0">
          {toolCall.duration && (
            <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono text-text-muted">
              <Clock className="h-3 w-3" />
              <span>{toolCall.duration}</span>
            </span>
          )}

          {/* Status Pill */}
          <span
            className={cn(
              "inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold uppercase",
              isRunning &&
                "bg-accent-blue-surface text-accent-blue border border-accent-blue-border",
              isFailed &&
                "bg-presence-destructive-surface text-presence-destructive border border-presence-destructive-border",
              !isRunning &&
                !isFailed &&
                "bg-presence-active-surface text-presence-active border border-presence-active-border",
            )}
          >
            {isRunning && (
              <span className="h-1.5 w-1.5 rounded-full bg-accent-blue animate-pulse motion-reduce:animate-none" />
            )}
            {isFailed && <AlertCircle className="h-2.5 w-2.5" />}
            {!isRunning && !isFailed && <Check className="h-2.5 w-2.5" />}
            <span>{rawStatus}</span>
          </span>

          <motion.div
            animate={{ rotate: isExpanded ? 180 : 0 }}
            transition={{ duration: disableMotion ? 0 : 0.2 }}
            className="text-text-muted hover:text-text-main"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </motion.div>
        </div>
      </button>

      {/* Expanded Details Drawer */}
      <AnimatePresence initial={false}>
        {isExpanded && (
          <motion.div
            initial={disableMotion ? false : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: disableMotion ? 0 : 0.2, ease: "easeOut" }}
            className="overflow-hidden border-t border-accent-blue-border/60 bg-accent-blue-surface/20 text-xs"
          >
            <div className="p-3 space-y-2.5">
              {/* Input Arguments */}
              {hasArgs ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-medium text-accent-blue">
                    <span>Input Arguments</span>
                    <button
                      type="button"
                      onClick={handleCopyArgs}
                      className="flex items-center gap-1 text-[11px] text-accent-blue/80 hover:text-accent-blue cursor-pointer"
                    >
                      {copiedArgs ? (
                        <Check className="h-3 w-3 text-presence-active" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>{copiedArgs ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <pre className="p-2.5 rounded-md bg-white border border-accent-blue-border/70 text-[11px] font-mono text-text-main overflow-x-auto leading-relaxed max-h-48 overflow-y-auto select-text">
                    <code>{argsFormatted}</code>
                  </pre>
                </div>
              ) : (
                <div className="text-[11px] text-text-muted italic">
                  No input arguments
                </div>
              )}

              {/* Output Result */}
              {hasOutput ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-medium text-presence-active">
                    <span>Output Result</span>
                    <button
                      type="button"
                      onClick={handleCopyOutput}
                      className="flex items-center gap-1 text-[11px] text-presence-active/80 hover:text-presence-active cursor-pointer"
                    >
                      {copiedOutput ? (
                        <Check className="h-3 w-3 text-presence-active" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>{copiedOutput ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <pre className="p-2.5 rounded-md bg-white border border-presence-active-border/80 text-[11px] font-mono text-text-main overflow-x-auto leading-relaxed max-h-64 overflow-y-auto select-text">
                    <code>{outputFormatted}</code>
                  </pre>
                </div>
              ) : (
                <div className="text-[11px] text-text-muted italic">
                  No output recorded
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});

export default CallChip;
