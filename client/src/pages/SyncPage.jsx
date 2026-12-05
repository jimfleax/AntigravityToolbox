import * as React from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import {
  Cloud,
  Lock,
  UploadCloud,
  DownloadCloud,
  History,
  AlertTriangle,
} from "lucide-react";
import { PageLayout } from "../components/layout/PageLayout.jsx";
import { Button } from "../components/ui/button.jsx";
import { Badge } from "../components/ui/badge.jsx";
import { Card, CardContent } from "../components/ui/card.jsx";
import { Switch } from "../components/ui/switch.jsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select.jsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog.jsx";
import { formatFileSize } from "../lib/formatters.js";
import { useToast } from "../components/ui/toast.jsx";
import { useContextMenu } from "../components/ui/context-menu.jsx";
import { useAuth } from "../hooks/useAuth.jsx";
import { useSettings } from "../hooks/useSettings.js";
import { useSyncJobProgress } from "../hooks/useSyncJobProgress.js";
import {
  cancelSyncJob,
  fetchDriveStatus,
  fetchRestoreJobs,
  fetchSnapshots,
  fetchSyncConfig,
  fetchSyncInventory,
  rollbackRestoreJob,
  startBackup,
  updateSyncConfig,
} from "../api/sync.js";
import { DriveStatusCard } from "../components/sync/DriveStatusCard.jsx";
import { PassphraseDialog } from "../components/sync/PassphraseDialog.jsx";
import { SelectiveBackupPicker } from "../components/sync/SelectiveBackupPicker.jsx";
import { BackupProgressPanel } from "../components/sync/BackupProgressPanel.jsx";
import { SnapshotsList } from "../components/sync/SnapshotsList.jsx";
import { AsyncBoundary } from "../components/common/AsyncBoundary.jsx";
import { Skeleton } from "../components/ui/skeleton.jsx";
import { TableRowsSkeleton } from "../components/common/Skeletons.jsx";

const LazyRestorePreviewModal = React.lazy(() =>
  import("../components/sync/RestorePreviewModal.jsx").then((m) => ({
    default: m.RestorePreviewModal,
  })),
);
const LazyRestoreHistoryTable = React.lazy(() =>
  import("../components/sync/RestoreHistoryTable.jsx").then((m) => ({
    default: m.RestoreHistoryTable,
  })),
);

const MODE_TABS = [
  { id: "backup", label: "Backup Now", icon: UploadCloud },
  { id: "restore", label: "Restore from Drive", icon: DownloadCloud },
  { id: "history", label: "History & Schedule", icon: History },
];

const POST_RESTORE_INVALIDATION_KEYS = [
  ["conversations"],
  ["conversationStats"],
  ["projects"],
  ["artifacts"],
  ["skills"],
  ["restore", "jobs"],
  ["sync", "inventory"],
  ["systemStatus"],
  ["storageBreakdown"],
];

function parsePreselectToken(raw) {
  if (typeof raw !== "string") return null;
  const idx = raw.indexOf(":");
  if (idx <= 0) return null;
  const type = raw.slice(0, idx);
  const key = raw.slice(idx + 1);
  if (!key) return null;
  if (type === "chat" || type === "artifact" || type === "skill") {
    return { type, key };
  }
  return null;
}

