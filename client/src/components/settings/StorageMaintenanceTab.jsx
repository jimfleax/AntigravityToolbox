import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  fetchSystemStatus,
  checkDatabaseIntegrity,
  refreshDatabaseConnection,
  prunePresenceLocks,
} from "../../api/system.js";
import {
  SettingsSection,
  SettingsPathRow,
  SettingsStatGroup,
  SettingsStat,
  SettingsActionRow,
} from "./SettingsPrimitives.jsx";
import { Button } from "../ui/button.jsx";
import { Card, CardContent } from "../ui/card.jsx";
import { useToast } from "../ui/toast.jsx";
import { useContextMenu } from "../ui/context-menu.jsx";
import { Skeleton } from "../ui/skeleton.jsx";
import { StorageMaintenanceSkeleton } from "./SettingsSkeletons.jsx";
import {
  Database,
  HardDrive,
  ShieldCheck,
  RefreshCw,
  Copy,
  Trash2,
  CheckCircle2,
  FileText,
  AlertCircle,
} from "lucide-react";

export function StorageMaintenanceTab() {
  const queryClient = useQueryClient();
  const { showSuccess, showError } = useToast();
  const { openContextMenu } = useContextMenu();

  const [integrityState, setIntegrityState] = React.useState(null);

  const {
    data: statusData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["systemStatus"],
    queryFn: fetchSystemStatus,
  });

  // Prune Presence Locks Mutation
  const pruneMutation = useMutation({
    mutationFn: prunePresenceLocks,
    onSuccess: (data) => {
      refetch();
      showSuccess(
        "Presence Locks Pruned",
        `Cleaned ${data.prunedCount} orphaned lock file(s). Active locks remaining: ${data.activeCount}`,
      );
    },
    onError: (err) => {
      showError(
        "Prune Failed",
        err.message || "Could not prune presence lock files",
      );
    },
  });

  // Integrity Check Mutation
  const integrityMutation = useMutation({
    mutationFn: checkDatabaseIntegrity,
    onSuccess: (data) => {
      setIntegrityState(data);
      if (data.integrity === "ok") {
        showSuccess(
          "Integrity Check Passed",
          "SQLite PRAGMA quick_check reported healthy database",
        );
      } else {
        showError(
          "Integrity Issue Detected",
          `PRAGMA quick_check reported: ${data.integrity}`,
        );
      }
    },
    onError: (err) => {
      showError(
        "Integrity Check Failed",
        err.message || "Unable to execute quick_check",
      );
    },
  });

  // Refresh DB Connection Cache Mutation
  const refreshDbMutation = useMutation({
    mutationFn: refreshDatabaseConnection,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["systemStatus"] });
      showSuccess(
        "Database Cache Refreshed",
        data.message || "Connection instances re-initialized",
      );
    },
    onError: (err) => {
      showError(
        "Cache Refresh Failed",
        err.message || "Failed to re-initialize SQLite cache",
      );
    },
  });

  // Copy Diagnostics Report to Clipboard
  const handleCopyDiagnostics = async () => {
    if (!statusData) return;

    const report = [
      "# Antigravity Toolbox — System Diagnostics Report",
      `- **Generated**: ${new Date().toISOString()}`,
      `- **Platform**: ${statusData.system?.platform || "linux"} (${statusData.system?.node_version || "unknown"})`,
      `- **Uptime**: ${Math.floor((statusData.system?.uptime_seconds || 0) / 60)} minutes`,
      `- **SQLite Driver**: ${statusData.driver || "better-sqlite3"}`,
      `- **Database Size**: ${statusData.database?.size_formatted || "0 B"} (${statusData.database?.total_conversations || 0} indexed conversations)`,
      `- **WAL Journal Mode**: ${statusData.database?.wal_mode ? "Enabled" : "Disabled"}`,
      `- **Database Path**: ${statusData.database?.path || "N/A"}`,
      `- **Database Profile**: ${statusData.database?.profile || "unknown"}`,
      `- **Gemini Root**: ${statusData.paths?.geminiRoot || "N/A"} (${statusData.paths?.rootSource || "default-home"})`,
      `- **IDE Global State (state.vscdb)**: ${statusData.paths?.ideStateVscdb || "Not Detected"}`,
      `- **Projects Registry Exists**: ${statusData.paths?.projectsJsonExists ? "Yes" : "No"}`,
      `- **Summaries DB Exists**: ${statusData.paths?.summariesDbExists ? "Yes" : "No"}`,
      `- **Detected Terminal**: ${statusData.terminal?.detected || "None"}${statusData.terminal?.source ? ` (${statusData.terminal.source})` : ""}`,
      `- **Available Terminals**: ${(statusData.terminal?.available || []).join(", ") || "None"}`,
      `- **CLI Tools**: ${(statusData.cli_tools?.available || []).join(", ") || "None"}`,
    ].join("\n");

    try {
      await navigator.clipboard.writeText(report);
      showSuccess(
        "Diagnostics Copied",
        "Markdown diagnostic summary copied to clipboard",
      );
    } catch {
      showError("Clipboard Error", "Unable to write diagnostics to clipboard");
    }
  };

  const paths = statusData?.paths || {};
  const database = statusData?.database || {};
  const ideStateDb = statusData?.ide_state_db || null;
  const geminiRoot = paths.geminiRoot || "~/.gemini";
  const brainExists =
    paths.cliBrainExists !== undefined ? Boolean(paths.cliBrainExists) : Boolean(paths.valid);
  const presenceExists =
    paths.cliPresenceExists !== undefined
      ? Boolean(paths.cliPresenceExists)
      : Boolean(paths.valid);

  const systemPathItems = [
    {
      label: paths.rootSource
        ? `Gemini Root Directory (${paths.rootSource})`
        : "Gemini Root Directory",
      path: geminiRoot,
      status: paths.rootExists ? "Verified" : paths.hasAnySurface ? "Partial" : "Missing",
      variant: paths.rootExists ? "success" : paths.hasAnySurface ? "secondary" : "destructive",
    },
    {
      label: "Projects Registry",
      path: `${geminiRoot}/projects.json`,
      status: paths.projectsJsonExists ? "Present" : "Not Found",
      variant: paths.projectsJsonExists ? "success" : "secondary",
    },
    {
      label: database.profile
        ? `Conversation Summaries DB (${database.profile})`
        : "Conversation Summaries DB",
      path:
        database.path ||
        `${geminiRoot}/antigravity-cli/conversation_summaries.db`,
      status: paths.summariesDbExists ? "Connected" : "Missing",
      variant: paths.summariesDbExists ? "success" : "destructive",
    },
    {
      label: "Brain Directory (Artifacts)",
      path: `${geminiRoot}/antigravity-cli/brain`,
      status: brainExists ? "Mounted" : "Missing",
      variant: brainExists ? "success" : "secondary",
    },
    {
      label: "Presence Directory (Locks)",
      path: `${geminiRoot}/antigravity-cli/presence`,
      status: presenceExists ? "Active" : "Missing",
      variant: presenceExists ? "success" : "secondary",
    },
    ...(ideStateDb || paths.ideStateVscdb
      ? [
          {
            label: "IDE Global State (state.vscdb)",
            path: ideStateDb?.path || paths.ideStateVscdb,
            status: ideStateDb?.available ? "Connected" : "Detected",
            variant: ideStateDb?.available ? "success" : "secondary",
          },
        ]
      : []),
  ];

  if (isLoading) {
    return <StorageMaintenanceSkeleton />;
  }

  if (isError && !statusData) {
    return (
      <Card accent="red" className="shadow-xs" role="alert">
        <CardContent className="p-8 text-center space-y-3">
          <AlertCircle className="h-7 w-7 text-presence-destructive mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-text-main">
              Failed to load system diagnostics
            </p>
            <p className="text-xs text-text-muted max-w-md mx-auto">
              {error?.message ||
                "Unable to fetch database status and system paths."}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => refetch()}
            className="gap-1.5"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. Database Status Section */}
      <SettingsSection
        icon={Database}
        iconColor="accent-blue"
        title="SQLite Database Engine"
        description="Metadata catalog and full-text search index state."
        badge={`Driver: ${statusData?.driver || "better-sqlite3"}`}
      >
        <SettingsStatGroup>
          <SettingsStat
            label="Total Conversations"
            value={
              isLoading ? (
                <Skeleton className="inline-block h-6 w-16 align-middle" />
              ) : (
                (database.total_conversations?.toLocaleString() ?? 0)
              )
            }
            subtext="Indexed metadata records"
          />
          <SettingsStat
            label="Database File Size"
            value={
              isLoading ? (
                <Skeleton className="inline-block h-6 w-20 align-middle" />
              ) : (
                database.size_formatted || "0 B"
              )
            }
            subtext="conversation_summaries.db"
          />
          <SettingsStat
            label="Journal Mode"
            value={database.wal_mode ? "WAL Mode" : "Standard"}
            subtext="Write-Ahead Logging enabled"
            indicatorIcon={CheckCircle2}
          />
        </SettingsStatGroup>

        <SettingsPathRow label="Database File Location" path={database.path} />
      </SettingsSection>

      {/* 2. System Paths Inspector Section */}
      <SettingsSection
        icon={HardDrive}
        iconColor="presence-warning"
        title="System Paths Inspector"
        description="Verified Antigravity storage roots, databases, and presence lock sockets."
      >
        <div className="divide-y divide-border-subtle/50">
          {systemPathItems.map((item, idx) => (
            <SettingsPathRow
              key={idx}
              label={item.label}
              path={item.path}
              status={item.status}
              statusVariant={item.variant}
            />
          ))}
        </div>
      </SettingsSection>

      {/* 3. Interactive Maintenance Actions Section */}
      <div
        onContextMenu={(e) =>
          openContextMenu(
            e,
            [
              {
                id: "maint-prune",
                label: "Prune Stale Presence Locks",
                icon: Trash2,
                disabled: pruneMutation.isPending,
                onSelect: () => pruneMutation.mutate({ dryRun: false }),
              },
              {
                id: "maint-check",
                label: "Run SQLite Quick Check",
                icon: ShieldCheck,
                disabled: integrityMutation.isPending,
                onSelect: () => integrityMutation.mutate(),
              },
              {
                id: "maint-refresh-db",
                label: "Refresh Database Cache",
                icon: RefreshCw,
                disabled: refreshDbMutation.isPending,
                onSelect: () => refreshDbMutation.mutate(),
              },
              { type: "separator" },
              {
                id: "maint-copy-diag",
                label: "Copy System Diagnostics Report",
                icon: Copy,
                variant: "accent",
                onSelect: handleCopyDiagnostics,
              },
            ],
            { label: "Database maintenance menu" },
          )
        }
      >
        <SettingsSection
          icon={ShieldCheck}
          iconColor="accent-purple"
          title="Database & Cache Maintenance"
          description="Run diagnostics, prune dead agent locks, and refresh SQLite connection pools."
        >
        <div className="divide-y divide-border-subtle/50">
          {/* Prune Locks */}
          <SettingsActionRow
            icon={Trash2}
            iconColor="presence-destructive"
            title="Prune Stale Presence Locks"
            description="Scans presence/ and unlinks orphaned lock files left behind by terminated CLI processes."
            actionButton={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => pruneMutation.mutate({ dryRun: false })}
                disabled={pruneMutation.isPending}
                className="gap-1.5 cursor-pointer text-xs"
              >
                <Trash2 className="h-3.5 w-3.5 text-presence-destructive" />
                <span>
                  {pruneMutation.isPending ? "Pruning..." : "Prune Stale Locks"}
                </span>
              </Button>
            }
          />

          {/* SQLite Integrity Check */}
          <SettingsActionRow
            icon={ShieldCheck}
            iconColor="accent-blue"
            title="SQLite Integrity Quick Check"
            description="Executes PRAGMA quick_check; to verify B-tree indexing and table storage sanity."
            badge={
              integrityState
                ? integrityState.integrity === "ok"
                  ? "Integrity: OK"
                  : "Issues"
                : null
            }
            badgeVariant={
              integrityState?.integrity === "ok" ? "success" : "destructive"
            }
            actionButton={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => integrityMutation.mutate()}
                disabled={integrityMutation.isPending}
                className="gap-1.5 cursor-pointer text-xs"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-accent-blue" />
                <span>
                  {integrityMutation.isPending
                    ? "Verifying..."
                    : "Run Quick Check"}
                </span>
              </Button>
            }
          />

          {/* Refresh DB Connection */}
          <SettingsActionRow
            icon={RefreshCw}
            iconColor="presence-active"
            title="Refresh Database Cache"
            description="Re-opens cached database connection instances to pick up any schema or external CLI file updates."
            actionButton={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => refreshDbMutation.mutate()}
                disabled={refreshDbMutation.isPending}
                className="gap-1.5 cursor-pointer text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5 text-presence-active" />
                <span>
                  {refreshDbMutation.isPending
                    ? "Refreshing..."
                    : "Refresh DB Cache"}
                </span>
              </Button>
            }
          />

          {/* Copy Diagnostics Report */}
          <SettingsActionRow
            icon={FileText}
            iconColor="accent-purple"
            title="System Diagnostics Report"
            description="Copies a Markdown diagnostic summary covering system paths, driver, database metrics, and terminal info."
            actionButton={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyDiagnostics}
                className="gap-1.5 cursor-pointer text-xs"
              >
                <Copy className="h-3.5 w-3.5 text-accent-purple" />
                <span>Copy Diagnostics</span>
              </Button>
            }
          />
        </div>
      </SettingsSection>
      </div>
    </div>
  );
}

export default StorageMaintenanceTab;
