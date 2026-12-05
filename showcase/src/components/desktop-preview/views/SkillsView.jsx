import {
  Sparkles,
  LayoutGrid,
  Columns2,
  Copy,
  MoreVertical,
} from "lucide-react";
import {
  SHOWCASE_SKILLS,
  SKILL_SOURCE_TABS,
} from "../../../data/desktopShowcaseData.js";
import {
  ReplicaEntityCard,
  ReplicaPageHeader,
  ReplicaSearchBar,
  ReplicaViewToggle,
} from "../DesktopPrimitives.jsx";
import { Badge } from "../../ui/badge.jsx";
import { cn } from "../../../lib/utils.js";

const SOURCE_TONES = {
  blue: {
    active: "bg-accent-blue text-white border-accent-blue shadow-2xs",
    inactive:
      "bg-accent-blue-surface/45 text-accent-blue border-accent-blue-border",
    count: "text-accent-blue border-accent-blue-border/60",
  },
  purple: {
    active: "bg-accent-purple text-white border-accent-purple shadow-2xs",
    inactive:
      "bg-accent-purple-surface/50 text-accent-purple border-accent-purple-border",
    count: "text-accent-purple border-accent-purple-border/60",
  },
  green: {
    active:
      "bg-presence-active text-white border-presence-active shadow-2xs",
    inactive:
      "bg-presence-active-surface/55 text-presence-active border-presence-active-border",
    count: "text-presence-active border-presence-active-border/60",
  },
};

export function SkillsView() {
  return (
    <div data-testid="desktop-page-skills" className="space-y-3.5">
      <ReplicaPageHeader
        icon={Sparkles}
        iconColor="text-accent-blue"
        title="Skills"
        description="Explore, inspect, and operate with all global and built-in agent skills."
        actions={
          <ReplicaViewToggle
            activeValue="grid"
            options={[
              { value: "grid", label: "Grid View", icon: LayoutGrid },
              { value: "split", label: "Split View", icon: Columns2 },
            ]}
          />
        }
      />

      {/* Source Filter Pills */}
      <div className="flex items-center gap-1.5 pointer-events-none select-none">
        {SKILL_SOURCE_TABS.map((tab, idx) => {
          const isActive = idx === 0;
          const tone = SOURCE_TONES[tab.tone] || SOURCE_TONES.blue;
          return (
            <span
              key={tab.id}
              className={cn(
                "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[10.5px] font-semibold border",
                isActive ? tone.active : tone.inactive,
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  "px-1.5 rounded-full text-[9.5px] font-mono border",
                  isActive
                    ? "bg-white/20 text-white border-transparent font-bold"
                    : cn("bg-white/90", tone.count),
                )}
              >
                {tab.count}
              </span>
            </span>
          );
        })}
      </div>

      {/* Toolbar */}
      <div className="rounded-xl border border-border-subtle bg-card p-2.5 shadow-2xs pointer-events-none">
        <ReplicaSearchBar
          placeholder="Search skills by name or description..."
          sortLabel="Name (A-Z)"
        />
      </div>

      {/* 3-Column Grid of SkillCards */}
      <div className="grid grid-cols-3 gap-3">
        {SHOWCASE_SKILLS.map((skill) => {
          const isBuiltin = skill.source === "builtin";
          return (
            <ReplicaEntityCard
              key={skill.name}
              fullHeight
              accent={isBuiltin ? "green" : "purple"}
              icon={Sparkles}
              iconClassName={
                isBuiltin
                  ? "bg-presence-active-surface text-presence-active border-presence-active-border"
                  : "bg-accent-purple-surface text-accent-purple border-accent-purple-border"
              }
              title={skill.name}
              badges={
                <Badge
                  className={cn(
                    "text-[9px] font-medium px-1.5 py-0 border shrink-0",
                    isBuiltin
                      ? "bg-presence-active-surface text-presence-active border-presence-active-border"
                      : "bg-accent-purple-surface text-accent-purple border-accent-purple-border",
                  )}
                >
                  {isBuiltin ? "Built-in" : "User"}
                </Badge>
              }
              body={skill.description}
              metaItems={[skill.updated]}
              actions={
                <span className="inline-flex items-center gap-1 text-text-muted pointer-events-none">
                  <Copy className="h-2.5 w-2.5" />
                  <MoreVertical className="h-3 w-3" />
                </span>
              }
            />
          );
        })}
      </div>
    </div>
  );
}