export function SyncPage() {
  const { user } = useAuth();
  const { settings } = useSettings();
  const { showSuccess, showError } = useToast();
  const { openContextMenu } = useContextMenu();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const prefersReducedMotion = useReducedMotion();
  const disableMotion =
    prefersReducedMotion || settings?.animationsEnabled === false;

  const [mode, setMode] = React.useState("backup");
  const [selectionMode, setSelectionMode] = React.useState("all");
  const [selectedChats, setSelectedChats] = React.useState(() => new Set());
  const [selectedArtifacts, setSelectedArtifacts] = React.useState(
    () => new Set(),
  );
  const [selectedSkills, setSelectedSkills] = React.useState(() => new Set());
  const [pendingPreselect, setPendingPreselect] = React.useState(() =>
    parsePreselectToken(searchParams.get("preselect")),
  );

  const [driveErrorCode, setDriveErrorCode] = React.useState(() =>
    searchParams.get("drive_error"),
  );
  const [integrationRevoked, setIntegrationRevoked] = React.useState(false);

  const [passphraseDialogMode, setPassphraseDialogMode] = React.useState(null);
  const [passphraseError, setPassphraseError] = React.useState(null);
  const [savingPassphrase, setSavingPassphrase] = React.useState(false);

  const [activeJobMeta, setActiveJobMeta] = React.useState(null);
  const [pickerPreset, setPickerPreset] = React.useState(null);
  const [startingBackup, setStartingBackup] = React.useState(false);
  const [cancellingJob, setCancellingJob] = React.useState(false);
  const [confirmUploadOpen, setConfirmUploadOpen] = React.useState(false);

  const [restoreTarget, setRestoreTarget] = React.useState(null);

  // Handle ?drive_connected=1 or ?drive_error=... on mount
  React.useEffect(() => {
    const errParam = searchParams.get("drive_error");
    const connParam = searchParams.get("drive_connected");
    if (errParam) {
      setDriveErrorCode(errParam);
    }
    if (connParam === "1") {
      setIntegrationRevoked(false);
      showSuccess(
        "Google Drive connected",
        "Your Google Drive backup folder is ready.",
      );
      queryClient.invalidateQueries({ queryKey: ["drive", "status"] });
      queryClient.invalidateQueries({ queryKey: ["auth", "session"] });
    }
    if (errParam || connParam) {
      const next = new URLSearchParams(searchParams);
      next.delete("drive_error");
      next.delete("drive_connected");
      setSearchParams(next, { replace: true });
    }
  }, []);

  const handleApiError = React.useCallback((err) => {
    if (err?.code === "INTEGRATION_ERROR") {
      setIntegrationRevoked(true);
    }
  }, []);

  const driveStatusQuery = useQuery({
    queryKey: ["drive", "status"],
    queryFn: async () => {
      try {
        const res = await fetchDriveStatus();
        if (res?.connected) setIntegrationRevoked(false);
        return res;
      } catch (err) {
        handleApiError(err);
        throw err;
      }
    },
    retry: false,
  });

  const syncConfigQuery = useQuery({
    queryKey: ["sync", "config"],
    queryFn: fetchSyncConfig,
    retry: false,
  });

  const needsFullInventory =
    selectionMode === "custom" || Boolean(pendingPreselect);

  const inventoryQuery = useQuery({
    queryKey: ["sync", "inventory", needsFullInventory ? "full" : "summary"],
    queryFn: () =>
      fetchSyncInventory(needsFullInventory ? {} : { summaryOnly: "1" }),
    enabled: mode === "backup",
    retry: false,
  });

  const isConnected =
    Boolean(driveStatusQuery.data?.connected) && !integrationRevoked;

  const snapshotsQuery = useQuery({
    queryKey: ["sync", "snapshots"],
    queryFn: async () => {
      try {
        return await fetchSnapshots();
      } catch (err) {
        handleApiError(err);
        throw err;
      }
    },
    enabled: isConnected && mode === "restore",
    retry: false,
  });

  const restoreJobsQuery = useQuery({
    queryKey: ["restore", "jobs"],
    queryFn: fetchRestoreJobs,
    enabled: mode === "history",
    retry: false,
  });

  // Hydrate ?preselect= once inventory resolves
  React.useEffect(() => {
    if (!pendingPreselect || !inventoryQuery.data) return;
    const inv = inventoryQuery.data;
    if (pendingPreselect.type === "chat") {
      const found = inv.chats?.find(
        (c) => c.entityKey === pendingPreselect.key,
      );
      if (found) setSelectedChats((prev) => new Set(prev).add(found.entityKey));
    } else if (pendingPreselect.type === "artifact") {
      const found = inv.artifacts?.find(
        (a) => a.entityKey === pendingPreselect.key,
      );
      if (found)
        setSelectedArtifacts((prev) => new Set(prev).add(found.entityKey));
    } else if (pendingPreselect.type === "skill") {
      const found = inv.skills?.find(
        (s) => s.entityKey === pendingPreselect.key,
      );
      if (found)
        setSelectedSkills((prev) => new Set(prev).add(found.entityKey));
    }
    setSelectionMode("custom");
    setMode("backup");
    setPendingPreselect(null);

    if (searchParams.has("preselect")) {
      const next = new URLSearchParams(searchParams);
      next.delete("preselect");
      setSearchParams(next, { replace: true });
    }
  }, [pendingPreselect, inventoryQuery.data, searchParams, setSearchParams]);

  const invalidatePostRestore = React.useCallback(async () => {
    await Promise.all(
      POST_RESTORE_INVALIDATION_KEYS.map((queryKey) =>
        queryClient.invalidateQueries({ queryKey }),
      ),
    );
  }, [queryClient]);

  const { job: liveJob, transport } = useSyncJobProgress({
    jobId: activeJobMeta?.jobId || null,
    type: activeJobMeta?.type || "backup",
    restoreId: activeJobMeta?.restoreId || null,
    onIntegrationError: () => setIntegrationRevoked(true),
    onTerminal: async (finishedJob) => {
      if (finishedJob.status === "completed") {
        if (finishedJob.type === "backup") {
          showSuccess(
            "Backup completed",
            "Your snapshot has been uploaded to Google Drive.",
          );
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["sync", "snapshots"] }),
            queryClient.invalidateQueries({ queryKey: ["sync", "inventory"] }),
            queryClient.invalidateQueries({ queryKey: ["drive", "status"] }),
          ]);
        } else {
          showSuccess(
            "Restore completed",
            "Files and conversation index updated cleanly.",
          );
          await invalidatePostRestore();
        }
      } else if (finishedJob.status === "cancelled") {
        showSuccess("Job cancelled", "The sync operation stopped safely.");
      }
    },
  });

  const syncConfig = syncConfigQuery.data || {
    scheduleMode: "off",
    includeSubagents: true,
    encryptionEnabled: false,
    hasEncryptionCanary: false,
    hasRememberedPassphrase: false,
  };

  async function handleRefreshQuota() {
    try {
      const fresh = await fetchDriveStatus({ refresh: true });
      queryClient.setQueryData(["drive", "status"], fresh);
      setIntegrationRevoked(false);
    } catch (err) {
      handleApiError(err);
    }
  }

  async function handleScheduleChange(newMode) {
    try {
      const updated = await updateSyncConfig({ scheduleMode: newMode });
      queryClient.setQueryData(["sync", "config"], updated);
      showSuccess(
        "Schedule updated",
        `Auto-backup schedule set to "${newMode}".`,
      );
    } catch (err) {
      showError("Update failed", err?.message || "Could not update schedule");
    }
  }

  async function handleIncludeSubagentsChange(val) {
    try {
      const updated = await updateSyncConfig({
        includeSubagents: Boolean(val),
      });
      queryClient.setQueryData(["sync", "config"], updated);
    } catch (err) {
      showError("Update failed", err?.message || "Could not update setting");
    }
  }

  async function handleEncryptionToggle(enabled) {
    if (enabled && !syncConfig.hasEncryptionCanary) {
      setPassphraseDialogMode("setup");
      return;
    }
    try {
      const updated = await updateSyncConfig({
        encryptionEnabled: Boolean(enabled),
      });
      queryClient.setQueryData(["sync", "config"], updated);
    } catch (err) {
      showError(
        "Update failed",
        err?.message || "Could not update encryption setting",
      );
    }
  }

  async function handlePassphraseSubmit({ passphrase, rememberPassphrase }) {
    setSavingPassphrase(true);
    setPassphraseError(null);
    try {
      if (passphraseDialogMode === "setup") {
        const updated = await updateSyncConfig({
          encryptionEnabled: true,
          passphrase,
          rememberPassphrase,
        });
        queryClient.setQueryData(["sync", "config"], updated);
        setPassphraseDialogMode(null);
        showSuccess(
          "Encryption enabled",
          "New backup snapshots will be encrypted with AES-256-GCM.",
        );
      } else if (passphraseDialogMode === "unlock_backup") {
        await executeStartBackup(passphrase);
        setPassphraseDialogMode(null);
      }
    } catch (err) {
      setPassphraseError(err?.message || "Invalid passphrase");
    } finally {
      setSavingPassphrase(false);
    }
  }

  async function executeStartBackup(passphrase) {
    setStartingBackup(true);
    try {
      const payload =
        selectionMode === "all"
          ? {
              selectionMode: "all",
              includeSubagents: syncConfig.includeSubagents,
              ...(passphrase ? { passphrase } : {}),
            }
          : {
              selectionMode: "selected",
              chatIds: Array.from(selectedChats),
              artifactIds: Array.from(selectedArtifacts),
              skillKeys: Array.from(selectedSkills),
              includeSubagents: syncConfig.includeSubagents,
              ...(passphrase ? { passphrase } : {}),
            };

      const res = await startBackup(payload);
      setActiveJobMeta({ jobId: res.jobId, type: "backup", restoreId: null });
    } catch (err) {
      if (
        err?.code === "PASSPHRASE_REQUIRED" ||
        err?.code === "INVALID_PASSPHRASE"
      ) {
        setPassphraseError(err.message);
        setPassphraseDialogMode("unlock_backup");
        return;
      }
      handleApiError(err);
      showError(
        "Backup failed to start",
        err?.message || "Could not start backup job",
      );
    } finally {
      setStartingBackup(false);
    }
  }

  const uploadPreview = React.useMemo(() => {
    const inv = inventoryQuery.data;
    const allChats = inv?.chats || [];
    const allArtifacts = inv?.artifacts || [];
    const allSkills = inv?.skills || [];

    if (selectionMode === "all") {
      const chatBytes = allChats.reduce(
        (sum, c) => sum + Number(c.estimatedBytes || 0),
        0,
      );
      const artBytes = allArtifacts.reduce(
        (sum, a) => sum + Number(a.size || 0),
        0,
      );
      const skillBytes = allSkills.reduce(
        (sum, s) => sum + Number(s.size || 0),
        0,
      );
      const computedBytes = chatBytes + artBytes + skillBytes;
      return {
        estimatedBytes:
          computedBytes > 0
            ? computedBytes
            : Number(inv?.summary?.estimatedTotalBytes || 0),
        chatsCount: allChats.length || inv?.summary?.chats || 0,
        artifactsCount: allArtifacts.length || inv?.summary?.artifacts || 0,
        skillsCount: allSkills.length || inv?.summary?.skills || 0,
      };
    }

    const chatBytes = allChats
      .filter((c) => selectedChats.has(c.entityKey))
      .reduce((sum, c) => sum + Number(c.estimatedBytes || 0), 0);
    const artBytes = allArtifacts
      .filter((a) => selectedArtifacts.has(a.entityKey))
      .reduce((sum, a) => sum + Number(a.size || 0), 0);
    const skillBytes = allSkills
      .filter((s) => selectedSkills.has(s.entityKey))
      .reduce((sum, s) => sum + Number(s.size || 0), 0);

    return {
      estimatedBytes: chatBytes + artBytes + skillBytes,
      chatsCount: selectedChats.size,
      artifactsCount: selectedArtifacts.size,
      skillsCount: selectedSkills.size,
    };
  }, [
    inventoryQuery.data,
    selectionMode,
    selectedChats,
    selectedArtifacts,
    selectedSkills,
  ]);

  const driveQuota = driveStatusQuery.data?.quota || null;
  const hasNumericRemaining =
    driveQuota &&
    driveQuota.limit !== null &&
    driveQuota.remaining !== null &&
    driveQuota.remaining !== undefined;
  const exceedsDriveSpace =
    hasNumericRemaining &&
    uploadPreview.estimatedBytes > Number(driveQuota.remaining);

  async function handleStartBackupClick() {
    setConfirmUploadOpen(true);
  }

  async function handleConfirmUpload() {
    setConfirmUploadOpen(false);
    if (syncConfig.encryptionEnabled && !syncConfig.hasRememberedPassphrase) {
      setPassphraseDialogMode("unlock_backup");
      return;
    }
    await executeStartBackup();
  }

  async function handleCancelJob(jobId) {
    setCancellingJob(true);
    try {
      await cancelSyncJob(jobId);
    } catch (err) {
      showError("Cancel failed", err?.message || "Could not cancel job");
    } finally {
      setCancellingJob(false);
    }
  }

  async function handlePanelRollback(restoreId) {
    try {
      await rollbackRestoreJob(restoreId);
      showSuccess(
        "Rollback completed",
        "Local data restored to pre-restore state.",
      );
      await invalidatePostRestore();
    } catch (err) {
      showError(
        "Rollback failed",
        err?.message || "Could not roll back restore",
      );
    }
  }

  const handleModeStripContextMenu = (e) => {
    openContextMenu(
      e,
      [
        { type: "label", label: "Sync Mode" },
        ...MODE_TABS.map((tab) => ({
          id: `sync-mode-${tab.id}`,
          label: tab.label,
          icon: tab.icon,
          checked: mode === tab.id,
          onSelect: () => setMode(tab.id),
        })),
        ...(mode === "backup"
          ? [
              { type: "separator" },
              {
                id: "sync-sel-all",
                label: "Backup Everything",
                checked: selectionMode === "all",
                onSelect: () => setSelectionMode("all"),
              },
              {
                id: "sync-sel-custom",
                label: "Custom Selection",
                checked: selectionMode === "custom",
                onSelect: () => setSelectionMode("custom"),
              },
            ]
          : []),
        { type: "separator" },
        {
          id: "sync-toggle-enc",
          label: syncConfig.encryptionEnabled
            ? "Disable Backup Encryption"
            : "Enable Backup Encryption",
          icon: Lock,
          onSelect: () =>
            handleEncryptionToggle(!syncConfig.encryptionEnabled),
        },
        syncConfig.encryptionEnabled && {
          id: "sync-change-pass",
          label: "Change Encryption Passphrase",
          icon: Lock,
          onSelect: () => setPassphraseDialogMode("setup"),
        },
      ],
      { label: "Cloud sync controls menu" },
    );
  };

  return (
    <PageLayout size="default">
      <PageLayout.Header
        title="Cloud Backup & Restore"
        icon={Cloud}
        badge={
          <Badge variant="outline" className="text-xs">
            Google Drive
          </Badge>
        }
        description="Back up conversations, brain artifacts, and custom skills to your private Google Drive folder with optional AES-256-GCM encryption."
      />

      <DriveStatusCard
        user={user}
        driveStatus={driveStatusQuery.data}
        isLoading={driveStatusQuery.isLoading || driveStatusQuery.isFetching}
        driveErrorCode={driveErrorCode}
        integrationRevoked={integrationRevoked}
        onClearDriveError={() => setDriveErrorCode(null)}
        isError={driveStatusQuery.isError}
        error={driveStatusQuery.error}
        onRetry={() => driveStatusQuery.refetch()}
        onRefreshStatus={handleRefreshQuota}
        onConnected={async () => {
          setIntegrationRevoked(false);
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["drive", "status"] }),
            queryClient.invalidateQueries({ queryKey: ["auth", "session"] }),
            queryClient.invalidateQueries({ queryKey: ["sync", "snapshots"] }),
          ]);
        }}
        onDisconnected={async () => {
          setIntegrationRevoked(false);
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["drive", "status"] }),
            queryClient.invalidateQueries({ queryKey: ["auth", "session"] }),
          ]);
        }}
      />

      {liveJob && (
        <BackupProgressPanel
          job={liveJob}
          transport={transport}
          onCancel={handleCancelJob}
          isCancelling={cancellingJob}
          onRollback={handlePanelRollback}
        />
      )}

      {/* Unified Mode & Sync Controls Header Strip */}
      <div
        onContextMenu={handleModeStripContextMenu}
        className="rounded-xl border border-border-subtle bg-card p-2 sm:px-3 sm:py-2.5 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-3"
      >
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 w-full xl:w-auto">
          {/* Segmented Mode Pill */}
          <div className="flex flex-wrap sm:inline-flex w-full sm:w-auto gap-1 rounded-lg border border-accent-blue-border/80 bg-accent-blue-surface/60 p-1">
            {MODE_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMode(tab.id)}
                  className={`relative flex-1 sm:flex-initial flex items-center justify-center gap-1.5 sm:gap-2 rounded-md px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? "text-white"
                      : "text-accent-blue/80 hover:text-accent-blue"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={disableMotion ? undefined : "sync-mode-pill"}
                      className="absolute inset-0 rounded-md bg-accent-blue shadow-sm"
                      transition={
                        disableMotion
                          ? { duration: 0 }
                          : { type: "spring", bounce: 0.2, duration: 0.35 }
                      }
                    />
                  )}
                  <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" />
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {mode === "backup" && (
            <div className="flex w-full sm:w-auto items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                className="h-8 text-xs flex-1 sm:flex-initial whitespace-nowrap"
                variant={selectionMode === "all" ? "default" : "outline"}
                onClick={() => setSelectionMode("all")}
              >
                Backup Everything
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-8 text-xs flex-1 sm:flex-initial whitespace-nowrap"
                variant={selectionMode === "custom" ? "default" : "outline"}
                onClick={() => setSelectionMode("custom")}
              >
                Custom Selection
              </Button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full xl:w-auto xl:justify-end">
          {syncConfigQuery.isLoading ? (
            <>
              <Skeleton className="h-8 w-40 rounded-lg" />
              <Skeleton className="h-8 w-[140px] rounded-md" />
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2 rounded-lg border border-accent-purple-border/80 bg-accent-purple-surface/35 px-2.5 py-1.5 sm:py-1 w-full sm:w-auto">
                <div className="flex items-center gap-2">
                  <Lock className="h-3.5 w-3.5 text-accent-purple shrink-0" />
                  <label
                    htmlFor="sync-encryption-switch"
                    className="text-xs font-medium text-accent-purple cursor-pointer whitespace-nowrap"
                  >
                    Encrypt Backups
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <Switch
                    id="sync-encryption-switch"
                    checked={syncConfig.encryptionEnabled}
                    onCheckedChange={handleEncryptionToggle}
                  />
                  {syncConfig.encryptionEnabled && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-[11px] whitespace-nowrap"
                      onClick={() => setPassphraseDialogMode("setup")}
                    >
                      Change Passphrase
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-start gap-2 w-full sm:w-auto">
                <span className="text-xs font-medium text-accent-blue whitespace-nowrap">
                  Schedule:
                </span>
                <Select
                  value={syncConfig.scheduleMode}
                  onValueChange={handleScheduleChange}
                >
                  <SelectTrigger
                    className="h-8 w-full sm:w-[140px] text-xs bg-accent-blue-surface/25"
                    aria-label="Auto-backup schedule"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="off">Manual Only</SelectItem>
                    <SelectItem value="on_launch">On Launch</SelectItem>
                    <SelectItem value="hourly">Hourly</SelectItem>
                    <SelectItem value="daily">Daily</SelectItem>
                    <SelectItem value="weekly">Weekly</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </>
          )}
        </div>
      </div>

      {mode === "backup" && (
        <div className="space-y-4">
          {selectionMode === "all" ? (
            <Card
              accent="blue"
              className="shadow-xs"
              onContextMenu={(e) =>
                openContextMenu(
                  e,
                  [
                    {
                      id: "full-backup-start",
                      label: startingBackup ? "Starting..." : "Start Backup",
                      icon: UploadCloud,
                      variant: "accent",
                      disabled: !isConnected || startingBackup,
                      onSelect: handleStartBackupClick,
                    },
                    {
                      id: "full-backup-custom",
                      label: "Switch to Custom Selection",
                      onSelect: () => {
                        setPickerPreset(null);
                        setSelectionMode("custom");
                      },
                    },
                    {
                      id: "full-backup-rescan",
                      label: "Rescan Workspace Inventory",
                      onSelect: () => inventoryQuery.refetch(),
                    },
                  ],
                  { label: "Full backup menu" },
                )
              }
            >
              <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-google-blue" />
                    <h3 className="text-sm font-semibold text-text-main">
                      Full Workspace Backup
                    </h3>
                  </div>
                  <div className="text-xs text-text-muted">
                    {inventoryQuery.data ? (
                      `${inventoryQuery.data.summary.chats} chats · ${inventoryQuery.data.summary.artifacts} artifacts · ${inventoryQuery.data.summary.skills} skills · ~${formatFileSize(uploadPreview.estimatedBytes)}`
                    ) : inventoryQuery.isError ? (
                      <span
                        className="inline-flex items-center gap-2 text-presence-destructive"
                        role="alert"
                      >
                        <span>Failed to scan workspace inventory.</span>
                        <button
                          type="button"
                          onClick={() => inventoryQuery.refetch()}
                          className="underline font-medium cursor-pointer"
                        >
                          Retry
                        </button>
                      </span>
                    ) : (
                      <Skeleton className="inline-block h-4 w-64 align-middle" />
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {[
                      {
                        id: "needs_backup",
                        label: "Filter: Needs Backup",
                        pillClass:
                          "border-accent-blue-border bg-accent-blue-surface/65 text-accent-blue hover:bg-accent-blue-surface",
                      },
                      {
                        id: "modified_only",
                        label: "Modified Only",
                        pillClass:
                          "border-presence-warning-border bg-presence-warning-surface/75 text-presence-warning hover:bg-presence-warning-surface",
                      },
                      {
                        id: "past_7d",
                        label: "Past 7 Days",
                        pillClass:
                          "border-accent-purple-border bg-accent-purple-surface/65 text-accent-purple hover:bg-accent-purple-surface",
                      },
                      {
                        id: "large",
                        label: "Large (> 1 MB)",
                        pillClass:
                          "border-presence-active-border bg-presence-active-surface/70 text-presence-active hover:bg-presence-active-surface",
                      },
                    ].map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setPickerPreset({ id: preset.id, seq: Date.now() });
                          setSelectionMode("custom");
                        }}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${preset.pillClass}`}
                      >
                        {preset.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setPickerPreset(null);
                        setSelectionMode("custom");
                      }}
                      className="rounded-full border border-accent-blue bg-accent-blue px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-accent-blue-hover cursor-pointer transition-colors shadow-2xs"
                    >
                      Browse All Items →
                    </button>
                  </div>
                </div>
                <Button
                  type="button"
                  onClick={handleStartBackupClick}
                  disabled={!isConnected || startingBackup}
                  className="w-full sm:w-auto shrink-0 whitespace-nowrap"
                >
                  {startingBackup ? "Starting..." : "Start Backup"}
                </Button>
              </CardContent>
            </Card>
          ) : (
            <SelectiveBackupPicker
              inventory={inventoryQuery.data}
              isLoading={inventoryQuery.isLoading}
              isError={inventoryQuery.isError}
              error={inventoryQuery.error}
              onRetry={() => inventoryQuery.refetch()}
              selectedChats={selectedChats}
              selectedArtifacts={selectedArtifacts}
              selectedSkills={selectedSkills}
              includeSubagents={syncConfig.includeSubagents}
              initialPreset={pickerPreset}
              onIncludeSubagentsChange={handleIncludeSubagentsChange}
              onChangeChats={setSelectedChats}
              onChangeArtifacts={setSelectedArtifacts}
              onChangeSkills={setSelectedSkills}
              onStartBackup={handleStartBackupClick}
              isStarting={startingBackup}
              disabled={!isConnected}
            />
          )}
        </div>
      )}

      {mode === "restore" && (
        <SnapshotsList
          snapshots={snapshotsQuery.data?.snapshots || []}
          networkOnline={snapshotsQuery.data?.networkOnline ?? true}
          isLoading={snapshotsQuery.isLoading || snapshotsQuery.isFetching}
          isError={snapshotsQuery.isError}
          error={snapshotsQuery.error}
          onRefresh={() => snapshotsQuery.refetch()}
          onRestoreSnapshot={(snap, opts) =>
            setRestoreTarget({ snapshot: snap, ...opts })
          }
          onDeleted={() => {
            showSuccess(
              "Snapshot deleted",
              "Remote snapshot removed from Google Drive.",
            );
            queryClient.invalidateQueries({ queryKey: ["sync", "snapshots"] });
          }}
        />
      )}

      {mode === "history" && (
        <AsyncBoundary
          errorTitle="Failed to load restore history"
          fallback={
            <Card className="overflow-hidden border border-border-subtle bg-card">
              <TableRowsSkeleton rows={4} columns={4} />
            </Card>
          }
        >
          <LazyRestoreHistoryTable
            jobs={restoreJobsQuery.data?.jobs || []}
            isLoading={restoreJobsQuery.isLoading}
            isError={restoreJobsQuery.isError}
            error={restoreJobsQuery.error}
            onRetry={() => restoreJobsQuery.refetch()}
            onRolledBack={async () => {
              showSuccess(
                "Rollback completed",
                "Local files and database restored.",
              );
              await invalidatePostRestore();
            }}
          />
        </AsyncBoundary>
      )}

      <PassphraseDialog
        open={Boolean(passphraseDialogMode)}
        onOpenChange={(open) => {
          if (!open) {
            setPassphraseDialogMode(null);
            setPassphraseError(null);
          }
        }}
        mode={passphraseDialogMode || "setup"}
        errorMessage={passphraseError}
        isSubmitting={savingPassphrase}
        onClearError={() => setPassphraseError(null)}
        onSubmit={handlePassphraseSubmit}
      />

      {restoreTarget && (
        <React.Suspense fallback={null}>
          <LazyRestorePreviewModal
            open={Boolean(restoreTarget)}
            onOpenChange={(open) => !open && setRestoreTarget(null)}
            snapshot={restoreTarget?.snapshot}
            selectionMode={restoreTarget?.selectionMode || "all"}
            entityKeys={restoreTarget?.entityKeys || []}
            onIntegrationError={() => setIntegrationRevoked(true)}
            onRestoreStarted={({ jobId, restoreId }) => {
              setActiveJobMeta({ jobId, type: "restore", restoreId });
            }}
          />
        </React.Suspense>
      )}

      <Dialog open={confirmUploadOpen} onOpenChange={setConfirmUploadOpen}>
        <DialogContent className="sm:max-w-md border-border-subtle bg-card">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-text-main">
              <UploadCloud className="h-4 w-4 text-accent-blue" />
              Confirm Backup Upload
            </DialogTitle>
            <DialogDescription className="text-xs text-text-muted">
              Review the estimated upload size and remaining Google Drive
              storage before starting.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1 text-xs">
            <div className="rounded-xl border border-border-subtle bg-surface-hover/50 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-muted">Selection</span>
                <span className="font-medium text-text-main">
                  {uploadPreview.chatsCount} chats ·{" "}
                  {uploadPreview.artifactsCount} artifacts ·{" "}
                  {uploadPreview.skillsCount} skills
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-muted">Estimated Upload Size</span>
                <Badge variant="secondary" className="font-mono text-xs">
                  {formatFileSize(uploadPreview.estimatedBytes)}
                </Badge>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-muted">Remaining Drive Space</span>
                <Badge variant="outline" className="font-mono text-xs">
                  {driveQuota?.limit === null
                    ? "Unlimited (Google Workspace)"
                    : hasNumericRemaining
                      ? formatFileSize(driveQuota.remaining)
                      : "Unknown"}
                </Badge>
              </div>
            </div>

            {exceedsDriveSpace && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-presence-destructive-border bg-presence-destructive-surface p-3 text-presence-destructive"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  Estimated upload size (
                  {formatFileSize(uploadPreview.estimatedBytes)}) exceeds
                  remaining Drive space ({formatFileSize(driveQuota.remaining)}
                  ).
                </span>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setConfirmUploadOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleConfirmUpload}
              disabled={startingBackup}
            >
              {startingBackup ? "Starting..." : "Confirm & Upload"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageLayout>
  );
}

export default SyncPage;
