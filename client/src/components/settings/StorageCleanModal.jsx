import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "../ui/dialog.jsx";
import { Button } from "../ui/button.jsx";
import { Badge } from "../ui/badge.jsx";
import { useToast } from "../ui/toast.jsx";
import { executeStorageClean } from "../../api/system.js";
import {
  AlertTriangle,
  Trash2,
  Loader2,
  HardDrive,
  FileCheck2,
  Database,
} from "lucide-react";

const TARGET_META = {
  tmp: {
    title: "Clear Ephemeral Workspaces",
    description:
      "Deletes build artifacts, detached worktrees, and temporary caches in ~/.gemini/tmp/",
    badge: "Ephemeral Cache",
    variant: "destructive",
  },
  scratches: {
    title: "Purge Diagnostic Scratch Files",
    description:
      "Unlinks temporary scripts, output files, and data in all brain/*/scratch directories",
    badge: "Safe Clean",
    variant: "secondary",
  },
  logs: {
    title: "Rotate & Truncate Logs",
    description:
      "Truncates cli.log and removes historical CLI run logs in ~/.gemini/antigravity-cli/log/",
    badge: "Log Rotation",
    variant: "secondary",
  },
  vacuum: {
    title: "Vacuum SQLite Databases",
    description:
      "Executes PRAGMA vacuum on conversation_summaries.db to defragment B-trees and reclaim free pages",
    badge: "Database Optimization",
    variant: "default",
  },
  all: {
    title: "Comprehensive Workspace Cleanup",
    description:
      "Clears temporary files, purges scratchpads, truncates logs, and vacuums SQLite databases",
    badge: "Full Optimization",
    variant: "destructive",
  },
};

export function StorageCleanModal({
  isOpen,
  onClose,
  target,
  estimatedSize,
  onSuccess,
}) {
  const queryClient = useQueryClient();
  const { showSuccess, showError } = useToast();

  const meta = TARGET_META[target] || {
    title: "Storage Cleanup",
    description: "Purge selected items to reclaim disk space",
    badge: "Cleanup",
    variant: "default",
  };
  const badgeLabel =
    target === "tmp" && estimatedSize
      ? `Ephemeral Cache (${estimatedSize})`
      : meta.badge;

  // Preflight dry-run check
  const {
    data: dryRunData,
    isLoading: isDryRunLoading,
    isError: isDryRunError,
  } = useQuery({
    queryKey: ["storageCleanDryRun", target],
    queryFn: () => executeStorageClean({ target, dryRun: true }),
    enabled: isOpen && Boolean(target),
    staleTime: 0,
  });

  // Real execution mutation
  const cleanMutation = useMutation({
    mutationFn: () => executeStorageClean({ target, dryRun: false }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["storageBreakdown"] });
      queryClient.invalidateQueries({ queryKey: ["systemStatus"] });
      showSuccess(
        "Cleanup Successful",
        data.message || `Reclaimed ${data.formatted_reclaimed || "disk space"}`,
      );
      if (onSuccess) onSuccess(data);
      onClose();
    },
    onError: (err) => {
      showError(
        "Cleanup Failed",
        err.message || "Could not complete cleanup operation",
      );
    },
  });

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-presence-destructive-surface border border-presence-destructive-border text-presence-destructive">
              {target === "vacuum" ? (
                <Database className="h-5 w-5 text-accent-blue" />
              ) : (
                <AlertTriangle className="h-5 w-5" />
              )}
            </div>
            <div>
              <DialogTitle className="text-base text-text-main">
                {meta.title}
              </DialogTitle>
              <DialogDescription className="text-xs text-text-muted mt-0.5">
                {meta.description}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-3.5 py-1">
          {/* Preflight Reclaim Metrics Card */}
          <div className="p-3.5 rounded-xl bg-surface-hover/80 border border-border-subtle space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-text-main flex items-center gap-1.5">
                <HardDrive className="h-4 w-4 text-accent-blue" />
                Recoverable Space
              </span>
              <Badge variant={meta.variant} className="text-[10px]">
                {badgeLabel}
              </Badge>
            </div>

            {isDryRunLoading ? (
              <div className="flex items-center justify-center py-4 gap-2 text-xs text-text-muted">
                <Loader2 className="h-4 w-4 animate-spin text-accent-blue" />
                <span>Analyzing directory and counting files...</span>
              </div>
            ) : isDryRunError ? (
              <p className="text-xs text-presence-destructive py-2">
                Unable to calculate recoverable space. Proceeding may still be
                possible.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="p-2.5 rounded-lg bg-canvas border border-border-subtle">
                  <span className="text-[10px] text-text-muted block">
                    Files Affected
                  </span>
                  <span className="text-sm font-bold text-text-main mt-0.5 block flex items-center gap-1">
                    <FileCheck2 className="h-3.5 w-3.5 text-presence-active" />
                    {dryRunData?.files_affected?.toLocaleString() ?? 0}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-canvas border border-border-subtle">
                  <span className="text-[10px] text-text-muted block">
                    Estimated Reclaim
                  </span>
                  <span className="text-sm font-bold text-accent-blue mt-0.5 block">
                    {dryRunData?.formatted_reclaimed || "0 B"}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Safety Notice Warning */}
          <div className="p-3 rounded-lg bg-presence-warning-surface/60 border border-presence-warning-border/80 text-[11px] text-presence-warning leading-relaxed flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              {target === "vacuum"
                ? "Vacuuming defragments the SQLite database file in-place. Active writes are locked momentarily."
                : "Deleted files are permanently unlinked and cannot be restored from the trash."}
            </span>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={cleanMutation.isPending}
            className="cursor-pointer"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant={target === "vacuum" ? "default" : "destructive"}
            size="sm"
            onClick={() => cleanMutation.mutate()}
            disabled={cleanMutation.isPending || isDryRunLoading}
            className="gap-1.5 cursor-pointer"
          >
            {cleanMutation.isPending ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Cleaning...</span>
              </>
            ) : target === "vacuum" ? (
              <>
                <Database className="h-3.5 w-3.5" />
                <span>Execute VACUUM</span>
              </>
            ) : (
              <>
                <Trash2 className="h-3.5 w-3.5" />
                <span>Confirm Clear</span>
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default StorageCleanModal;
