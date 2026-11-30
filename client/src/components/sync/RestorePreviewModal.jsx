import * as React from "react";
import { AlertTriangle, Lock, ShieldCheck } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog.jsx";
import { Button } from "../ui/button.jsx";
import { Badge } from "../ui/badge.jsx";
import { Input } from "../ui/input.jsx";
import { Checkbox } from "../ui/checkbox.jsx";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select.jsx";
import { formatDate, formatFileSize } from "../../lib/formatters.js";
import { executeRestore, previewRestore } from "../../api/sync.js";
import {
  PathRemapperPanel,
  validateRemapTargetPath,
} from "./PathRemapperPanel.jsx";

export function RestorePreviewModal({
  open,
  onOpenChange,
  snapshot,
  selectionMode = "all",
  entityKeys = [],
  onRestoreStarted,
  onIntegrationError,
}) {
  const [passphrase, setPassphrase] = React.useState("");
  const [passphraseError, setPassphraseError] = React.useState(null);
  const [plan, setPlan] = React.useState(null);
  const [loadingPreview, setLoadingPreview] = React.useState(false);
  const [previewError, setPreviewError] = React.useState(null);
  const [conflictPolicy, setConflictPolicy] = React.useState("overwrite_newer");
  const [itemOverrides, setItemOverrides] = React.useState({});
  const [remaps, setRemaps] = React.useState([]);
  const [extraEntityKeys, setExtraEntityKeys] = React.useState([]);
  const [executing, setExecuting] = React.useState(false);

  const isEncrypted = Boolean(snapshot?.encrypted);

  const runPreview = React.useCallback(
    async ({ passOverride, extraKeys = [] } = {}) => {
      if (!snapshot?.snapshotId) return;
      setLoadingPreview(true);
      setPreviewError(null);
      setPassphraseError(null);

      const combinedKeys = Array.from(
        new Set([...(entityKeys || []), ...extraKeys]),
      );
      const effectiveMode =
        combinedKeys.length > 0 ? "selected" : selectionMode;

      try {
        const res = await previewRestore({
          snapshotId: snapshot.snapshotId,
          selectionMode: effectiveMode,
          entityKeys: effectiveMode === "selected" ? combinedKeys : undefined,
          conflictPolicy,
          passphrase: passOverride ?? (isEncrypted ? passphrase : undefined),
        });
        setPlan(res);

        const initialRemaps = (res.unmappedPrefixes || []).map((fromPrefix) => {
          const suggested = (res.suggestedRemaps || []).find(
            (s) => s.fromPrefix === fromPrefix,
          );
          return {
            fromPrefix,
            toPrefix: suggested?.toPrefix || "",
            keepOriginal: false,
          };
        });
        setRemaps(initialRemaps);
      } catch (err) {
        if (err?.code === "INTEGRATION_ERROR") {
          onIntegrationError?.(err);
          onOpenChange?.(false);
          return;
        }
        if (
          err?.code === "INVALID_PASSPHRASE" ||
          err?.code === "PASSPHRASE_REQUIRED"
        ) {
          setPassphraseError(err.message || "Invalid decryption passphrase");
        } else {
          setPreviewError(err?.message || "Failed to preview restore");
        }
      } finally {
        setLoadingPreview(false);
      }
    },
    [
      snapshot?.snapshotId,
      entityKeys,
      selectionMode,
      conflictPolicy,
      isEncrypted,
      passphrase,
      onIntegrationError,
      onOpenChange,
    ],
  );

  React.useEffect(() => {
    if (!open) {
      setPassphrase("");
      setPassphraseError(null);
      setPlan(null);
      setPreviewError(null);
      setItemOverrides({});
      setRemaps([]);
      setExtraEntityKeys([]);
      setExecuting(false);
      return;
    }
    if (snapshot && !snapshot.encrypted) {
      runPreview({ extraKeys: [] });
    }
  }, [open, snapshot?.snapshotId]);

  const hasRemapErrors = (plan?.unmappedPrefixes || []).some((fromPrefix) => {
    const entry = remaps.find((r) => r.fromPrefix === fromPrefix);
    if (!entry) return true;
    if (entry.keepOriginal) return false;
    return Boolean(validateRemapTargetPath(entry.toPrefix));
  });

  async function handleUnlockSubmit(e) {
    e.preventDefault();
    if (!passphrase) {
      setPassphraseError(
        "Passphrase is required to unlock this encrypted snapshot.",
      );
      return;
    }
    await runPreview({ passOverride: passphrase, extraKeys: extraEntityKeys });
  }

  async function handleIncludeOrphanedParents() {
    const parentKeys = (plan?.items?.orphanedSubagents || [])
      .map(
        (item) =>
          item.parentEntityKey ||
          (item.parentConversationId
            ? `${item.appDataDir || "antigravity-cli"}:${item.parentConversationId}`
            : null),
      )
      .filter(Boolean);
    const nextExtra = Array.from(new Set([...extraEntityKeys, ...parentKeys]));
    setExtraEntityKeys(nextExtra);
    await runPreview({
      passOverride: isEncrypted ? passphrase : undefined,
      extraKeys: nextExtra,
    });
  }

  async function handleExecute() {
    if (!plan || hasRemapErrors) return;
    setExecuting(true);
    setPreviewError(null);

    const activeRemaps = remaps
      .filter((r) => !r.keepOriginal && r.toPrefix)
      .map((r) => ({ fromPrefix: r.fromPrefix, toPrefix: r.toPrefix }));

    const cleanOverrides = {};
    for (const [key, val] of Object.entries(itemOverrides)) {
      if (val && val !== "inherit") {
        cleanOverrides[key] = val;
      }
    }

    try {
      const result = await executeRestore({
        planId: plan.planId,
        conflictPolicy,
        pathRemaps: activeRemaps,
        itemOverrides:
          Object.keys(cleanOverrides).length > 0 ? cleanOverrides : undefined,
        passphrase: isEncrypted ? passphrase : undefined,
      });
      onRestoreStarted?.(result);
      onOpenChange?.(false);
    } catch (err) {
      if (err?.code === "INTEGRATION_ERROR") {
        onIntegrationError?.(err);
        onOpenChange?.(false);
        return;
      }
      if (
        err?.code === "PLAN_ALREADY_CONSUMED" ||
        err?.code === "PLAN_EXPIRED"
      ) {
        setPreviewError("Restore preview expired. Refreshing plan...");
        await runPreview({
          passOverride: isEncrypted ? passphrase : undefined,
          extraKeys: extraEntityKeys,
        });
      } else {
        setPreviewError(err?.message || "Failed to execute restore");
      }
    } finally {
      setExecuting(false);
    }
  }

  const newItems = plan?.items?.new || [];
  const conflictItems = plan?.items?.conflicts || [];
  const blockedItems = plan?.items?.blocked || [];
  const orphanedItems = plan?.items?.orphanedSubagents || [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Restore Dry-Run Preview
            {isEncrypted && (
              <Badge variant="secondary" className="text-[11px] gap-1">
                <Lock className="h-3 w-3" />
                Encrypted
              </Badge>
            )}
          </DialogTitle>
          <DialogDescription>
            Review changes, conflicts, active locks, and workspace path mappings
            before modifying local files.
          </DialogDescription>
        </DialogHeader>

        {isEncrypted && !plan && (
          <form onSubmit={handleUnlockSubmit} className="space-y-3 py-2">
            {passphraseError && (
              <div
                role="alert"
                className="rounded-md border border-presence-destructive-border bg-presence-destructive-surface px-3 py-2 text-xs text-presence-destructive"
              >
                {passphraseError}
              </div>
            )}
            <div className="space-y-1.5">
              <label
                htmlFor="restore-passphrase-input"
                className="text-xs font-medium text-text-main"
              >
                Decryption Passphrase
              </label>
              <Input
                id="restore-passphrase-input"
                type="password"
                value={passphrase}
                onChange={(e) => {
                  setPassphrase(e.target.value);
                  setPassphraseError(null);
                }}
                placeholder="Enter snapshot decryption passphrase"
                disabled={loadingPreview}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={loadingPreview}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={loadingPreview}>
                {loadingPreview ? "Decrypting..." : "Unlock & Preview"}
              </Button>
            </DialogFooter>
          </form>
        )}

        {!isEncrypted && loadingPreview && !plan && (
          <div className="py-8 text-center text-xs text-text-muted">
            Computing dry-run restore plan...
          </div>
        )}

        {previewError && (
          <div
            role="alert"
            className="rounded-md border border-presence-destructive-border bg-presence-destructive-surface px-3 py-2 text-xs text-presence-destructive"
          >
            {previewError}
          </div>
        )}

        {plan && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Badge variant="outline">
                New: {plan.summary?.newCount ?? newItems.length}
              </Badge>
              <Badge variant="outline">
                Conflicts: {plan.summary?.conflictCount ?? conflictItems.length}
              </Badge>
              <Badge variant="outline">
                Blocked: {plan.summary?.blockedCount ?? blockedItems.length}
              </Badge>
              <Badge variant="outline">
                Orphaned Subagents:{" "}
                {plan.summary?.orphanedSubagentCount ?? orphanedItems.length}
              </Badge>
            </div>

            {orphanedItems.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    {orphanedItems.length} subagent(s) reference parent chats
                    not included in this selection.
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleIncludeOrphanedParents}
                  disabled={loadingPreview}
                >
                  Include Parent Chats
                </Button>
              </div>
            )}

            {newItems.length > 0 && (
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold text-text-main">
                  New Items ({newItems.length})
                </h4>
                <div className="max-h-36 overflow-y-auto rounded-md border border-border-subtle divide-y divide-border-subtle">
                  {newItems.map((item) => (
                    <div
                      key={item.entityKey}
                      className="flex items-center justify-between px-3 py-1.5 text-xs"
                    >
                      <span className="truncate font-medium text-text-main">
                        {item.title || item.name || item.entityKey}
                      </span>
                      <span className="text-[11px] text-text-muted shrink-0">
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
                </div>
              </div>
            )}

            {conflictItems.length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-text-main">
                    Conflicts ({conflictItems.length})
                  </h4>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-text-muted">
                      Global Conflict Policy:
                    </span>
                    <Select
                      value={conflictPolicy}
                      onValueChange={setConflictPolicy}
                    >
                      <SelectTrigger
                        className="h-8 w-[180px] text-xs"
                        aria-label="Global conflict policy"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="overwrite_newer">
                          Overwrite if backup newer
                        </SelectItem>
                        <SelectItem value="skip">Skip existing</SelectItem>
                        <SelectItem value="force">
                          Force overwrite all
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="max-h-48 overflow-y-auto rounded-md border border-border-subtle divide-y divide-border-subtle">
                  {conflictItems.map((item) => (
                    <div
                      key={item.entityKey}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-text-main truncate">
                          {item.title || item.name || item.entityKey}
                        </p>
                        <p className="text-[11px] text-text-muted">
                          Backup:{" "}
                          {item.stepCount ?? item.backup?.stepCount ?? "?"}{" "}
                          steps (
                          {formatDate(
                            item.lastModifiedTime ??
                              item.backup?.lastModifiedTime,
                          ) || "unknown"}
                          ) · Local: {item.local?.stepCount ?? "?"} steps (
                          {formatDate(item.local?.lastModifiedTime) ||
                            "unknown"}
                          )
                        </p>
                      </div>
                      <Select
                        value={itemOverrides[item.entityKey] || "inherit"}
                        onValueChange={(val) =>
                          setItemOverrides((prev) => ({
                            ...prev,
                            [item.entityKey]: val,
                          }))
                        }
                      >
                        <SelectTrigger
                          className="h-7 w-[135px] text-[11px]"
                          aria-label={`Override policy for ${item.entityKey}`}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="inherit">Use Global</SelectItem>
                          <SelectItem value="skip">Skip</SelectItem>
                          <SelectItem value="overwrite_newer">
                            Overwrite Newer
                          </SelectItem>
                          <SelectItem value="force">Force</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {blockedItems.length > 0 && (
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold text-text-main">
                  Blocked (Active Lock) ({blockedItems.length})
                </h4>
                <div className="max-h-32 overflow-y-auto rounded-md border border-border-subtle divide-y divide-border-subtle bg-surface-hover/40">
                  {blockedItems.map((item) => (
                    <div
                      key={item.entityKey}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs opacity-75"
                    >
                      <span className="truncate text-text-muted">
                        {item.title || item.name || item.entityKey}
                      </span>
                      <Badge variant="destructive" className="text-[10px]">
                        PID {item.pid || "unknown"}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <PathRemapperPanel
              unmappedPrefixes={plan.unmappedPrefixes || []}
              remaps={remaps}
              onChange={setRemaps}
            />

            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-text-main">
              <Checkbox
                checked={true}
                disabled
                aria-label="Stage 3 rollback snapshot enabled"
              />
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                Stage 3 rollback snapshot is always created before swapping
                files so you can safely undo this restore.
              </span>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={executing}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleExecute}
                disabled={executing || hasRemapErrors}
              >
                {executing ? "Starting Restore..." : "Execute Restore"}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
