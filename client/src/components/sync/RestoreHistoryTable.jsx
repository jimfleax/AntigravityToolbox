import * as React from 'react';
import { RotateCcw } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card.jsx';
import { Button } from '../ui/button.jsx';
import { Badge } from '../ui/badge.jsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '../ui/dialog.jsx';
import { formatDate } from '../../lib/formatters.js';
import { rollbackRestoreJob } from '../../api/sync.js';

export function RestoreHistoryTable({
  jobs = [],
  onRolledBack
}) {
  const [confirmTarget, setConfirmTarget] = React.useState(null);
  const [rollingBack, setRollingBack] = React.useState(false);
  const [rollbackError, setRollbackError] = React.useState(null);

  async function handleConfirmRollback() {
    if (!confirmTarget) return;
    setRollingBack(true);
    setRollbackError(null);
    try {
      await rollbackRestoreJob(confirmTarget.restoreId);
      setConfirmTarget(null);
      onRolledBack?.();
    } catch (err) {
      setRollbackError(err?.message || 'Rollback failed');
    } finally {
      setRollingBack(false);
    }
  }

  return (
    <Card className="border-border-subtle bg-card">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">Restore History</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {rollbackError && !confirmTarget && (
          <div role="alert" className="rounded-md border border-presence-destructive-border bg-presence-destructive-surface px-3 py-2 text-xs text-presence-destructive">
            {rollbackError}
          </div>
        )}

        {jobs.length === 0 ? (
          <p className="text-xs text-text-muted">No restore operations recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border-subtle text-text-muted">
                  <th className="py-2 pr-3 font-medium">Timestamp</th>
                  <th className="py-2 pr-3 font-medium">Snapshot</th>
                  <th className="py-2 pr-3 font-medium">Policy</th>
                  <th className="py-2 pr-3 font-medium">Counts</th>
                  <th className="py-2 pr-3 font-medium">Integrity</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {jobs.map((job) => (
                  <tr key={job.restoreId}>
                    <td className="py-2.5 pr-3 text-text-muted whitespace-nowrap">
                      {formatDate(job.createdAt) || job.createdAt}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-text-main">
                      {job.snapshotId}
                    </td>
                    <td className="py-2.5 pr-3 text-text-muted">
                      {job.conflictPolicy}
                    </td>
                    <td className="py-2.5 pr-3 text-text-muted whitespace-nowrap">
                      +{job.insertedCount ?? 0} / ~{job.updatedCount ?? 0} / -{job.skippedCount ?? 0}
                    </td>
                    <td className="py-2.5 pr-3">
                      <Badge variant="outline" className="text-[10px]">
                        {job.integrityStatus || 'n/a'}
                      </Badge>
                    </td>
                    <td className="py-2.5 pr-3">
                      <Badge variant={job.status === 'completed' ? 'secondary' : 'outline'} className="text-[10px]">
                        {job.status}
                      </Badge>
                    </td>
                    <td className="py-2.5 text-right">
                      {job.canRollback && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setRollbackError(null);
                            setConfirmTarget(job);
                          }}
                        >
                          <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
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

      <Dialog open={Boolean(confirmTarget)} onOpenChange={(open) => !open && setConfirmTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rollback Restore?</DialogTitle>
            <DialogDescription>
              This will restore your local conversations, artifacts, and skills to their exact pre-restore state from the Stage 3 rollback snapshot.
            </DialogDescription>
          </DialogHeader>
          {rollbackError && (
            <div role="alert" className="rounded-md border border-presence-destructive-border bg-presence-destructive-surface px-3 py-2 text-xs text-presence-destructive">
              {rollbackError}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmTarget(null)} disabled={rollingBack}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleConfirmRollback} disabled={rollingBack}>
              {rollingBack ? 'Rolling Back...' : 'Confirm Rollback'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
