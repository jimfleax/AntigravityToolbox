import * as React from "react";
import { useSearchParams } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import {
  Settings,
  Terminal,
  HardDrive,
  Database,
  BookOpen,
  Activity,
  Cloud,
  RotateCcw,
  Download,
  Upload,
} from "lucide-react";
import { PageLayout } from "../components/layout/PageLayout.jsx";
import { AsyncBoundary } from "../components/common/AsyncBoundary.jsx";
import {
  StorageBreakdownSkeleton,
  StorageMaintenanceSkeleton,
  CloudAuthSettingsSkeleton,
} from "../components/settings/SettingsSkeletons.jsx";
import { Button } from "../components/ui/button.jsx";
import { Card } from "../components/ui/card.jsx";
import { Skeleton } from "../components/ui/skeleton.jsx";
import { useToast } from "../components/ui/toast.jsx";
import { useContextMenu } from "../components/ui/context-menu.jsx";
import { useSettings } from "../hooks/useSettings.js";
import { cn } from "../lib/utils.js";

const LazyTerminalSettingsTab = React.lazy(() =>
  import("../components/settings/TerminalSettingsTab.jsx").then((m) => ({
    default: m.TerminalSettingsTab,
  })),
);
const LazyStorageBreakdownTab = React.lazy(() =>
  import("../components/settings/StorageBreakdownTab.jsx").then((m) => ({
    default: m.StorageBreakdownTab,
  })),
);
const LazyStorageMaintenanceTab = React.lazy(() =>
  import("../components/settings/StorageMaintenanceTab.jsx").then((m) => ({
    default: m.StorageMaintenanceTab,
  })),
);
const LazyReadingDefaultsTab = React.lazy(() =>
  import("../components/settings/ReadingDefaultsTab.jsx").then((m) => ({
    default: m.ReadingDefaultsTab,
  })),
);
const LazyPollingPerformanceTab = React.lazy(() =>
  import("../components/settings/PollingPerformanceTab.jsx").then((m) => ({
    default: m.PollingPerformanceTab,
  })),
);
const LazyCloudAuthSettingsTab = React.lazy(() =>
  import("../components/settings/CloudAuthSettingsTab.jsx").then((m) => ({
    default: m.CloudAuthSettingsTab,
  })),
);

