import {
  Cloud,
  Lock,
  UploadCloud,
  DownloadCloud,
  History,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { SHOWCASE_SYNC } from "../../../data/desktopShowcaseData.js";
import {
  ReplicaPageHeader,
  ReplicaProgress,
} from "../DesktopPrimitives.jsx";
import { Card, CardContent } from "../../ui/card.jsx";
import { Badge } from "../../ui/badge.jsx";
import { cn } from "../../../lib/utils.js";

const MODE_TABS = [
  { id: "backup", label: "Backup Now", icon: UploadCloud, active: true },
  {
    id: "restore",
    label: "Restore from Drive",
    icon: DownloadCloud,
    active: false,
  },
  { id: "history", label: "History & Schedule", icon: History, active: false },
];

const BACKUP_PRESETS = [
  {
    label: "Filter: Needs Backup",
    cls: "border-accent-blue-border bg-accent-blue-surface/65 text-accent-blue",
  },
  {
    label: "Modified Only",
    cls: "border-presence-warning-border bg-presence-warning-surface/75 text-presence-warning",
  },
  {
    label: "Past 7 Days",
    cls: "border-accent-purple-border bg-accent-purple-surface/65 text-accent-purple",
  },
  {
    label: "Large (> 1 MB)",
    cls: "border-presence-active-border bg-presence-active-surface/70 text-presence-active",
  },
];

export function SyncView() {
  return (
    <div data-testid="desktop-page-sync" className="space-y-3.5">
      <ReplicaPageHeader
        icon={Cloud}
        title="Cloud Backup & Restore"
        badge={
          <Badge variant="outline" className="text-[10px] px-2 py-0">
            Google Drive
          </Badge>
        }
        description="Back up conversations, brain artifacts, and custom skills to your private Google Drive folder with optional AES-256-GCM encryption."
      />

      {/* DriveStatusCard replica */}
      <Card accent="green" className="shadow-xs">
        <CardContent className="p-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-presence-active-border bg-presence-active-surface text-presence-active">
              <Cloud className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-semibold text-text-main whitespace-nowrap">
                  Google Drive Backup Storage
                </span>
                <Badge variant="success" className="h-4.5 text-[10px] px-1.5">
                  Connected
                </Badge>
                <span className="inline-flex items-center gap-1 rounded-full border border-accent-blue-border bg-accent-blue-surface/55 px-2 py-0.5 text-[10px] text-accent-blue font-medium">
                  <span className="h-1.5 w-1.5 rounded-full bg-google-blue shrink-0" />
                  <span className="truncate">{SHOWCASE_SYNC.email}</span>
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:justify-end pointer-events-none">
            <div className="flex flex-col gap-1 flex-1 min-w-[180px] sm:flex-initial rounded-lg border border-accent-blue-border/80 bg-accent-blue-surface/40 px-2.5 py-1.5">
              <span className="text-[10px] font-medium text-text-main whitespace-nowrap">
                {SHOWCASE_SYNC.quotaLabel}
              </span>
              <ReplicaProgress value={SHOWCASE_SYNC.quotaPct} className="h-1.5" />
              <span className="text-[9.5px] text-text-muted font-mono whitespace-nowrap">
                {SHOWCASE_SYNC.appBackupsLabel}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="h-7 px-2.5 rounded-md border border-accent-blue-border/90 bg-white text-accent-blue text-[10.5px] font-medium inline-flex items-center gap-1 shadow-2xs whitespace-nowrap shrink-0">
                <ExternalLink className="h-3 w-3 shrink-0" />
                <span>Open Drive</span>
              </span>
              <span className="h-7 w-7 rounded-md border border-border-subtle bg-white text-text-muted inline-flex items-center justify-center shadow-2xs shrink-0">
                <RefreshCw className="h-3 w-3" />
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Unified Mode & Sync Controls Strip */}
      <div
        data-testid="sync-controls-strip"
        className="rounded-xl border border-border-subtle bg-card p-2.5 shadow-xs flex flex-col gap-2 pointer-events-none select-none"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-accent-blue-border/80 bg-accent-blue-surface/60 p-0.5">
            {MODE_TABS.map((tab) => {
              const Icon = tab.icon;
              return (
                <span
                  key={tab.id}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[10.5px] font-semibold whitespace-nowrap",
                    tab.active
                      ? "bg-accent-blue text-white shadow-2xs"
                      : "text-accent-blue/80",
                  )}
                >
                  <Icon className="h-3 w-3 shrink-0" />
                  <span>{tab.label}</span>
                </span>
              );
            })}
          </div>

          <div className="inline-flex items-center gap-1.5 shrink-0">
            <span className="h-7 px-2.5 rounded-md bg-accent-blue text-white text-[10.5px] font-medium inline-flex items-center whitespace-nowrap">
              Backup Everything
            </span>
            <span className="h-7 px-2.5 rounded-md border border-accent-blue-border bg-white text-accent-blue text-[10.5px] font-medium inline-flex items-center whitespace-nowrap">
              Custom Selection
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-border-subtle/60">
          <div className="flex items-center gap-1.5 rounded-lg border border-accent-purple-border/80 bg-accent-purple-surface/35 px-2.5 py-1 whitespace-nowrap">
            <Lock className="h-3 w-3 text-accent-purple shrink-0" />
            <span className="text-[10.5px] font-medium text-accent-purple">
              Encrypt Backups
            </span>
            <span className="inline-flex h-4 w-7 items-center rounded-full bg-accent-purple p-0.5 justify-end shrink-0">
              <span className="h-3 w-3 rounded-full bg-white shadow-2xs" />
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-[10.5px] whitespace-nowrap">
            <span className="font-medium text-accent-blue">Schedule:</span>
            <span className="h-7 px-2.5 rounded-md border border-border-subtle bg-accent-blue-surface/25 text-text-main inline-flex items-center gap-1.5">
              <span>{SHOWCASE_SYNC.scheduleLabel}</span>
              <span className="text-[8px] text-text-muted">▼</span>
            </span>
          </div>
        </div>
      </div>

      {/* Full Workspace Backup Card */}
      <Card accent="blue" className="shadow-xs">
        <CardContent className="p-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-google-blue" />
              <h4 className="text-xs font-semibold text-text-main">
                Full Workspace Backup
              </h4>
            </div>
            <p className="text-[11px] text-text-muted">
              {SHOWCASE_SYNC.inventorySummary}
            </p>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5 pointer-events-none">
              {BACKUP_PRESETS.map((preset) => (
                <span
                  key={preset.label}
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-[10px] font-medium whitespace-nowrap",
                    preset.cls,
                  )}
                >
                  {preset.label}
                </span>
              ))}
              <span className="rounded-full border border-accent-blue bg-accent-blue px-2 py-0.5 text-[10px] font-semibold text-white whitespace-nowrap">
                Browse All Items →
              </span>
            </div>
          </div>

          <button
            type="button"
            tabIndex={-1}
            aria-disabled="true"
            className="pointer-events-none shrink-0 whitespace-nowrap h-8 px-3.5 rounded-lg bg-accent-blue text-white text-xs font-semibold shadow-xs"
          >
            Start Backup
          </button>
        </CardContent>
      </Card>

      {/* Latest Encrypted Snapshot Status */}
      <Card accent="none" className="border border-border-subtle bg-card shadow-2xs">
        <CardContent className="p-3.5 flex items-center justify-between gap-3 text-[11px]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-7 w-7 rounded-lg bg-presence-active-surface border border-presence-active-border text-presence-active flex items-center justify-center shrink-0">
              <ShieldCheck className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0">
              <div className="font-mono font-semibold text-text-main truncate">
                {SHOWCASE_SYNC.latestSnapshot.name}
              </div>
              <div className="text-[10px] text-text-muted">
                {SHOWCASE_SYNC.latestSnapshot.timestamp} ·{" "}
                {SHOWCASE_SYNC.latestSnapshot.items}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Badge variant="purple" className="text-[9.5px] px-1.5 py-0">
              AES-256-GCM
            </Badge>
            <span className="font-mono font-semibold text-text-main">
              {SHOWCASE_SYNC.latestSnapshot.size}
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
