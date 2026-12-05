import {
  MessageSquare,
  Radio,
  Layers,
  FolderGit2,
  Calendar,
  Search,
  GitBranch,
  ArrowRight,
} from "lucide-react";
import {
  HOME_KPI_CARDS,
  SHOWCASE_CONVERSATIONS,
  SHOWCASE_GREETING,
  SHOWCASE_TODAY_LABEL,
} from "../../../data/desktopShowcaseData.js";
import { ReplicaConversationCard } from "../DesktopPrimitives.jsx";
import { cn } from "../../../lib/utils.js";

const KPI_ICONS = {
  sessions: MessageSquare,
  locks: Radio,
  turns: Layers,
  workspaces: FolderGit2,
};

const NESTING_TABS = [
  { id: "root", label: "Root Sessions", active: true },
  { id: "all", label: "All", active: false },
  { id: "subagents", label: "Subagents", icon: GitBranch, active: false },
];

export function HomeView() {
  return (
    <div data-testid="desktop-page-home" className="space-y-4">
      {/* Compact Utilitarian Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap min-w-0">
          <h3 className="text-xl font-bold tracking-tight text-text-main">
            {SHOWCASE_GREETING}
          </h3>
          <span className="inline-flex items-center gap-1 text-[11px] text-text-muted font-medium">
            <Calendar className="h-3 w-3 text-accent-blue shrink-0" />
            <span>{SHOWCASE_TODAY_LABEL}</span>
          </span>
        </div>

        <button
          type="button"
          tabIndex={-1}
          aria-disabled="true"
          className="pointer-events-none inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent-blue-surface text-accent-blue border border-accent-blue-border text-[11px] font-semibold shadow-2xs shrink-0"
        >
          <MessageSquare className="h-3.5 w-3.5 text-accent-blue" />
          <span>Browse All Sessions</span>
        </button>
      </div>

      {/* 4 Mission Control KPI Cards (matching client/src/pages/HomePage.jsx) */}
      <div className="grid grid-cols-4 gap-3">
        {HOME_KPI_CARDS.map((card) => {
          const IconComponent = KPI_ICONS[card.iconKey] || MessageSquare;
          return (
            <div
              key={card.id}
              style={{ backgroundColor: card.brandColor }}
              className="rounded-xl border border-black/10 p-3.5 flex items-center justify-between gap-2.5 min-h-[82px] shadow-xs select-none"
            >
              <div className="flex flex-col justify-between min-w-0 flex-1">
                <span className="text-[10.5px] font-bold text-white/95 block truncate tracking-wide">
                  {card.title}
                </span>
                <span className="mt-2 text-2xl font-bold font-sans tracking-tight leading-none text-white tabular-nums">
                  {card.value.toLocaleString()}
                </span>
              </div>
              <div className="w-9 h-9 rounded-xl border border-white/25 bg-white/15 text-white flex items-center justify-center shrink-0">
                <IconComponent className="h-4.5 w-4.5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Clean Search Bar with Cmd+K Hint */}
      <div className="pointer-events-none flex items-center rounded-xl bg-card border border-border-subtle shadow-2xs px-3 h-9">
        <Search className="h-3.5 w-3.5 text-accent-blue shrink-0 mr-2" />
        <span className="flex-1 text-xs text-text-muted truncate">
          Search conversations, prompts, or tool calls...
        </span>
        <kbd className="inline-flex items-center rounded border border-border-subtle bg-surface-hover/70 px-1.5 py-0.5 font-mono text-[10px] font-medium text-text-muted shrink-0">
          ⌘K
        </kbd>
      </div>

      {/* Recent Activity Section */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-semibold text-text-main">
              Recent Activity
            </h4>
            <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-full bg-accent-blue-surface/70 text-accent-blue border border-accent-blue-border/80">
              Past 7 days
            </span>
          </div>

          <div className="flex items-center gap-2.5 pointer-events-none">
            <div className="inline-flex p-0.5 rounded-lg bg-accent-blue-surface/65 border border-accent-blue-border/85 text-[10.5px]">
              {NESTING_TABS.map((item) => {
                const IconComp = item.icon;
                return (
                  <span
                    key={item.id}
                    className={cn(
                      "px-2 py-0.5 rounded-md font-medium flex items-center gap-1",
                      item.active
                        ? "bg-accent-blue text-white shadow-2xs font-semibold"
                        : "text-accent-blue/80",
                    )}
                  >
                    {IconComp && (
                      <IconComp
                        className={cn(
                          "h-2.5 w-2.5",
                          item.active ? "text-white" : "text-accent-purple",
                        )}
                      />
                    )}
                    <span>{item.label}</span>
                  </span>
                );
              })}
            </div>

            <span className="text-[11px] text-accent-blue inline-flex items-center gap-1 font-medium shrink-0">
              <span>View All (4)</span>
              <ArrowRight className="h-3 w-3" />
            </span>
          </div>
        </div>

        <div className="space-y-2.5">
          {SHOWCASE_CONVERSATIONS.slice(0, 3).map((conv) => (
            <ReplicaConversationCard
              key={conv.conversation_id}
              conversation={conv}
              compact
            />
          ))}
        </div>
      </div>
    </div>
  );
}
