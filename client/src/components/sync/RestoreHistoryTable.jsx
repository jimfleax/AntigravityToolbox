import * as React from "react";
import { RotateCcw, Search, X, AlertCircle, RefreshCw, Copy, Filter } from "lucide-react";
import { useContextMenu } from "../ui/context-menu.jsx";
import { useToast } from "../ui/toast.jsx";
import { Card, CardContent } from "../ui/card.jsx";
import { Button } from "../ui/button.jsx";
import { Badge } from "../ui/badge.jsx";
import { Input } from "../ui/input.jsx";
import { TableRowsSkeleton } from "../common/Skeletons.jsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog.jsx";
import { formatDate } from "../../lib/formatters.js";
import { cn } from "../../lib/utils.js";
import { rollbackRestoreJob } from "../../api/sync.js";

export function RestoreHistoryTable({
  jobs = [],
  isLoading = false,
  isError = false,
  error = null,
  onRetry = null,
  onRolledBack,
}) {
  const { openContextMenu } = useContextMenu();
  const { showSuccess } = useToast();
  const [confirmTarget, setConfirmTarget] = React.useState(null);
  const [rollingBack, setRollingBack] = React.useState(false);
  const [rollbackError, setRollbackError] = React.useState(null);

  const [searchQuery, setSearchQuery] = React.useState("");
  const [policyFilter, setPolicyFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [rollbackOnly, setRollbackOnly] = React.useState(false);

  const policyOptions = React.useMemo(() => {
    const set = new Set();
    for (const j of jobs) {
      if (j.conflictPolicy) set.add(j.conflictPolicy);
    }
    return Array.from(set).sort();
  }, [jobs]);

  const statusOptions = React.useMemo(() => {
    const set = new Set();
    for (const j of jobs) {
      if (j.status) set.add(j.status);
    }
    return Array.from(set).sort();
  }, [jobs]);

  const filteredJobs = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return jobs.filter((job) => {
      if (policyFilter !== "all" && job.conflictPolicy !== policyFilter)
        return false;
      if (statusFilter !== "all" && job.status !== statusFilter) return false;
      if (rollbackOnly && !job.canRollback) return false;
      if (q) {
        const hay =
          `${job.snapshotId || ""} ${job.restoreId || ""} ${job.conflictPolicy || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [jobs, searchQuery, policyFilter, statusFilter, rollbackOnly]);

  const hasFilters = Boolean(
    searchQuery.trim() ||
    policyFilter !== "all" ||
    statusFilter !== "all" ||
    rollbackOnly,
  );

  async function handleConfirmRollback() {
    if (!confirmTarget) return;
    setRollingBack(true);
    setRollbackError(null);
    try {
      await rollbackRestoreJob(confirmTarget.restoreId);
      setConfirmTarget(null);
      onRolledBack?.();
    } catch (err) {
      setRollbackError(err?.message || "Rollback failed");
    } finally {
      setRollingBack(false);
    }
  }

  return (
    <Card accent="green" className="shadow-xs overflow-hidden">
      <div className="p-3.5 border-b border-presence-active-border/60 bg-gradient-to-r from-presence-active-surface/40 via-white to-accent-blue-surface/25 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-presence-active" />
            <h3 className="text-sm font-semibold text-text-main">
              Restore History
            </h3>
            <span className="inline-flex items-center rounded-full border border-presence-active-border bg-presence-active-surface px-2 py-0.5 text-[11px] font-mono text-presence-active font-semibold">
              {filteredJobs.length} of {jobs.length}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setRollbackOnly((prev) => !prev)}
            className={cn(
              "rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors",
              rollbackOnly
                ? "border-accent-blue bg-accent-blue text-white shadow-2xs"
                : "border-accent-blue-border bg-accent-blue-surface/45 text-accent-blue hover:bg-accent-blue-surface",
            )}
          >
            Rollback Ready Only
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-accent-blue" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by snapshot or restore ID..."
              className="pl-8 pr-7 h-8 text-xs bg-white/90"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear history search"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-2 text-text-muted hover:text-text-main cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {policyOptions.length > 0 && (
              <select
                aria-label="Filter by conflict policy"
                value={policyFilter}
                onChange={(e) => setPolicyFilter(e.target.value)}
                className="h-8 rounded-md border border-border-subtle bg-card px-2 text-xs text-text-main"
              >
                <option value="all">All Policies</option>
                {policyOptions.map((pol) => (
                  <option key={pol} value={pol}>
                    {pol}
                  </option>
                ))}
              </select>
            )}

            {statusOptions.length > 0 && (
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-8 rounded-md border border-border-subtle bg-card px-2 text-xs text-text-main"
              >
                <option value="all">All Statuses</option>
                {statusOptions.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            )}

            {hasFilters && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-8 px-2 text-xs text-text-muted"
                onClick={() => {
                  setSearchQuery("");
                  setPolicyFilter("all");
                  setStatusFilter("all");
                  setRollbackOnly(false);
                }}
              >
                <RotateCcw className="mr-1 h-3 w-3" />
                Reset
              </Button>
            )}
          </div>
        </div>
      </div>

      <CardContent className="p-0">
        {rollbackError && !confirmTarget && (
          <div
            role="alert"
            className="m-3 rounded-md border border-presence-destructive-border bg-presence-destructive-surface px-3 py-2 text-xs text-presence-destructive"
          >
            {rollbackError}
          </div>
        )}

        {isLoading && jobs.length === 0 ? (
          <TableRowsSkeleton rows={4} columns={4} />
        ) : isError && jobs.length === 0 ? (
          <div className="p-6 text-center space-y-2.5" role="alert">
            <AlertCircle className="h-6 w-6 text-presence-destructive mx-auto" />
            <p className="text-xs font-medium text-text-main">
              Failed to load restore history
            </p>
            <p className="text-[11px] text-text-muted">
              {error?.message || "Unable to fetch restore job history."}
            </p>
            {onRetry && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs gap-1.5"
                onClick={onRetry}
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </Button>
            )}
          </div>
        ) : jobs.length === 0 ? (
          <p className="p-6 text-center text-xs text-text-muted">
            No restore operations recorded yet.
          </p>
        ) : filteredJobs.length === 0 ? (
          <div className="p-6 text-center text-xs text-text-muted space-y-2">
            <p>No restore operations match your active filters.</p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setSearchQuery("");
                setPolicyFilter("all");
                setStatusFilter("all");
                setRollbackOnly(false);
              }}
            >
              Clear History Filters
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border-subtle bg-canvas text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                  <th className="py-2.5 pl-4 pr-3">Timestamp</th>
                  <th className="py-2.5 pr-3">Snapshot</th>
                  <th className="py-2.5 pr-3">Policy</th>
                  <th className="py-2.5 pr-3">Counts</th>
                  <th className="py-2.5 pr-3">Integrity</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {filteredJobs.map((job) => (
                  <tr
                    key={job.restoreId}
                    onContextMenu={(e) =>
                      openContextMenu(
                        e,
                        [
                          job.canRollback && {
                            id: `hist-rollback-${job.restoreId}`,
                            label: "Rollback Restore",
                            icon: RotateCcw,
                            variant: "destructive",
                            onSelect: () => {
                              setRollbackError(null);
                              setConfirmTarget(job);
                            },
                          },
                          job.canRollback && { type: "separator" },
                          job.restoreId && {
                            id: `hist-copy-restore-${job.restoreId}`,
                            label: "Copy Restore ID",
                            icon: Copy,
                            onSelect: async () => {
                              try {
                                await navigator.clipboard?.writeText?.(
                                  job.restoreId,
                                );
                                showSuccess("Restore ID copied", job.restoreId);
                              } catch {
                                // Ignore clipboard errors
                              }
                            },
                          },
                          job.snapshotId && {
                            id: `hist-copy-snap-${job.restoreId}`,
                            label: "Copy Snapshot ID",
                            icon: Copy,
                            onSelect: async () => {
                              try {
                                await navigator.clipboard?.writeText?.(
                                  job.snapshotId,
                                );
                                showSuccess(
                                  "Snapshot ID copied",
                                  job.snapshotId,
                                );
                              } catch {
                                // Ignore clipboard errors
                              }
                            },
                          },
                          job.conflictPolicy && {
                            id: `hist-filter-policy-${job.restoreId}`,
                            label: `Filter Policy: ${job.conflictPolicy}`,
                            icon: Filter,
                            onSelect: () =>
                              setPolicyFilter(job.conflictPolicy),
                          },
                          job.status && {
                            id: `hist-filter-status-${job.restoreId}`,
                            label: `Filter Status: ${job.status}`,
                            icon: Filter,
                            onSelect: () => setStatusFilter(job.status),
                          },
                        ],
                        { label: "Restore job menu" },
                      )
                    }
                    className="hover:bg-surface-hover/40 transition-colors"
                  >
                    <td className="py-2.5 pl-4 pr-3 text-text-muted whitespace-nowrap">
                      {formatDate(job.createdAt) || job.createdAt}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-text-main">
                      {job.snapshotId}
                    </td>
                    <td className="py-2.5 pr-3 text-text-muted">
                      {job.conflictPolicy}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-text-muted whitespace-nowrap">
                      +{job.insertedCount ?? 0} / ~{job.updatedCount ?? 0} / -
                      {job.skippedCount ?? 0}
                    </td>
                    <td className="py-2.5 pr-3">
                      <Badge variant="outline" className="text-[10px]">
                        {job.integrityStatus || "n/a"}
                      </Badge>
                    </td>
                    <td className="py-2.5 pr-3">
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[10px] capitalize",
                          job.status === "completed"
                            ? "border-presence-active-border bg-presence-active-surface text-presence-active"
                            : job.status === "rolled_back"
                              ? "border-presence-warning-border bg-presence-warning-surface text-presence-warning"
                              : "border-border-subtle bg-surface-hover text-text-muted",
                        )}
                      >
                        {job.status}
                      </Badge>
                    </td>
                    <td className="py-2.5 pl-3 pr-4 text-right">
                      {job.canRollback && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={() => {
                            setRollbackError(null);
                            setConfirmTarget(job);
                          }}
                        >
                          <RotateCcw className="mr-1.5 h-3 w-3" />
                          Rollback
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>

      <Dialog
        open={Boolean(confirmTarget)}
        onOpenChange={(open) => !open && setConfirmTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rollback Restore?</DialogTitle>
            <DialogDescription>
              This will restore your local conversations, artifacts, and skills
              to their exact pre-restore state from the Stage 3 rollback
              snapshot.
            </DialogDescription>
          </DialogHeader>
          {rollbackError && (
            <div
              role="alert"
              className="rounded-md border border-presence-destructive-border bg-presence-destructive-surface px-3 py-2 text-xs text-presence-destructive"
            >
              {rollbackError}
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmTarget(null)}
              disabled={rollingBack}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleConfirmRollback}
              disabled={rollingBack}
            >
              {rollingBack ? "Rolling Back..." : "Confirm Rollback"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
