import {
  Layers,
  Columns2,
  LayoutGrid,
  ClipboardList,
  Code2,
  Terminal,
  Image as ImageIcon,
  FileText,
  FolderGit2,
  Copy,
  Download,
  Maximize2,
} from "lucide-react";
import {
  ARTIFACT_CATEGORY_TABS,
  SHOWCASE_ARTIFACTS,
} from "../../../data/desktopShowcaseData.js";
import {
  ReplicaEntityCard,
  ReplicaPageHeader,
  ReplicaSearchBar,
  ReplicaViewToggle,
} from "../DesktopPrimitives.jsx";
import { Badge } from "../../ui/badge.jsx";
import { cn } from "../../../lib/utils.js";

const CATEGORY_TONES = {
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
  amber: {
    active:
      "bg-presence-warning text-white border-presence-warning shadow-2xs",
    inactive:
      "bg-presence-warning-surface/65 text-presence-warning border-presence-warning-border",
    count: "text-presence-warning border-presence-warning-border/60",
  },
  red: {
    active:
      "bg-presence-destructive text-white border-presence-destructive shadow-2xs",
    inactive:
      "bg-presence-destructive-surface/55 text-presence-destructive border-presence-destructive-border",
    count: "text-presence-destructive border-presence-destructive-border/60",
  },
};

const ARTIFACT_ICONS = {
  all: Layers,
  plan: ClipboardList,
  document: FileText,
  code: Code2,
  scratch: Terminal,
  image: ImageIcon,
};

const ARTIFACT_CARD_THEME = {
  plan: {
    accent: "purple",
    iconClass:
      "bg-accent-purple-surface text-accent-purple border-accent-purple-border",
    badgeClass:
      "bg-accent-purple-surface text-accent-purple border-accent-purple-border",
  },
  document: {
    accent: "blue",
    iconClass:
      "bg-accent-blue-surface text-accent-blue border-accent-blue-border",
    badgeClass:
      "bg-accent-blue-surface text-accent-blue border-accent-blue-border",
  },
  code: {
    accent: "green",
    iconClass:
      "bg-presence-active-surface text-presence-active border-presence-active-border",
    badgeClass:
      "bg-presence-active-surface text-presence-active border-presence-active-border",
  },
};

