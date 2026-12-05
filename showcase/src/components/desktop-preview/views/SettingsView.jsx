import {
  Settings,
  Terminal,
  HardDrive,
  Database,
  BookOpen,
  Activity,
  Cloud,
  Code2,
  FolderGit2,
  CheckCircle2,
  Play,
  RotateCcw,
  Save,
  Download,
} from "lucide-react";
import { SHOWCASE_SETTINGS } from "../../../data/desktopShowcaseData.js";
import { ReplicaPageHeader } from "../DesktopPrimitives.jsx";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../../ui/card.jsx";
import { Badge } from "../../ui/badge.jsx";
import { cn } from "../../../lib/utils.js";

const SETTINGS_TABS = [
  { id: "terminal", label: "Terminal & CLI", icon: Terminal, active: true },
  { id: "storage", label: "Storage", icon: HardDrive, active: false },
  { id: "database", label: "Database", icon: Database, active: false },
  { id: "reading", label: "Reading", icon: BookOpen, active: false },
  { id: "polling", label: "Polling", icon: Activity, active: false },
  { id: "cloud", label: "Cloud & Auth", icon: Cloud, active: false },
];

export function SettingsView() {
  return (
    <div data-testid="desktop-page-settings" className="space-y-3.5 max-w-3xl mx-auto">
      <ReplicaPageHeader
        icon={Settings}
        title="System Settings"
        description="Configure CLI discovery roots, database maintenance, reading defaults, and terminal launcher"
      />

      {/* Standardized Category Sliding Pill Bar */}
      <div className="flex p-1 rounded-xl bg-accent-blue-surface/65 border border-accent-blue-border/85 shadow-2xs pointer-events-none select-none">
        {SETTINGS_TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <span
              key={tab.id}
              className={cn(
                "flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-[10.5px] font-semibold whitespace-nowrap",
                tab.active
                  ? "bg-accent-blue text-white shadow-xs font-bold"
                  : "text-accent-blue/80",
              )}
            >
              <Icon className="h-3 w-3 shrink-0" />
              <span>{tab.label}</span>
            </span>
          );
        })}
      </div>

      {/* TerminalSettingsTab -> SettingsSection */}
      <Card accent="green" className="shadow-xs overflow-hidden">
        <CardHeader className="p-4 pb-3 border-b border-presence-active-border/65 bg-gradient-to-r from-presence-active-surface/45 via-white/60 to-transparent">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-1.5 rounded-lg border bg-presence-active-surface border-presence-active-border text-presence-active shrink-0">
                <Terminal className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <CardTitle className="text-sm text-text-main">
                  Terminal &amp; CLI Launcher
                </CardTitle>
                <CardDescription className="text-[11px] text-text-muted mt-0.5 truncate">
                  Configure external terminal emulator execution when resuming CLI
                  conversations from the Hub.
                </CardDescription>
              </div>
            </div>
            <Badge variant="success" className="text-[10px] font-mono shrink-0">
              Detected: {SHOWCASE_SETTINGS.detectedTerminal}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="p-4 pt-3 space-y-0 pointer-events-none select-none">
          {/* Row 1 */}
          <div className="py-2.5 flex items-center justify-between gap-3 border-b border-border-subtle/50 text-[11px]">
            <div>
              <div className="font-semibold text-text-main">
                Terminal Emulator
              </div>
              <div className="text-[10.5px] text-text-muted">
                3 installed terminal(s) detected on system (PATH scan).
              </div>
            </div>
            <div className="w-52 h-7.5 px-2.5 rounded-lg border border-border-subtle bg-card flex items-center justify-between text-[11px] text-text-main shrink-0">
              <span className="truncate">{SHOWCASE_SETTINGS.emulatorLabel}</span>
              <span className="text-[8px] text-text-muted">▼</span>
            </div>
          </div>

          {/* Row 2 */}
          <div className="py-2.5 flex items-center justify-between gap-3 border-b border-border-subtle/50 text-[11px]">
            <div>
              <div className="flex items-center gap-1.5 font-semibold text-text-main">
                <Code2 className="h-3.5 w-3.5 text-accent-blue" />
                <span>CLI Resume Command Template</span>
              </div>
              <div className="flex items-center gap-1.5 pt-1 text-[10px] text-text-muted">
                <span>Insert:</span>
                <span className="px-1.5 py-0.5 rounded font-mono bg-accent-blue-surface text-accent-blue border border-accent-blue-border">
                  {"{id}"}
                </span>
                <span className="px-1.5 py-0.5 rounded font-mono bg-accent-purple-surface text-accent-purple border border-accent-purple-border">
                  {"{workspace}"}
                </span>
              </div>
            </div>
            <div className="w-52 h-7.5 px-2.5 rounded-lg border border-border-subtle bg-card flex items-center font-mono text-[11px] text-text-main shrink-0">
              {SHOWCASE_SETTINGS.resumeTemplate}
            </div>
          </div>

          {/* Row 3 */}
          <div className="py-2.5 flex items-center justify-between gap-3 border-b border-border-subtle/50 text-[11px]">
            <div>
              <div className="flex items-center gap-1.5 font-semibold text-text-main">
                <FolderGit2 className="h-3.5 w-3.5 text-accent-blue" />
                <span>Launch Working Directory Policy</span>
              </div>
              <div className="text-[10.5px] text-text-muted">
                Determines the starting working directory for spawned terminal
                processes.
              </div>
            </div>
            <div className="w-52 h-7.5 px-2.5 rounded-lg border border-border-subtle bg-card flex items-center justify-between text-[11px] text-text-main shrink-0">
              <span className="truncate">{SHOWCASE_SETTINGS.cwdPolicy}</span>
              <span className="text-[8px] text-text-muted">▼</span>
            </div>
          </div>

          {/* Live Command Preview */}
          <div className="py-2.5 space-y-1 text-[11px]">
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-semibold uppercase tracking-wider text-text-muted">
                Command Execution Preview
              </span>
              <span className="inline-flex items-center gap-1 text-presence-active font-medium">
                <CheckCircle2 className="h-3 w-3" />
                Valid template
              </span>
            </div>
            <div className="font-mono text-[10.5px] text-text-main py-1.5 px-2.5 rounded-lg bg-surface-hover/70 border border-border-subtle/40 truncate">
              {SHOWCASE_SETTINGS.previewCommand}
            </div>
          </div>

          {/* Action Buttons Footer */}
          <div className="pt-2.5 flex items-center justify-between border-t border-border-subtle/50">
            <span className="h-7 px-2.5 rounded-lg border border-accent-blue-border bg-white text-accent-blue text-[11px] font-medium inline-flex items-center gap-1.5">
              <Play className="h-3 w-3 text-presence-active" />
              <span>Test Launcher</span>
            </span>

            <div className="flex items-center gap-1.5">
              <span className="h-7 px-2.5 rounded-lg text-text-muted text-[11px] font-medium inline-flex items-center gap-1">
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </span>
              <span className="h-7 px-3 rounded-lg bg-accent-blue/60 text-white text-[11px] font-semibold inline-flex items-center gap-1">
                <Save className="h-3 w-3" />
                <span>Save Changes</span>
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Bottom Global Actions Footer */}
      <div className="p-3 rounded-xl bg-card border border-border-subtle shadow-2xs flex items-center justify-between text-[11px] pointer-events-none select-none">
        <span className="h-7 px-2.5 rounded-lg border border-border-subtle text-text-muted inline-flex items-center gap-1.5">
          <RotateCcw className="h-3 w-3" />
          <span>Reset All Defaults</span>
        </span>
        <span className="h-7 px-2.5 rounded-lg border border-border-subtle text-text-main inline-flex items-center gap-1.5">
          <Download className="h-3 w-3 text-accent-blue" />
          <span>Export JSON</span>
        </span>
      </div>
    </div>
  );
}
