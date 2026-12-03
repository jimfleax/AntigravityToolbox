import * as React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Bot,
  Wrench,
  ChevronDown,
  ChevronUp,
  User,
  Clock,
  CheckCircle2,
  AlertCircle,
  Copy,
  FileText,
  Hash,
} from "lucide-react";
import { formatDate } from "../../lib/formatters.js";
import { CallChip } from "./CallChip.jsx";
import { ThoughtLine } from "./ThoughtLine.jsx";
import { MarkdownCodeBlock } from "../ui/ModernCodeBlock.jsx";
import { useContextMenu } from "../ui/context-menu.jsx";
import { useToast } from "../ui/toast.jsx";
import { cn } from "../../lib/utils.js";

const STATIC_MARKDOWN_COMPONENTS = {
  pre: ({ children }) => <>{children}</>,
  p: ({ children }) => (
    <p className="mb-2 leading-relaxed text-text-main">{children}</p>
  ),
  h1: ({ children }) => (
    <h1 className="text-lg font-bold text-text-main mt-4 mb-2">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 className="text-base font-bold text-text-main mt-3 mb-1.5">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="text-sm font-semibold text-text-main mt-2 mb-1">
      {children}
    </h3>
  ),
  ul: ({ children }) => (
    <ul className="list-disc pl-5 my-2 space-y-1">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="list-decimal pl-5 my-2 space-y-1">{children}</ol>
  ),
  blockquote: ({ children }) => (
    <blockquote className="border-l-4 border-accent-blue pl-3 italic text-text-muted my-2">
      {children}
    </blockquote>
  ),
  table: ({ children }) => (
    <div className="overflow-x-auto my-3">
      <table className="min-w-full divide-y divide-border-subtle border border-border-subtle text-xs">
        {children}
      </table>
    </div>
  ),
  th: ({ children }) => (
    <th className="px-3 py-2 bg-surface-hover font-semibold text-text-main text-left border-b border-border-subtle">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="px-3 py-2 border-b border-border-subtle text-text-main">
      {children}
    </td>
  ),
};

/**
 * ExchangeCard represents a single complete conversational exchange:
 * User Request -> Agent Activity (Reasoning + Tools) -> Assistant Response
 * Enhanced with ThoughtLine for reasoning traces and CallChip for tool calls.
 * Wrapped in React.memo and using hoisted markdown renderers.
 */
