import * as React from 'react';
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
  ChevronUp,
  Copy,
  Check
} from 'lucide-react';
import { cn } from '../../lib/utils.js';

/**
 * Returns the appropriate icon component for a given tool name
 */
function getToolIcon(name = '') {
  const normalized = name.toLowerCase();
  if (normalized === 'run_command' || normalized === 'bash') {
    return Terminal;
  }
  if (normalized === 'read_file') {
    return FileText;
  }
  if (normalized === 'edit_file') {
    return Edit3;
  }
  if (normalized === 'write_file') {
    return FileCode;
  }
  if (normalized === 'ask_question' || normalized === 'send_message') {
    return MessageSquare;
  }
  if (normalized === 'search_web' || normalized === 'jina_web_fetch') {
    return Globe;
  }
  if (normalized === 'system_task' || normalized === 'system_message') {
    return Activity;
  }
  return Wrench;
}

/**
 * ToolCallChip: Compact, collapsible single-line chip representing one tool execution.
 *
 * Props:
 * - toolCall: { id, name, summary, args, output, status }
 * - defaultExpanded: boolean (default: false)
 */
export function ToolCallChip({ toolCall, defaultExpanded = false, className }) {
  const [isExpanded, setIsExpanded] = React.useState(defaultExpanded);
  const [copiedArgs, setCopiedArgs] = React.useState(false);
  const [copiedOutput, setCopiedOutput] = React.useState(false);

  if (!toolCall) return null;

  const toolName = toolCall.name || 'tool';
  const IconComponent = getToolIcon(toolName);
  const title = toolCall.summary || toolCall.name || 'Tool Execution';
  const status = (toolCall.status || 'DONE').toUpperCase();
  const isFailed = status === 'FAILED' || status === 'ERROR';

  const formatPayload = (payload) => {
    if (payload === null || payload === undefined) return '';
    if (typeof payload === 'string') return payload;
    try {
      return JSON.stringify(payload, null, 2);
    } catch {
      return String(payload);
    }
  };

  const argsFormatted = formatPayload(toolCall.args);
  const outputFormatted = formatPayload(toolCall.output);
  const hasArgs = Boolean(argsFormatted && argsFormatted.trim());
  const hasOutput = Boolean(outputFormatted && outputFormatted.trim());

  const handleCopyArgs = async (e) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(argsFormatted);
      setCopiedArgs(true);
      setTimeout(() => setCopiedArgs(false), 2000);
    } catch (err) {
      console.error('Failed to copy args:', err);
    }
  };

  const handleCopyOutput = async (e) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(outputFormatted);
      setCopiedOutput(true);
      setTimeout(() => setCopiedOutput(false), 2000);
    } catch (err) {
      console.error('Failed to copy output:', err);
    }
  };

  return (
    <div
      className={cn(
        'rounded-lg border border-border-subtle bg-canvas transition-colors overflow-hidden',
        isExpanded ? 'border-border shadow-xs' : 'hover:border-slate-300',
        className
      )}
    >
      {/* Collapsed Header / Single-line chip */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => setIsExpanded((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setIsExpanded((prev) => !prev);
          }
        }}
        className="flex items-center justify-between gap-3 px-3 py-2 cursor-pointer select-none text-xs"
        aria-expanded={isExpanded}
      >
        {/* Left: Icon & Human-friendly Title */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <IconComponent className="h-3.5 w-3.5 text-accent-blue shrink-0" />
          <span className="font-mono font-medium text-text-main truncate text-[12px]" title={title}>
            {title}
          </span>
        </div>

        {/* Right: Status badge & Expand Chevron */}
        <div className="flex items-center gap-2 shrink-0">
          <span
            className={cn(
              'px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold uppercase',
              isFailed
                ? 'bg-presence-destructive-surface text-presence-destructive border border-presence-destructive-border'
                : 'bg-presence-active-surface text-presence-active border border-presence-active-border'
            )}
          >
            {status}
          </span>
          <div className="text-text-muted hover:text-text-main">
            {isExpanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </div>
        </div>
      </div>

      {/* Expanded Details Drawer */}
      {isExpanded && (
        <div className="px-3 pb-3 pt-1 space-y-2.5 border-t border-border-subtle bg-surface-hover/40 text-xs">
          {/* Input Arguments */}
          {hasArgs ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-medium text-text-muted">
                <span>Input Arguments</span>
                <button
                  type="button"
                  onClick={handleCopyArgs}
                  className="flex items-center gap-1 text-[11px] text-text-muted hover:text-text-main cursor-pointer"
                >
                  {copiedArgs ? (
                    <Check className="h-3 w-3 text-presence-active" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copiedArgs ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="p-2.5 rounded-md bg-card border border-border-subtle text-[11px] font-mono text-text-main overflow-x-auto leading-relaxed max-h-48 overflow-y-auto">
                <code>{argsFormatted}</code>
              </pre>
            </div>
          ) : (
            <div className="text-[11px] text-text-muted italic">No input arguments</div>
          )}

          {/* Output Result */}
          {hasOutput ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-medium text-text-muted">
                <span>Output Result</span>
                <button
                  type="button"
                  onClick={handleCopyOutput}
                  className="flex items-center gap-1 text-[11px] text-text-muted hover:text-text-main cursor-pointer"
                >
                  {copiedOutput ? (
                    <Check className="h-3 w-3 text-presence-active" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copiedOutput ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="p-2.5 rounded-md bg-card border border-border-subtle text-[11px] font-mono text-text-main overflow-x-auto leading-relaxed max-h-64 overflow-y-auto">
                <code>{outputFormatted}</code>
              </pre>
            </div>
          ) : (
            <div className="text-[11px] text-text-muted italic">No output recorded</div>
          )}
        </div>
      )}
    </div>
  );
}
