import * as React from 'react';
import { ShieldCheck, Trash2, Lock, Laptop, ChevronDown, ChevronRight, RefreshCw, WifiOff } from 'lucide-react';
import { Card, CardContent } from '../ui/card.jsx';
import { Button } from '../ui/button.jsx';
import { Badge } from '../ui/badge.jsx';
import { Checkbox } from '../ui/checkbox.jsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '../ui/dialog.jsx';
import { formatDate, formatFileSize } from '../../lib/formatters.js';
import { fetchSnapshotDetail, verifySnapshot, deleteSnapshot } from '../../api/sync.js';

export function SnapshotsList({
  snapshots = [],
  networkOnline = true,
  isLoading,
  onRefresh,
  onRestoreSnapshot,
  onDeleted
}) {
  const [expandedId, setExpandedId] = React.useState(null);
  const [detailById, setDetailById] = React.useState({});
  const [selectedKeysById, setSelectedKeysById] = React.useState({});
  const [verifyingId, setVerifyingId] = React.useState(null);
  const [verifyResults, setVerifyResults] = React.useState({});
  const [deleteTarget, setDeleteTarget] = React.useState(null);
  const [deleting, setDeleting] = React.useState(false);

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
        [snapshotId]: { verified: false, error: err?.message || 'Verification failed' }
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
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-text-main">Remote Drive Snapshots</h3>
        <Button size="sm" variant="outline" onClick={() => onRefresh?.()} disabled={isLoading}>
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh Snapshots
        </Button>
      </div>

      {!networkOnline && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
          <WifiOff className="h-4 w-4 shrink-0" />
          <span>Offline mode — showing cached local snapshot records. Connect to the internet to verify or restore remote bundles.</span>
        </div>
      )}

      {snapshots.length === 0 ? (
        <Card className="border-dashed border-border-subtle bg-card">
          <CardContent className="p-6 text-center text-xs text-text-muted">
            No snapshots found on Google Drive yet. Create your first backup from the Backup Now tab.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {snapshots.map((snap) => {
            const isExpanded = expandedId === snap.snapshotId;
            const detail = detailById[snap.snapshotId];
            const items = detail?.manifest?.items || [];
            const selectedSet = selectedKeysById[snap.snapshotId] || new Set();
            const verifyResult = verifyResults[snap.snapshotId];

            return (
              <Card key={snap.snapshotId} className="border-border-subtle bg-card">
                <CardContent className="p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-text-main">
                          {formatDate(snap.createdAt) || snap.snapshotId}
                        </span>
                        {snap.machineName && (
                          <Badge variant="outline" className="text-[11px] gap-1">
                            <Laptop className="h-3 w-3" />
                            {snap.machineName}
                          </Badge>
                        )}
                        {snap.encrypted && (
                          <Badge variant="secondary" className="text-[11px] gap-1">
                            <Lock className="h-3 w-3" />
                            Encrypted
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-text-muted">
                        {snap.chatCount ?? 0} chats · {snap.artifactCount ?? 0} artifacts · {snap.skillCount ?? 0} skills · {formatFileSize(snap.totalBytes || 0)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleToggleExpand(snap.snapshotId)}
                      >
                        {isExpanded ? <ChevronDown className="mr-1 h-3.5 w-3.5" /> : <ChevronRight className="mr-1 h-3.5 w-3.5" />}
                        Inspect
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleVerify(snap.snapshotId)}
                        disabled={verifyingId === snap.snapshotId || !networkOnline}
                      >
                        <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />
                        {verifyingId === snap.snapshotId ? 'Verifying...' : 'Verify Checksums'}
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => onRestoreSnapshot?.(snap, { selectionMode: 'all', entityKeys: [] })}
                        disabled={!networkOnline}
                      >
                        Restore Entire Snapshot
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-presence-destructive hover:text-presence-destructive"
                        onClick={() => setDeleteTarget(snap)}
                        aria-label={`Delete snapshot ${snap.snapshotId}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  {verifyResult && (
                    <div
                      className={`rounded-md border px-3 py-2 text-xs ${
                        verifyResult.verified
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-presence-destructive-border bg-presence-destructive-surface text-presence-destructive'
                      }`}
                    >
                      {verifyResult.verified
                        ? `Checksums verified: ${verifyResult.validFiles}/${verifyResult.checkedFiles} files valid.`
                        : verifyResult.error || `Missing: ${verifyResult.missing?.length || 0}, Mismatched: ${verifyResult.mismatched?.length || 0}`}
                    </div>
                  )}

                  {isExpanded && (
                    <div className="space-y-2 border-t border-border-subtle pt-3">
                      {items.length === 0 ? (
                        <p className="text-xs text-text-muted">Loading snapshot manifest items...</p>
                      ) : (
                        <>
                          <div className="max-h-56 overflow-y-auto rounded-md border border-border-subtle divide-y divide-border-subtle">
                            {items.map((item) => (
                              <div key={item.entityKey} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                                <div className="flex items-center gap-2 min-w-0">
                                  <Checkbox
                                    checked={selectedSet.has(item.entityKey)}
                                    onCheckedChange={() => toggleEntityKey(snap.snapshotId, item.entityKey)}
                                    aria-label={`Select snapshot item ${item.title || item.entityKey}`}
                                  />
                                  <span className="truncate font-medium text-text-main">
                                    {item.title || item.name || item.entityKey}
                                  </span>
                                  <Badge variant="outline" className="text-[10px]">{item.entityType}</Badge>
                                </div>
                                <span className="text-[11px] text-text-muted shrink-0">
                                  {formatFileSize(item.archiveBytes ?? item.uncompressedBytes ?? item.bundleBytes ?? item.size ?? 0)}
                                </span>
                              </div>
                            ))}
                          </div>
                          <div className="flex justify-end">
                            <Button
                              size="sm"
                              disabled={selectedSet.size === 0 || !networkOnline}
                              onClick={() =>
                                onRestoreSnapshot?.(snap, {
                                  selectionMode: 'selected',
                                  entityKeys: Array.from(selectedSet)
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
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Remote Snapshot?</DialogTitle>
            <DialogDescription>
              This deletes the snapshot manifest and unreferenced bundles from Google Drive. Shared bundles still used by newer snapshots will be preserved.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleConfirmDelete} disabled={deleting}>
              {deleting ? 'Deleting...' : 'Delete Snapshot'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