export function ArtifactsView() {
  const selected = SHOWCASE_ARTIFACTS[0];

  return (
    <div data-testid="desktop-page-artifacts" className="space-y-3.5">
      <ReplicaPageHeader
        icon={Layers}
        title="Artifacts"
        description="Browse, filter, and inspect generated plans, code snippets, walkthroughs, and brain files across all workspaces"
        actions={
          <ReplicaViewToggle
            activeValue="split"
            options={[
              { value: "split", label: "Split View", icon: Columns2 },
              { value: "grid", label: "Grid", icon: LayoutGrid },
            ]}
          />
        }
      />

      {/* Category Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 pointer-events-none select-none">
        {ARTIFACT_CATEGORY_TABS.map((tab, idx) => {
          const isActive = idx === 0;
          const Icon = ARTIFACT_ICONS[tab.id] || Layers;
          const tone = CATEGORY_TONES[tab.tone] || CATEGORY_TONES.blue;
          return (
            <span
              key={tab.id}
              className={cn(
                "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[10.5px] font-semibold border whitespace-nowrap",
                isActive ? tone.active : tone.inactive,
              )}
            >
              <Icon className="h-3 w-3 shrink-0" />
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

      {/* Filter Toolbar */}
      <div className="rounded-xl border border-border-subtle bg-card p-2.5 shadow-2xs pointer-events-none flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <ReplicaSearchBar
            placeholder="Search by file name, conversation, or summary..."
            sortLabel="Last Modified"
          />
        </div>
        <div className="h-7.5 px-2.5 rounded-lg border border-accent-blue-border/85 bg-accent-blue-surface/20 text-[10.5px] text-text-main inline-flex items-center gap-1.5 shrink-0">
          <FolderGit2 className="h-3 w-3 text-accent-blue" />
          <span>All Projects</span>
          <span className="text-[8px] text-text-muted">▼</span>
        </div>
      </div>

      {/* Split View */}
      <div
        data-testid="artifacts-split-grid"
        className="grid grid-cols-12 gap-3.5 items-start"
      >
        <div
          data-testid="artifacts-list-column"
          className="col-span-5 space-y-2.5"
        >
          {SHOWCASE_ARTIFACTS.map((art, idx) => {
            const theme =
              ARTIFACT_CARD_THEME[art.category] || ARTIFACT_CARD_THEME.document;
            const Icon = ARTIFACT_ICONS[art.category] || FileText;
            return (
              <ReplicaEntityCard
                key={art.id}
                accent={theme.accent}
                isSelected={idx === 0}
                icon={Icon}
                iconClassName={theme.iconClass}
                title={art.name}
                badges={
                  <>
                    {art.requestFeedback && (
                      <Badge className="text-[9px] px-1.5 py-0 bg-presence-warning-surface text-presence-warning border-presence-warning-border">
                        Feedback
                      </Badge>
                    )}
                    <Badge
                      className={cn(
                        "text-[9px] px-1.5 py-0 border",
                        theme.badgeClass,
                      )}
                    >
                      {art.badge}
                    </Badge>
                  </>
                }
                body={art.summary}
                metaItems={[
                  art.project_name,
                  art.conversation_title,
                  art.time_ago,
                ]}
              />
            );
          })}
        </div>

        {/* Right: SleekMarkdownReader Replica */}
        <div className="col-span-7 flex flex-col bg-card rounded-2xl border border-accent-blue-border/85 shadow-[0_4px_20px_-6px_rgba(66,133,244,0.16)] overflow-hidden">
          <div className="px-3 py-2 border-b border-accent-blue-border/75 bg-gradient-to-r from-accent-blue-surface/45 via-white to-accent-purple-surface/25 space-y-1.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-6 h-6 rounded-lg bg-accent-purple-surface text-accent-purple border border-accent-purple-border flex items-center justify-center shrink-0">
                  <ClipboardList className="h-3.5 w-3.5" />
                </div>
                <span className="text-[12px] font-bold text-text-main truncate">
                  {selected.name}
                </span>
                <Badge variant="secondary" className="text-[9.5px] px-1.5 py-0">
                  plan
                </Badge>
              </div>

              <div className="flex items-center gap-1 text-text-muted pointer-events-none">
                <span className="p-1 rounded hover:bg-surface-hover">
                  <Copy className="h-3 w-3" />
                </span>
                <span className="p-1 rounded hover:bg-surface-hover">
                  <Download className="h-3 w-3" />
                </span>
                <span className="p-1 rounded hover:bg-surface-hover">
                  <Maximize2 className="h-3 w-3" />
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-[10px]">
              <div className="inline-flex p-0.5 rounded-lg bg-white/80 border border-border-subtle/80 pointer-events-none">
                {["Preview", "Raw", "Outline", "Info"].map((tab, i) => (
                  <span
                    key={tab}
                    className={cn(
                      "px-2 py-0.5 rounded-md font-semibold",
                      i === 0
                        ? "bg-accent-blue text-white"
                        : "text-text-muted",
                    )}
                  >
                    {tab}
                  </span>
                ))}
              </div>
              <span className="font-mono text-text-muted">
                {selected.size} · {selected.modified_date}
              </span>
            </div>
          </div>

          <div className="p-3.5 space-y-2.5 text-[11px] text-text-main overflow-hidden">
            <h4 className="text-sm font-bold text-text-main border-b border-border-subtle/60 pb-1">
              OAuth PKCE &amp; Encrypted Snapshot Plan
            </h4>
            <p className="text-text-muted leading-relaxed">
              Refresh Google Drive access tokens proactively before snapshot
              upload using exponential backoff and encrypted local key storage.
            </p>
            <div className="p-2.5 rounded-r-xl border border-l-4 border-l-accent-purple border-border-subtle bg-accent-purple-surface/35">
              <p className="text-[10px] font-bold text-accent-purple uppercase tracking-wider">
                Important
              </p>
              <p className="text-[10.5px] text-text-main mt-0.5">
                All snapshot payloads are encrypted locally with AES-256-GCM
                before leaving the workstation.
              </p>
            </div>
            <div className="rounded-lg border border-border-subtle bg-canvas/85 p-2.5 font-mono text-[10px] text-text-main space-y-0.5">
              <div>
                <span className="text-[#cf222e] font-semibold">const</span>{" "}
                token ={" "}
                <span className="text-[#cf222e] font-semibold">await</span>{" "}
                <span className="text-[#8250df]">refreshDriveToken</span>
                (session);
              </div>
              <div>
                <span className="text-[#cf222e] font-semibold">await</span>{" "}
                <span className="text-[#8250df]">encryptSnapshot</span>(archive,
                passphrase);
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
