import * as React from "react";
import {
  FolderGit2,
  GitBranch,
  Terminal,
  Copy,
  Play,
  CloudUpload,
  Trash2,
  ArrowRight,
  Search,
  ArrowDownWideNarrow,
} from "lucide-react";
import { Card } from "../ui/card.jsx";
import { cn } from "../../lib/utils.js";

/**
 * Replica of client/src/components/ui/progress.jsx
 */
export function ReplicaProgress({
  value = 0,
  max = 100,
  className,
  indicatorClassName,
}) {
  const safeMax = Number(max) > 0 ? Number(max) : 100;
  const clamped = Math.min(safeMax, Math.max(0, Number(value) || 0));
  const pct = (clamped / safeMax) * 100;

  return (
    <div
      className={cn(
        "relative h-2 w-full overflow-hidden rounded-full bg-accent-blue-surface border border-accent-blue-border/50",
        className,
      )}
    >
      <div
        className={cn(
          "h-full rounded-full bg-accent-blue",
          indicatorClassName,
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

const ENTITY_ACCENTS = {
  blue: {
    card: "border-accent-blue-border/90 border-t-2 border-t-google-blue bg-gradient-to-br from-white via-white to-accent-blue-surface/40",
    selected:
      "border-google-blue ring-1 ring-google-blue/35 bg-gradient-to-br from-accent-blue-surface/45 via-white to-accent-blue-surface/60",
    footer: "border-t-accent-blue-border/55",
  },
  purple: {
    card: "border-accent-purple-border/90 border-t-2 border-t-accent-purple bg-gradient-to-br from-white via-white to-accent-purple-surface/40",
    selected:
      "border-accent-purple ring-1 ring-accent-purple/35 bg-gradient-to-br from-accent-purple-surface/45 via-white to-accent-purple-surface/60",
    footer: "border-t-accent-purple-border/55",
  },
  green: {
    card: "border-presence-active-border/95 border-t-2 border-t-google-green bg-gradient-to-br from-white via-white to-presence-active-surface/45",
    selected:
      "border-google-green ring-1 ring-google-green/35 bg-gradient-to-br from-presence-active-surface/45 via-white to-presence-active-surface/65",
    footer: "border-t-presence-active-border/60",
  },
  amber: {
    card: "border-presence-warning-border/95 border-t-2 border-t-google-yellow bg-gradient-to-br from-white via-white to-presence-warning-surface/45",
    selected:
      "border-google-yellow ring-1 ring-google-yellow/45 bg-gradient-to-br from-presence-warning-surface/45 via-white to-presence-warning-surface/65",
    footer: "border-t-presence-warning-border/60",
  },
  red: {
    card: "border-presence-destructive-border/95 border-t-2 border-t-google-red bg-gradient-to-br from-white via-white to-presence-destructive-surface/40",
    selected:
      "border-google-red ring-1 ring-google-red/35 bg-gradient-to-br from-presence-destructive-surface/45 via-white to-presence-destructive-surface/60",
    footer: "border-t-presence-destructive-border/55",
  },
};

export function ReplicaEntityCard({
  accent = "blue",
  isSelected = false,
  fullHeight = false,
  icon: Icon,
  iconClassName,
  title,
  badges,
  body,
  metaItems = [],
  actions,
  className,
}) {
  const theme = ENTITY_ACCENTS[accent] || ENTITY_ACCENTS.blue;

  return (
    <Card
      accent="none"
      className={cn(
        "p-3 border flex flex-col justify-between gap-2 select-none shadow-2xs",
        fullHeight && "h-full",
        theme.card,
        isSelected && theme.selected,
        className,
      )}
    >
      <div className="space-y-1.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            {Icon && (
              <div
                className={cn(
                  "w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border",
                  iconClassName ||
                    "bg-accent-blue-surface text-accent-blue border-accent-blue-border",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
              </div>
            )}
            <h3 className="text-[12px] font-semibold leading-snug text-text-main truncate pt-0.5">
              {title}
            </h3>
          </div>
          {badges && (
            <div className="flex items-center gap-1 shrink-0">{badges}</div>
          )}
        </div>

        {body && (
          <p className="text-[11px] text-text-muted leading-relaxed line-clamp-2">
            {body}
          </p>
        )}
      </div>

      <div
        className={cn(
          "pt-1.5 border-t flex items-center justify-between gap-2 text-[10px] text-text-muted mt-auto",
          theme.footer,
        )}
      >
        <div className="flex items-center gap-1.5 font-mono min-w-0 flex-1 overflow-hidden">
          {metaItems.map((item, idx) => (
            <React.Fragment key={idx}>
              {idx > 0 && <span className="text-border-subtle shrink-0">•</span>}
              <span className="truncate">{item}</span>
            </React.Fragment>
          ))}
        </div>
        {actions && (
          <div className="flex items-center gap-1 shrink-0">{actions}</div>
        )}
      </div>
    </Card>
  );
}

export function ReplicaPageHeader({
  icon: Icon,
  iconColor = "text-accent-blue",
  title,
  badge,
  description,
  actions,
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          {Icon && <Icon className={cn("h-5 w-5 shrink-0", iconColor)} />}
          <h3 className="text-xl font-bold tracking-tight text-text-main truncate">
            {title}
          </h3>
          {badge}
        </div>
        {description && (
          <p className="text-[11px] text-text-muted mt-0.5 leading-relaxed truncate">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="shrink-0">{actions}</div>}
    </div>
  );
}

export function ReplicaViewToggle({ options = [], activeValue }) {
  return (
    <div className="inline-flex p-1 rounded-xl bg-accent-blue-surface/65 border border-accent-blue-border/90 shadow-xs pointer-events-none select-none">
      {options.map((opt) => {
        const isActive = opt.value === activeValue;
        const Icon = opt.icon;
        return (
          <span
            key={opt.value}
            className={cn(
              "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold",
              isActive
                ? "bg-accent-blue text-white shadow-xs font-bold"
                : "text-accent-blue/80",
            )}
          >
            {Icon && <Icon className="h-3 w-3 shrink-0" />}
            <span>{opt.label}</span>
          </span>
        );
      })}
    </div>
  );
}

export function ReplicaSearchBar({ placeholder, sortLabel }) {
  return (
    <div className="flex items-center gap-2.5 pointer-events-none select-none">
      <div className="relative flex-1">
        <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-accent-blue" />
        <div className="w-full pl-8 pr-3 h-7.5 flex items-center text-[11px] bg-accent-blue-surface/25 border border-accent-blue-border/85 text-text-muted rounded-lg shadow-2xs">
          <span className="truncate">{placeholder}</span>
        </div>
      </div>

      {sortLabel && (
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="h-7.5 px-2.5 flex items-center justify-between gap-2 min-w-[118px] text-[11px] bg-card border border-border-subtle text-text-main rounded-lg shadow-2xs">
            <span>{sortLabel}</span>
            <span className="text-[9px] text-text-muted">▼</span>
          </div>
          <div className="h-7.5 w-7.5 rounded-lg border border-border-subtle bg-card flex items-center justify-center shadow-2xs">
            <ArrowDownWideNarrow className="h-3.5 w-3.5 text-accent-blue" />
          </div>
        </div>
      )}
    </div>
  );
}

const CONV_ACCENTS = {
  active:
    "border-presence-active-border border-l-4 border-l-google-green bg-card",
  subagent:
    "border-accent-purple-border border-l-4 border-l-accent-purple bg-card",
  default: "border-border-subtle bg-card",
};

export function ReplicaConversationCard({ conversation, compact = false }) {
  const isLocked = Boolean(conversation.has_presence_lock);
  const cardTheme = isLocked
    ? CONV_ACCENTS.active
    : conversation.parent_id
      ? CONV_ACCENTS.subagent
      : CONV_ACCENTS.default;

  return (
    <Card
      accent="none"
      className={cn(
        "border select-none shadow-2xs",
        compact ? "p-3.5" : "p-4",
        cardTheme,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <h4 className="text-[13px] font-semibold text-text-main truncate">
              {conversation.title}
            </h4>
            {isLocked && (
              <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-presence-active-surface text-presence-active border border-presence-active-border">
                <span className="h-1.5 w-1.5 rounded-full bg-presence-active inline-block" />
                Active
              </span>
            )}
            {conversation.parent_id && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-accent-purple-surface text-accent-purple border border-accent-purple-border">
                <GitBranch className="h-2.5 w-2.5" />
                Subagent
              </span>
            )}
          </div>

          {conversation.first_user_prompt && (
            <p className="text-[11px] text-text-main line-clamp-1 my-1.5 italic px-2.5 py-1.5 rounded-lg border bg-surface-hover/70 border-border-subtle/80">
              &ldquo;{conversation.first_user_prompt}&rdquo;
            </p>
          )}

          <div className="flex items-center gap-2 text-[10.5px] text-text-muted mt-1.5 flex-wrap font-medium">
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-accent-blue-surface text-accent-blue border border-accent-blue-border font-semibold">
              <FolderGit2 className="h-3 w-3 shrink-0" />
              <span>{conversation.project_name}</span>
            </span>
            <span>•</span>
            <span>{conversation.step_count} turns</span>
            <span>•</span>
            <span className="uppercase px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-accent-purple-surface/70 text-accent-purple border border-accent-purple-border">
              {conversation.source === "ide" ? "IDE" : "CLI"}
            </span>
            <span>•</span>
            <span className="font-mono">
              ID: {conversation.conversation_id.slice(0, 8)}...
            </span>
            <span>•</span>
            <span>{conversation.time_ago}</span>
            {conversation.subagent_count > 0 && (
              <>
                <span>•</span>
                <span className="text-accent-purple inline-flex items-center gap-1 font-semibold">
                  <GitBranch className="h-3 w-3" />
                  {conversation.subagent_count} subagents
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 text-text-muted shrink-0 pt-0.5 pointer-events-none">
          <span className="p-1 rounded-md border border-border-subtle/70 bg-canvas/70">
            <Play className="h-3 w-3 text-presence-active" />
          </span>
          <span className="p-1 rounded-md border border-border-subtle/70 bg-canvas/70">
            <Terminal className="h-3 w-3" />
          </span>
          <span className="p-1 rounded-md border border-border-subtle/70 bg-canvas/70">
            <Copy className="h-3 w-3" />
          </span>
          <span className="p-1 rounded-md border border-border-subtle/70 bg-canvas/70">
            <CloudUpload className="h-3 w-3" />
          </span>
          <span className="p-1 rounded-md border border-border-subtle/70 bg-canvas/70">
            <Trash2 className="h-3 w-3" />
          </span>
          <ArrowRight className="h-3.5 w-3.5 ml-0.5 text-accent-blue/70" />
        </div>
      </div>
    </Card>
  );
}
