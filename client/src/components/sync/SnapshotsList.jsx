import * as React from "react";
import {
  ShieldCheck,
  Trash2,
  Lock,
  Unlock,
  Laptop,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  WifiOff,
  Search,
  X,
  RotateCcw,
  AlertCircle,
  Copy,
  DownloadCloud,
} from "lucide-react";
import { useContextMenu } from "../ui/context-menu.jsx";
import { useToast } from "../ui/toast.jsx";
import { Card, CardContent } from "../ui/card.jsx";
import { TableRowsSkeleton } from "../common/Skeletons.jsx";
import { Button } from "../ui/button.jsx";
import { Badge } from "../ui/badge.jsx";
import { Checkbox } from "../ui/checkbox.jsx";
import { Input } from "../ui/input.jsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog.jsx";
import { formatDate, formatFileSize } from "../../lib/formatters.js";
import { cn } from "../../lib/utils.js";
import {
  fetchSnapshotDetail,
  verifySnapshot,
  deleteSnapshot,
} from "../../api/sync.js";

export function SnapshotsList({
  snapshots = [],
  networkOnline = true,
  isLoading,
  isError = false,
  error = null,
  onRefresh,
  onRestoreSnapshot,
  onDeleted,
}) {
  const { openContextMenu } = useContextMenu();
  const { showSuccess } = useToast();
  const [expandedId, setExpandedId] = React.useState(null);
  const [detailById, setDetailById] = React.useState({});
  const [selectedKeysById, setSelectedKeysById] = React.useState({});
  const [verifyingId, setVerifyingId] = React.useState(null);
  const [verifyResults, setVerifyResults] = React.useState({});
  const [deleteTarget, setDeleteTarget] = React.useState(null);
  const [deleting, setDeleting] = React.useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = React.useState("");
  const [encryptionFilter, setEncryptionFilter] = React.useState("all"); // 'all' | 'encrypted' | 'standard'
  const [machineFilter, setMachineFilter] = React.useState("all");
  const [sortBy, setSortBy] = React.useState("newest"); // 'newest' | 'oldest' | 'largest'
  const [itemSearchById, setItemSearchById] = React.useState({});
  const [itemTypeFilterById, setItemTypeFilterById] = React.useState({});
  const [itemLimitById, setItemLimitById] = React.useState({});

  const machineOptions = React.useMemo(() => {
    const set = new Set();
    for (const s of snapshots) {
      if (s.machineName) set.add(s.machineName);
    }
    return Array.from(set).sort();
  }, [snapshots]);

  const filteredSnapshots = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = snapshots.filter((snap) => {
      if (encryptionFilter === "encrypted" && !snap.encrypted) return false;
      if (encryptionFilter === "standard" && snap.encrypted) return false;
      if (machineFilter !== "all" && snap.machineName !== machineFilter)
        return false;
      if (q) {
        const dateStr = formatDate(snap.createdAt) || "";
        const hay =
          `${snap.snapshotId} ${snap.machineName || ""} ${dateStr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === "oldest")
        return (
          (Date.parse(a.createdAt || 0) || 0) -
          (Date.parse(b.createdAt || 0) || 0)
        );
      if (sortBy === "largest")
        return Number(b.totalBytes || 0) - Number(a.totalBytes || 0);
      return (
        (Date.parse(b.createdAt || 0) || 0) -
        (Date.parse(a.createdAt || 0) || 0)
      );
    });

    return list;
  }, [snapshots, searchQuery, encryptionFilter, machineFilter, sortBy]);

  const hasFilters = Boolean(
    searchQuery.trim() || encryptionFilter !== "all" || machineFilter !== "all",
  );

  async function handleToggleExpand(snapshotId) {
    if (expandedId === snapshotId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(snapshotId);
    if (!detailById[snapshotId]) {
      try {
        const detail = await fetchSnapshotDetail(snapshotId);
        setDetailById((prev) => ({ ...prev, [snapshotId]: detail }));
      } catch {
        // handled via empty state
      }
    }
  }

  async function handleVerify(snapshotId) {
    setVerifyingId(snapshotId);
    try {
      const res = await verifySnapshot(snapshotId);
      setVerifyResults((prev) => ({ ...prev, [snapshotId]: res }));
    } catch (err) {
      setVerifyResults((prev) => ({
        ...prev,
        [snapshotId]: {
          verified: false,
          error: err?.message || "Verification failed",
        },
      }));
    } finally {
      setVerifyingId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteSnapshot(deleteTarget.snapshotId);
      setDeleteTarget(null);
      onDeleted?.();
    } finally {
      setDeleting(false);
    }
  }

  function toggleEntityKey(snapshotId, key) {
    setSelectedKeysById((prev) => {
      const nextSet = new Set(prev[snapshotId] || []);
      if (nextSet.has(key)) nextSet.delete(key);
      else nextSet.add(key);
      return { ...prev, [snapshotId]: nextSet };
    });
  }

  return (
    <div className="space-y-3">
      {/* Unified Header & Filters Toolbar */}
      <div className="rounded-xl border border-accent-blue-border/85 bg-gradient-to-r from-white via-white to-accent-blue-surface/30 p-3 shadow-xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-google-blue" />
            <h3 className="text-sm font-semibold text-text-main">
              Remote Drive Snapshots
            </h3>
            <span className="inline-flex items-center rounded-full border border-accent-blue-border bg-accent-blue-surface/65 px-2 py-0.5 text-[11px] font-mono text-accent-blue font-semibold">
              {filteredSnapshots.length} of {snapshots.length}
            </span>
          </div>

          <Button
            size="sm"
            variant="outline"
            className="h-8 text-xs"
            onClick={() => onRefresh?.()}
            disabled={isLoading}
          >
            <RefreshCw
              className={`mr-1.5 h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`}
            />
            Refresh Snapshots
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-accent-blue-border/55">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-accent-blue" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search snapshots by ID, host machine, or date..."
              className="pl-8 pr-7 h-8 text-xs bg-accent-blue-surface/20"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear snapshot search"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-2 text-text-muted hover:text-text-main cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "all", label: "All" },
              { id: "encrypted", label: "Encrypted", icon: Lock },
              { id: "standard", label: "Standard", icon: Unlock },
            ].map((pill) => {
              const Icon = pill.icon;
              const active = encryptionFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setEncryptionFilter(pill.id)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors",
                    active
                      ? "border-accent-blue bg-accent-blue-surface text-accent-blue"
                      : "border-border-subtle bg-card text-text-muted hover:text-text-main",
                  )}
                >
                  {Icon && <Icon className="h-3 w-3" />}
                  {pill.label}
                </button>
              );
            })}

            {machineOptions.length > 0 && (
              <select
                aria-label="Filter snapshots by machine"
                value={machineFilter}
                onChange={(e) => setMachineFilter(e.target.value)}
                className="h-8 rounded-md border border-border-subtle bg-card px-2 text-xs text-text-main"
              >
                <option value="all">All Machines</option>
                {machineOptions.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Sort snapshots"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="h-8 rounded-md border border-border-subtle bg-card px-2 text-xs text-text-main"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="largest">Largest First</option>
            </select>

            {hasFilters && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-8 px-2 text-xs text-text-muted"
                onClick={() => {
                  setSearchQuery("");
                  setEncryptionFilter("all");
                  setMachineFilter("all");
                }}
              >
                <RotateCcw className="mr-1 h-3 w-3" />
                Reset
              </Button>
            )}
          </div>
        </div>
      </div>

      {!networkOnline && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-presence-warning-border bg-presence-warning-surface px-3 py-2 text-xs text-presence-warning"
        >
          <WifiOff className="h-4 w-4 shrink-0" />
          <span>
            Offline mode — showing cached local snapshot records. Connect to the
            internet to verify or restore remote bundles.
          </span>
        </div>
      )}

      {isLoading && snapshots.length === 0 ? (
        <div className="rounded-xl border border-accent-blue-border/85 bg-card shadow-xs overflow-hidden">
          <TableRowsSkeleton rows={4} columns={4} />
        </div>
      ) : isError && snapshots.length === 0 ? (
        <Card
          className="border-presence-destructive-border bg-card"
          role="alert"
        >
          <CardContent className="p-6 text-center space-y-2.5">
            <AlertCircle className="h-6 w-6 text-presence-destructive mx-auto" />
            <p className="text-xs font-medium text-text-main">
              Failed to load Drive snapshots
            </p>
            <p className="text-[11px] text-text-muted">
              {error?.message || "Unable to fetch snapshots from Google Drive."}
            </p>
            {onRefresh && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs gap-1.5"
                onClick={onRefresh}
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </Button>
            )}
          </CardContent>
        </Card>
      ) : snapshots.length === 0 ? (
        <Card className="border-dashed border-border-subtle bg-card">
          <CardContent className="p-6 text-center text-xs text-text-muted">
            No snapshots found on Google Drive yet. Create your first backup
            from the Backup Now tab.
          </CardContent>
        </Card>
      ) : filteredSnapshots.length === 0 ? (
        <Card className="border-dashed border-border-subtle bg-card">
          <CardContent className="p-6 text-center text-xs text-text-muted space-y-2">
            <p>No snapshots match your active filters.</p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setSearchQuery("");
                setEncryptionFilter("all");
                setMachineFilter("all");
              }}
            >
              Clear Snapshot Filters
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="rounded-xl border border-accent-blue-border/85 bg-card shadow-xs overflow-hidden">
          <div className="hidden md:grid grid-cols-12 items-center gap-2 px-4 py-2 bg-gradient-to-r from-accent-blue-surface/55 via-accent-purple-surface/25 to-white border-b border-accent-blue-border/75 text-[11px] font-semibold text-accent-blue uppercase tracking-wider">
            <div className="col-span-4">Snapshot & Host</div>
            <div className="col-span-2">Security</div>
            <div className="col-span-3">Contents & Size</div>
            <div className="col-span-3 text-right">Actions</div>
          </div>

          <div className="divide-y divide-border-subtle">
            {filteredSnapshots.map((snap) => {
              const isExpanded = expandedId === snap.snapshotId;
              const detail = detailById[snap.snapshotId];
              const rawItems = detail?.manifest?.items || [];
              const itemQuery = (itemSearchById[snap.snapshotId] || "")
                .trim()
                .toLowerCase();
              const itemTypeFilter =
                itemTypeFilterById[snap.snapshotId] || "all";
              const filteredItems = rawItems.filter((item) => {
                if (
                  itemTypeFilter !== "all" &&
                  item.entityType !== itemTypeFilter
                )
                  return false;
                if (itemQuery) {
                  const hay =
                    `${item.title || ""} ${item.name || ""} ${item.entityKey || ""}`.toLowerCase();
                  if (!hay.includes(itemQuery)) return false;
                }
                return true;
              });
              const selectedSet =
                selectedKeysById[snap.snapshotId] || new Set();
              const verifyResult = verifyResults[snap.snapshotId];

              return (
                <div
                  key={snap.snapshotId}
                  onContextMenu={(e) =>
                    openContextMenu(
                      e,
                      [
                        {
                          id: `snap-inspect-${snap.snapshotId}`,
                          label: isExpanded
                            ? "Collapse Manifest"
                            : "Inspect Manifest",
                          icon: isExpanded ? ChevronDown : ChevronRight,
                          onSelect: () => handleToggleExpand(snap.snapshotId),
                        },
                        {
                          id: `snap-verify-${snap.snapshotId}`,
                          label: "Verify Checksums",
                          icon: ShieldCheck,
                          disabled:
                            verifyingId === snap.snapshotId || !networkOnline,
                          onSelect: () => handleVerify(snap.snapshotId),
                        },
                        {
                          id: `snap-restore-${snap.snapshotId}`,
                          label: "Restore Entire Snapshot",
                          icon: DownloadCloud,
                          variant: "accent",
                          disabled: !networkOnline,
                          onSelect: () =>
                            onRestoreSnapshot?.(snap, {
                              selectionMode: "all",
                              entityKeys: [],
                            }),
                        },
                        { type: "separator" },
                        {
                          id: `snap-copy-id-${snap.snapshotId}`,
                          label: "Copy Snapshot ID",
                          icon: Copy,
                          onSelect: async () => {
                            try {
                              await navigator.clipboard?.writeText?.(
                                snap.snapshotId,
                              );
                              showSuccess(
                                "Snapshot ID copied",
                                snap.snapshotId,
                              );
                            } catch {
                              // Ignore clipboard errors
                            }
                          },
                        },
                        { type: "separator" },
                        {
                          id: `snap-delete-${snap.snapshotId}`,
                          label: "Delete Snapshot",
                          icon: Trash2,
                          variant: "destructive",
                          onSelect: () => setDeleteTarget(snap),
                        },
                      ],
                      { label: `Snapshot ${snap.snapshotId} menu` },
                    )
                  }
                  className="transition-colors hover:bg-surface-hover/35"
                >
                  <div className="grid grid-cols-1 md:grid-cols-12 items-center gap-3 px-4 py-3">
                    {/* Snapshot Date + Key + Machine */}
                    <div className="md:col-span-4 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-text-main">
                          {formatDate(snap.createdAt) || snap.snapshotId}
                        </span>
                        <span className="font-mono text-[10px] text-accent-blue bg-accent-blue-surface/60 border border-accent-blue-border rounded px-1.5 py-0.5 truncate max-w-[130px]">
                          {snap.snapshotId}
                        </span>
                      </div>
                      {snap.machineName && (
                        <div className="flex items-center gap-1 text-[11px] text-text-muted">
                          <Laptop className="h-3 w-3 shrink-0" />
                          <span className="truncate">{snap.machineName}</span>
                        </div>
                      )}
                    </div>

                    {/* Encryption Badge */}
                    <div className="md:col-span-2 flex items-center">
                      {snap.encrypted ? (
                        <Badge
                          variant="outline"
                          className="text-[11px] gap-1 border-accent-purple-border bg-accent-purple-surface/60 text-accent-purple"
                        >
                          <Lock className="h-3 w-3" />
                          Encrypted
                        </Badge>
                      ) : (
                        <Badge
                          variant="secondary"
                          className="text-[11px] gap-1"
                        >
                          <Unlock className="h-3 w-3" />
                          Standard
                        </Badge>
                      )}
                    </div>

                    {/* Contents & Size */}
                    <div className="md:col-span-3 text-xs text-text-muted">
                      <p className="text-text-main font-medium">
                        {snap.chatCount ?? 0} chats · {snap.artifactCount ?? 0}{" "}
                        artifacts · {snap.skillCount ?? 0} skills
                      </p>
                      <p className="font-mono text-[11px] text-text-muted">
                        {formatFileSize(snap.totalBytes || 0)}
                      </p>
                    </div>

                    {/* Actions */}
                    <div className="md:col-span-3 flex flex-wrap items-center md:justify-end gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs px-2.5"
                        onClick={() => handleToggleExpand(snap.snapshotId)}
                      >
                        {isExpanded ? (
                          <ChevronDown className="mr-1 h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="mr-1 h-3.5 w-3.5" />
                        )}
                        Inspect
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs px-2.5"
                        onClick={() => handleVerify(snap.snapshotId)}
                        disabled={
                          verifyingId === snap.snapshotId || !networkOnline
                        }
                      >
                        <ShieldCheck className="mr-1 h-3.5 w-3.5" />
                        {verifyingId === snap.snapshotId
                          ? "Verifying..."
                          : "Verify Checksums"}
                      </Button>
                      <Button
                        size="sm"
                        className="h-7 text-xs px-2.5"
                        onClick={() =>
                          onRestoreSnapshot?.(snap, {
                            selectionMode: "all",
                            entityKeys: [],
                          })
                        }
                        disabled={!networkOnline}
                      >
                        Restore Entire Snapshot
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 p-0 text-presence-destructive hover:text-presence-destructive hover:bg-presence-destructive-surface/60"
                        onClick={() => setDeleteTarget(snap)}
                        aria-label={`Delete snapshot ${snap.snapshotId}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>

                  {verifyResult && (
                    <div className="px-4 pb-3">
                      <div
                        className={`rounded-md border px-3 py-2 text-xs ${
                          verifyResult.verified
                            ? "border-presence-active-border bg-presence-active-surface text-presence-active"
                            : "border-presence-destructive-border bg-presence-destructive-surface text-presence-destructive"
                        }`}
                      >
                        {verifyResult.verified
                          ? `Checksums verified: ${verifyResult.validFiles}/${verifyResult.checkedFiles} files valid.`
                          : verifyResult.error ||
                            `Missing: ${verifyResult.missing?.length || 0}, Mismatched: ${verifyResult.mismatched?.length || 0}`}
                      </div>
                    </div>
                  )}

                  {isExpanded && (
                    <div className="px-4 pb-4 pt-2 bg-canvas/50 border-t border-border-subtle space-y-2.5">
                      {rawItems.length === 0 ? (
                        <p className="text-xs text-text-muted">
                          Loading snapshot manifest items...
                        </p>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <Input
                              value={itemSearchById[snap.snapshotId] || ""}
                              onChange={(e) =>
                                setItemSearchById((p) => ({
                                  ...p,
                                  [snap.snapshotId]: e.target.value,
                                }))
                              }
                              placeholder="Filter manifest items..."
                              className="h-7 max-w-xs text-xs bg-card"
                            />
                            <div className="flex flex-wrap items-center gap-1">
                              {["all", "chat", "artifact", "skill"].map((t) => (
                                <button
                                  key={t}
                                  type="button"
                                  onClick={() =>
                                    setItemTypeFilterById((p) => ({
                                      ...p,
                                      [snap.snapshotId]: t,
                                    }))
                                  }
                                  className={cn(
                                    "rounded-full border px-2 py-0.5 text-[10px] capitalize cursor-pointer",
                                    itemTypeFilter === t
                                      ? "border-accent-blue bg-accent-blue-surface text-accent-blue font-medium"
                                      : "border-border-subtle bg-card text-text-muted",
                                  )}
                                >
                                  {t === "all"
                                    ? `All (${rawItems.length})`
                                    : `${t}s`}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="max-h-56 overflow-y-auto rounded-lg border border-border-subtle bg-card divide-y divide-border-subtle">
                            {filteredItems
                              .slice(0, itemLimitById[snap.snapshotId] || 50)
                              .map((item) => (
                                <div
                                  key={item.entityKey}
                                  onContextMenu={(e) =>
                                    openContextMenu(
                                      e,
                                      [
                                        {
                                          id: `snap-item-toggle-${item.entityKey}`,
                                          label: selectedSet.has(item.entityKey)
                                            ? "Deselect Item"
                                            : "Select Item for Restore",
                                          onSelect: () =>
                                            toggleEntityKey(
                                              snap.snapshotId,
                                              item.entityKey,
                                            ),
                                        },
                                        {
                                          id: `snap-item-copy-${item.entityKey}`,
                                          label: "Copy Entity Key",
                                          icon: Copy,
                                          onSelect: async () => {
                                            try {
                                              await navigator.clipboard?.writeText?.(
                                                item.entityKey,
                                              );
                                              showSuccess(
                                                "Entity key copied",
                                                item.entityKey,
                                              );
                                            } catch {
                                              // Ignore clipboard errors
                                            }
                                          },
                                        },
                                      ],
                                      { label: "Manifest item menu" },
                                    )
                                  }
                                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <Checkbox
                                      checked={selectedSet.has(item.entityKey)}
                                      onCheckedChange={() =>
                                        toggleEntityKey(
                                          snap.snapshotId,
                                          item.entityKey,
                                        )
                                      }
                                      aria-label={`Select snapshot item ${item.title || item.entityKey}`}
                                    />
                                    <span className="truncate font-medium text-text-main">
                                      {item.title ||
                                        item.name ||
                                        item.entityKey}
                                    </span>
                                    <Badge
                                      variant="outline"
                                      className="text-[10px]"
                                    >
                                      {item.entityType}
                                    </Badge>
                                  </div>
                                  <span className="text-[11px] font-mono text-text-muted shrink-0">
                                    {formatFileSize(
                                      item.archiveBytes ??
                                        item.uncompressedBytes ??
                                        item.bundleBytes ??
                                        item.size ??
                                        0,
                                    )}
                                  </span>
                                </div>
                              ))}
                            {filteredItems.length >
                              (itemLimitById[snap.snapshotId] || 50) && (
                              <div className="p-2 text-center bg-surface-hover/40">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 text-xs"
                                  onClick={() =>
                                    setItemLimitById((prev) => ({
                                      ...prev,
                                      [snap.snapshotId]:
                                        (prev[snap.snapshotId] || 50) + 50,
                                    }))
                                  }
                                >
                                  Show more (
                                  {filteredItems.length -
                                    (itemLimitById[snap.snapshotId] || 50)}{" "}
                                  remaining)
                                </Button>
                              </div>
                            )}
                          </div>
                          <div className="flex justify-end">
                            <Button
                              size="sm"
                              disabled={
                                selectedSet.size === 0 || !networkOnline
                              }
                              onClick={() =>
                                onRestoreSnapshot?.(snap, {
                                  selectionMode: "selected",
                                  entityKeys: Array.from(selectedSet),
                                })
                              }
                            >
                              Restore Selected ({selectedSet.size})
                            </Button>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Remote Snapshot?</DialogTitle>
            <DialogDescription>
              This deletes the snapshot manifest and unreferenced bundles from
              Google Drive. Shared bundles still used by newer snapshots will be
              preserved.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={deleting}
            >
              {deleting ? "Deleting..." : "Delete Snapshot"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