function SettingsTabSkeleton() {
  return (
    <div
      className="space-y-6"
      role="status"
      aria-label="Loading settings section"
    >
      <Card className="p-6 space-y-5 bg-card border border-border-subtle">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <Skeleton className="h-9 w-9 rounded-xl shrink-0" />
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-44 rounded" />
              <Skeleton className="h-3 w-64 sm:w-80 rounded" />
            </div>
          </div>
          <Skeleton className="h-5 w-20 rounded-full shrink-0" />
        </div>
        <div className="divide-y divide-border-subtle/50 space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="pt-3 first:pt-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1.5 flex-1">
                <Skeleton className="h-3.5 w-40 rounded" />
                <Skeleton className="h-3 w-64 rounded" />
              </div>
              <Skeleton className="h-8 w-28 rounded-lg shrink-0" />
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

const SETTINGS_TABS = [
  { id: "terminal", label: "Terminal & CLI", icon: Terminal },
  { id: "storage", label: "Storage", icon: HardDrive },
  { id: "database", label: "Database & Maintenance", icon: Database },
  { id: "reading", label: "Reading Defaults", icon: BookOpen },
  { id: "polling", label: "Live Polling", icon: Activity },
  { id: "cloud", label: "Cloud & Auth", icon: Cloud },
];

export function SettingsPage() {
  const [searchParams] = useSearchParams();
  const initialTabParam = searchParams.get("tab");
  const [activeTab, setActiveTab] = React.useState(() =>
    SETTINGS_TABS.some((t) => t.id === initialTabParam)
      ? initialTabParam
      : "terminal",
  );
  const { settings, resetDefaults, exportSettingsJson, importSettingsJson } =
    useSettings();
  const prefersReducedMotion = useReducedMotion();
  const disableMotion =
    prefersReducedMotion || settings?.animationsEnabled === false;
  const { showSuccess, showError } = useToast();
  const { openContextMenu } = useContextMenu();
  const fileInputRef = React.useRef(null);

  const handleResetDefaults = () => {
    resetDefaults();
    showSuccess(
      "Defaults Restored",
      "All client preferences have been reset to factory defaults",
    );
  };

  const handleExport = () => {
    try {
      exportSettingsJson();
      showSuccess("Settings Exported", "Configuration saved to JSON file");
    } catch {
      showError("Export Failed", "Unable to generate settings JSON file");
    }
  };

  const handleImportFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result;
      if (typeof content === "string") {
        const res = importSettingsJson(content);
        if (res.success) {
          showSuccess(
            "Settings Imported",
            "Client preferences updated successfully",
          );
        } else {
          showError(
            "Import Error",
            res.error || "Failed to parse settings JSON",
          );
        }
      }
    };
    reader.onerror = () => {
      showError("File Read Error", "Could not read chosen file");
    };
    reader.readAsText(file);
    // Reset file input so same file can be selected again
    e.target.value = "";
  };

  const handleSettingsMenu = (e) => {
    openContextMenu(
      e,
      [
        { type: "label", label: "Settings Sections" },
        ...SETTINGS_TABS.map((tab) => ({
          id: `set-tab-${tab.id}`,
          label: tab.label,
          icon: tab.icon,
          checked: activeTab === tab.id,
          onSelect: () => setActiveTab(tab.id),
        })),
        { type: "separator" },
        {
          id: "set-export",
          label: "Export Settings JSON",
          icon: Download,
          onSelect: handleExport,
        },
        {
          id: "set-import",
          label: "Import Settings JSON",
          icon: Upload,
          onSelect: () => fileInputRef.current?.click(),
        },
        { type: "separator" },
        {
          id: "set-reset",
          label: "Reset All Defaults",
          icon: RotateCcw,
          variant: "destructive",
          onSelect: handleResetDefaults,
        },
      ],
      { label: "Settings menu" },
    );
  };

  return (
    <PageLayout size="narrow">
      {/* 1. Header with unified icon and description */}
      <PageLayout.Header
        title="System Settings"
        icon={Settings}
        description="Configure CLI discovery roots, database maintenance, reading defaults, and terminal launcher"
      />

      {/* 2. Standardized Category Sliding Pill Bar */}
      <div
        onContextMenu={handleSettingsMenu}
        className="relative flex p-1 rounded-xl bg-accent-blue-surface/65 border border-accent-blue-border/85 shadow-xs w-full overflow-x-auto scrollbar-none"
      >
        {SETTINGS_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          const Icon = tab.icon;

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "relative flex-auto shrink-0 min-w-[120px] flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer select-none whitespace-nowrap",
                isActive
                  ? "text-white font-bold"
                  : "text-accent-blue/80 hover:text-accent-blue",
              )}
              aria-pressed={isActive}
            >
              {isActive &&
                (disableMotion ? (
                  <div className="absolute inset-0 rounded-lg bg-accent-blue shadow-xs" />
                ) : (
                  <motion.div
                    layoutId="settingsActiveTabPill"
                    className="absolute inset-0 rounded-lg bg-accent-blue shadow-xs"
                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                  />
                ))}
              <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" />
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 3. Animated Tab Content Panels */}
      <div className="min-h-[420px]">
        <AsyncBoundary
          resetKeys={[activeTab]}
          errorTitle="Failed to load settings section"
          fallback={
            activeTab === "storage" ? (
              <StorageBreakdownSkeleton />
            ) : activeTab === "database" ? (
              <StorageMaintenanceSkeleton />
            ) : activeTab === "cloud" ? (
              <CloudAuthSettingsSkeleton />
            ) : (
              <SettingsTabSkeleton />
            )
          }
        >
          <motion.div
            key={activeTab}
            initial={disableMotion ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={
              disableMotion
                ? { duration: 0 }
                : { duration: 0.14, ease: "easeOut" }
            }
          >
            {activeTab === "terminal" && <LazyTerminalSettingsTab />}
            {activeTab === "storage" && <LazyStorageBreakdownTab />}
            {activeTab === "database" && <LazyStorageMaintenanceTab />}
            {activeTab === "reading" && <LazyReadingDefaultsTab />}
            {activeTab === "polling" && <LazyPollingPerformanceTab />}
            {activeTab === "cloud" && <LazyCloudAuthSettingsTab />}
          </motion.div>
        </AsyncBoundary>
      </div>

      {/* 4. Bottom Global Actions Footer */}
      <div
        onContextMenu={handleSettingsMenu}
        className="p-4 rounded-xl bg-card border border-border-subtle shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3 text-xs"
      >
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleResetDefaults}
          className="gap-1.5 text-text-muted hover:text-presence-destructive cursor-pointer w-full sm:w-auto"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset All Defaults</span>
        </Button>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          {/* Hidden File Input for Settings Import */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
          />

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            className="gap-1.5 cursor-pointer flex-1 sm:flex-initial"
          >
            <Upload className="h-3.5 w-3.5 text-accent-purple" />
            <span>Import JSON</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExport}
            className="gap-1.5 cursor-pointer flex-1 sm:flex-initial"
          >
            <Download className="h-3.5 w-3.5 text-accent-blue" />
            <span>Export JSON</span>
          </Button>
        </div>
      </div>
    </PageLayout>
  );
}

export default SettingsPage;