export const ExchangeCard = React.memo(function ExchangeCard({
  exchange,
  isExpanded = false,
  defaultThoughtExpanded = false,
  defaultToolExpanded = false,
  onToggleExpand,
  CodeBlock,
  className,
}) {
  const { openContextMenu } = useContextMenu();
  const { showSuccess } = useToast();
  if (!exchange) return null;

  const {
    id,
    exchange_index,
    userPrompt,
    rawUserPrompt,
    timestamp,
    status,
    activity = {},
    assistantResponse,
    metrics = {},
  } = exchange;

  const promptText = userPrompt || rawUserPrompt;
  const hasPrompt = Boolean(promptText && promptText.trim());
  const hasActivity = Boolean(activity.hasActivity);
  const totalActions = activity.totalActions || 0;
  const thinkingList = activity.thinking || [];
  const toolCalls = activity.toolCalls || [];
  const thinkingText = thinkingList.join("\n\n").trim();
  const hasThinking = Boolean(thinkingText);
  const stepCount = metrics.step_count || 1;
  const isFailed = status === "FAILED" || status === "ERROR";

  const markdownComponents = React.useMemo(
    () => ({
      ...STATIC_MARKDOWN_COMPONENTS,
      code: CodeBlock || MarkdownCodeBlock,
    }),
    [CodeBlock],
  );

  const copyText = async (text, label) => {
    try {
      await navigator.clipboard?.writeText?.(text);
      showSuccess("Copied to clipboard", label);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleContextMenu = (e) => {
    const anchor = `#${id || `exchange-${exchange_index}`}`;
    const mdParts = [];
    if (hasPrompt) mdParts.push(`### User\n${promptText}`);
    if (assistantResponse?.trim()) {
      mdParts.push(`### Assistant\n${assistantResponse}`);
    }
    const fullMd = mdParts.join("\n\n");

    openContextMenu(
      e,
      [
        hasActivity &&
          onToggleExpand && {
            id: "ex-toggle-activity",
            label: isExpanded ? "Hide Agent Activity" : "Show Agent Activity",
            icon: isExpanded ? ChevronUp : ChevronDown,
            onSelect: () => onToggleExpand(id),
          },
        hasActivity && onToggleExpand && { type: "separator" },
        hasPrompt && {
          id: "ex-copy-prompt",
          label: "Copy User Prompt",
          icon: Copy,
          onSelect: () => copyText(promptText, "User prompt copied"),
        },
        assistantResponse?.trim() && {
          id: "ex-copy-response",
          label: "Copy Assistant Response",
          icon: Copy,
          onSelect: () =>
            copyText(assistantResponse, "Assistant response copied"),
        },
        fullMd && {
          id: "ex-copy-markdown",
          label: "Copy Full Exchange (Markdown)",
          icon: FileText,
          variant: "accent",
          onSelect: () =>
            copyText(fullMd, `Exchange #${exchange_index} copied`),
        },
        {
          id: "ex-copy-anchor",
          label: `Copy Anchor (${anchor})`,
          icon: Hash,
          onSelect: () => copyText(anchor, `Anchor ${anchor} copied`),
        },
      ],
      { label: `Exchange #${exchange_index} menu` },
    );
  };

  return (
    <div
      id={id || `exchange-${exchange_index}`}
      onContextMenu={handleContextMenu}
      className={cn(
        "rounded-xl border border-accent-blue-border/85 bg-card shadow-[0_3px_14px_-5px_rgba(66,133,244,0.14)] overflow-hidden transition-all scroll-mt-6",
        className,
      )}
    >
      {/* Exchange Header Bar */}
      <div className="flex items-center justify-between px-5 py-2.5 bg-surface-hover/60 border-b border-border-subtle text-xs">
        <div className="flex items-center gap-2.5">
          <span className="font-mono font-bold text-text-main text-[13px]">
            Exchange #{exchange_index}
          </span>
          {isFailed ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase bg-presence-destructive-surface text-presence-destructive border border-presence-destructive-border">
              <AlertCircle className="h-3 w-3" />
              <span>Failed</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold uppercase bg-presence-active-surface text-presence-active border border-presence-active-border">
              <CheckCircle2 className="h-3 w-3" />
              <span>Done</span>
            </span>
          )}
          {timestamp && (
            <span className="text-text-muted font-mono text-[11px] font-medium hidden sm:inline-flex items-center gap-1">
              <Clock className="h-3 w-3 text-text-muted" />
              <span>{formatDate(timestamp)}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 font-mono text-[11px] text-text-muted font-medium">
          {totalActions > 0 && (
            <span className="text-accent-blue font-semibold">
              {totalActions} {totalActions === 1 ? "action" : "actions"}
            </span>
          )}
          <span className="text-text-muted">
            {stepCount} {stepCount === 1 ? "turn" : "turns"}
          </span>
        </div>
      </div>

      <div className="p-5 space-y-4">
        {/* User Prompt Bubble */}
        {hasPrompt && (
          <div className="rounded-lg border border-accent-blue-border bg-accent-blue-surface p-4 text-sm text-text-main leading-relaxed shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-accent-blue uppercase tracking-wider">
                <div className="p-1 rounded-full bg-accent-blue text-white">
                  <User className="h-3 w-3" />
                </div>
                <span>User Request</span>
              </div>
              {timestamp && (
                <span className="text-[11px] font-mono text-text-muted sm:hidden">
                  {formatDate(timestamp)}
                </span>
              )}
            </div>
            <div className="whitespace-pre-wrap font-sans text-sm text-text-main leading-relaxed select-text">
              {promptText}
            </div>
          </div>
        )}

        {/* Agent Activity Box (Collapsible) */}
        {hasActivity && (
          <div className="rounded-lg border border-accent-purple-border/80 bg-accent-purple-surface/25 overflow-hidden transition-all">
            {/* Activity Box Header / Toggle Button */}
            <button
              type="button"
              onClick={() => onToggleExpand?.(id)}
              className="w-full flex items-center justify-between px-4 py-2.5 text-xs font-medium text-text-main hover:bg-accent-purple-surface/45 transition-colors cursor-pointer select-none"
              aria-expanded={isExpanded}
            >
              <div className="flex items-center gap-2">
                <Bot className="h-4 w-4 text-accent-purple shrink-0" />
                <span className="font-semibold text-text-main">
                  Agent Activity ({totalActions}{" "}
                  {totalActions === 1 ? "action" : "actions"}
                  {thinkingList.length > 0
                    ? `, ${thinkingList.length} ${thinkingList.length === 1 ? "thought" : "thoughts"}`
                    : ""}
                  )
                </span>
              </div>

              <div className="flex items-center gap-1.5 text-accent-purple text-[11px] font-semibold">
                <span>{isExpanded ? "Hide Activity" : "Show Activity"}</span>
                {isExpanded ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </div>
            </button>

            {/* Expanded Activity Content */}
            {isExpanded && (
              <div className="p-4 pt-2 space-y-3 border-t border-accent-purple-border/60 bg-white/90">
                {/* Thinking Process using ThoughtLine */}
                {hasThinking && (
                  <ThoughtLine
                    thinking={thinkingList}
                    defaultExpanded={defaultThoughtExpanded}
                  />
                )}

                {/* Tool Executions List using CallChip */}
                {toolCalls.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center gap-2 text-xs font-semibold text-text-muted uppercase tracking-wider">
                      <Wrench className="h-3.5 w-3.5 text-accent-blue" />
                      <span>Tool Executions ({toolCalls.length})</span>
                    </div>

                    <div className="space-y-2">
                      {toolCalls.map((tc, tcIdx) => (
                        <CallChip
                          key={tc.id || tcIdx}
                          toolCall={tc}
                          defaultExpanded={defaultToolExpanded}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Assistant Response Section */}
        {assistantResponse && assistantResponse.trim() ? (
          <div className="pt-2 text-sm leading-relaxed text-text-main space-y-3 prose max-w-none select-text">
            <div className="flex items-center gap-2 text-xs font-semibold text-presence-active uppercase tracking-wider mb-1">
              <span className="h-2 w-2 rounded-full bg-presence-active"></span>
              <span>Assistant Response</span>
            </div>
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={markdownComponents}
            >
              {assistantResponse}
            </ReactMarkdown>
          </div>
        ) : !hasActivity && !hasPrompt ? (
          <div className="text-xs text-text-muted italic p-2">
            Empty conversational exchange.
          </div>
        ) : null}
      </div>
    </div>
  );
});

export default ExchangeCard;
