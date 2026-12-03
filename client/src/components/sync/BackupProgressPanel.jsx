import * as React from "react";
import { CheckCircle2, Loader2, RotateCcw, XCircle, Copy } from "lucide-react";
import { useContextMenu } from "../ui/context-menu.jsx";
import { useToast } from "../ui/toast.jsx";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card.jsx";
import { Badge } from "../ui/badge.jsx";
import { Button } from "../ui/button.jsx";
import { Progress } from "../ui/progress.jsx";
import { formatDuration, formatFileSize } from "../../lib/formatters.js";

export const SYNC_PHASE_LABELS = {
  initializing: "Initializing",
  preparing: "Preparing inventory",
  packaging: "Packaging bundles",
  uploading: "Uploading to Google Drive",
  downloading: "Downloading bundles",
  verifying: "Verifying SHA-256 checksums",
  snapshotting_rollback: "Creating Stage 3 rollback snapshot",
  validating_sqlite: "Validating staged SQLite integrity",
  swapping_files: "Swapping restored files",
  updating_database: "Updating conversation index",
  verifying_post_restore: "Running post-restore integrity check",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

export function BackupProgressPanel({
  job,
  transport,
  onCancel,
  isCancelling,
  onRollback,
}) {
  const { openContextMenu } = useContextMenu();
  const { showSuccess } = useToast();
  const startedAtRef = React.useRef(null);
  if (job?.jobId && !startedAtRef.current) {
    startedAtRef.current = Date.now();
  }
  if (!job) {
    startedAtRef.current = null;
    return null;
  }

  const isRunning = job.status === "running" || job.status === "queued";
  const total = Number(job.total || 0);
  const completed = Number(job.completed || 0);
  const pct =
    total > 0
      ? Math.min(100, Math.round((completed / total) * 100))
      : job.status === "completed"
        ? 100
        : 0;
  const phaseLabel = SYNC_PHASE_LABELS[job.phase] || job.phase || "Working";

  let etaText = null;
  if (isRunning && completed > 0 && total > completed && startedAtRef.current) {
    const elapsedMs = Date.now() - startedAtRef.current;
    const estRemainingMs = Math.round(
      (elapsedMs / completed) * (total - completed),
    );
    if (estRemainingMs > 0) {
      etaText = `~${formatDuration(estRemainingMs)} remaining`;
    }
  }

  const isRestoreComplete =
    job.type === "restore" && job.status === "completed" && job.result;

  return (
    <Card
      accent={isRunning ? "blue" : job.status === "completed" ? "green" : "red"}
      onContextMenu={(e) =>
        openContextMenu(
          e,
          [
            isRunning &&
              onCancel && {
                id: "job-cancel",
                label: isCancelling ? "Cancelling..." : "Cancel Safely",
                icon: XCircle,
                variant: "destructive",
                disabled: isCancelling,
                onSelect: () => onCancel(job.jobId),
              },
            isRestoreComplete &&
              onRollback &&
              job.restoreId && {
                id: "job-rollback",
                label: "Rollback This Restore",
                icon: RotateCcw,
                variant: "destructive",
                onSelect: () => onRollback(job.restoreId),
              },
            job.jobId && {
              id: "job-copy-id",
              label: "Copy Job ID",
              icon: Copy,
              onSelect: async () => {
                try {
                  await navigator.clipboard?.writeText?.(job.jobId);
                  showSuccess("Job ID copied", job.jobId);
                } catch {
                  // Ignore clipboard errors
                }
              },
            },
          ],
          { label: "Sync job menu" },
        )
      }
    >
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-sm flex items-center gap-2">
            {isRunning ? (
              <Loader2 className="h-4 w-4 animate-spin text-accent-blue" />
            ) : job.status === "completed" ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            ) : (
              <XCircle className="h-4 w-4 text-presence-destructive" />
            )}
            <span>{job.type === "restore" ? "Restore Job" : "Backup Job"}</span>
            <Badge variant="outline" className="text-[11px]">
              {phaseLabel}
            </Badge>
            {transport === "polling" && isRunning && (
              <span className="text-[10px] text-text-muted">(polling)</span>
            )}
          </CardTitle>

          {isRunning && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => onCancel?.(job.jobId)}
              disabled={isCancelling}
            >
              {isCancelling ? "Cancelling..." : "Cancel Safely"}
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        <Progress value={pct} max={100} />

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
          <span>
            {completed} / {total} items
            {job.reusedBundles > 0 ? ` · ${job.reusedBundles} reused` : ""}
            {job.skipped > 0 ? ` · ${job.skipped} skipped` : ""}
          </span>
          <span>
            {formatFileSize(job.bytesTransferred || 0)}
            {job.totalBytes > 0 ? ` / ${formatFileSize(job.totalBytes)}` : ""}
            {etaText ? ` · ${etaText}` : ""}
          </span>
        </div>

        {job.currentItem && isRunning && (
          <p className="text-[11px] text-text-muted truncate">
            Current: <span className="font-mono">{job.currentItem}</span>
          </p>
        )}

        {job.status === "failed" && job.error && (
          <div
            role="alert"
            className="rounded-md border border-presence-destructive-border bg-presence-destructive-surface px-3 py-2 text-xs text-presence-destructive"
          >
            {job.error.message || "Job failed"}
          </div>
        )}

        {isRestoreComplete && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-text-main">
                Restore Verified · PRAGMA integrity_check:{" "}
                {job.result.integrityStatus || "ok"}
              </p>
              {onRollback && job.restoreId && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onRollback(job.restoreId)}
                >
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                  Rollback This Restore
                </Button>
              )}
            </div>
            <p className="text-[11px] text-text-muted">
              Inserted: {job.result.insertedCount ?? 0} · Updated:{" "}
              {job.result.updatedCount ?? 0} · Skipped:{" "}
              {job.result.skippedCount ?? 0} · Blocked:{" "}
              {job.result.blockedCount ?? 0}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
