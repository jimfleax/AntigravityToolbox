import { MessageSquare, FolderGit2, GitBranch } from "lucide-react";
import { SHOWCASE_CONVERSATIONS } from "../../../data/desktopShowcaseData.js";
import {
  ReplicaConversationCard,
  ReplicaPageHeader,
  ReplicaSearchBar,
  ReplicaViewToggle,
} from "../DesktopPrimitives.jsx";
import { cn } from "../../../lib/utils.js";

const STATUS_PILLS = [
  { id: "all", label: "All", active: true },
  { id: "running", label: "Running", active: false },
  { id: "active", label: "Active", active: false },
  { id: "idle", label: "Idle", active: false },
  { id: "completed", label: "Completed", active: false },
];

const STRUCTURE_PILLS = [
  { id: "all", label: "All", active: false },
  { id: "root", label: "Root Sessions", active: true },
  { id: "subagents", label: "Subagents", icon: GitBranch, active: false },
];

export function ConversationsView() {
  return (
    <div data-testid="desktop-page-conversations" className="space-y-4">
      <ReplicaPageHeader
        icon={MessageSquare}
        title="Conversations"
        description="Catalog, filter, and inspect agent workflows across all discovered projects."
        actions={
          <ReplicaViewToggle
            activeValue="conversations"
            options={[
              {
                value: "conversations",
                label: "Conversations",
                icon: MessageSquare,
              },
              {
                value: "projects",
                label: "Projects",
                icon: FolderGit2,
              },
            ]}
          />
        }
      />

      {/* PageLayout.Toolbar replica */}
      <div className="rounded-xl border border-border-subtle bg-card p-3 space-y-2.5 shadow-2xs pointer-events-none select-none">
        <ReplicaSearchBar
          placeholder="Search conversations by title or first prompt..."
          sortLabel="Last Active"
        />

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-accent-blue-border/60 text-[10.5px]">
          <div className="flex items-center gap-1.5">
            <span className="text-accent-blue font-semibold">Status:</span>
            <div className="inline-flex p-0.5 rounded-lg bg-accent-blue-surface/60 border border-accent-blue-border/80">
              {STATUS_PILLS.map((pill) => (
                <span
                  key={pill.id}
                  className={cn(
                    "px-2 py-0.5 rounded-md font-medium",
                    pill.active
                      ? "bg-accent-blue text-white shadow-2xs font-semibold"
                      : "text-accent-blue/80",
                  )}
                >
                  {pill.label}
                </span>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-accent-purple font-semibold">Structure:</span>
            <div className="inline-flex p-0.5 rounded-lg bg-accent-purple-surface/55 border border-accent-purple-border/80">
              {STRUCTURE_PILLS.map((pill) => {
                const IconComp = pill.icon;
                return (
                  <span
                    key={pill.id}
                    className={cn(
                      "px-2 py-0.5 rounded-md font-medium inline-flex items-center gap-1",
                      pill.active
                        ? "bg-accent-purple text-white shadow-2xs font-semibold"
                        : "text-accent-purple/85",
                    )}
                  >
                    {IconComp && <IconComp className="h-2.5 w-2.5" />}
                    <span>{pill.label}</span>
                  </span>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-1.5 ml-auto">
            <span className="text-accent-blue font-semibold">Source:</span>
            <span className="h-6 px-2 rounded-md border border-border-subtle bg-card text-text-main inline-flex items-center gap-2">
              <span>All Sources</span>
              <span className="text-[8px] text-text-muted">▼</span>
            </span>
          </div>
        </div>
      </div>

      {/* Feed */}
      <div className="space-y-2.5">
        {SHOWCASE_CONVERSATIONS.map((conv) => (
          <ReplicaConversationCard
            key={conv.conversation_id}
            conversation={conv}
            compact
          />
        ))}
      </div>
    </div>
  );
}
