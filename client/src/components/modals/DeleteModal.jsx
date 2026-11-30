import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "../ui/dialog.jsx";
import { Button } from "../ui/button.jsx";
import { Trash2, Loader2, ShieldAlert } from "lucide-react";
import { deleteConversation } from "../../api/operations.js";
import { useToast } from "../ui/toast.jsx";

export function DeleteModal({ isOpen, onClose, conversation, onSuccess }) {
  const [loading, setLoading] = React.useState(false);
  const [isLockedError, setIsLockedError] = React.useState(false);
  const [forceDelete, setForceDelete] = React.useState(false);
  const { showSuccess, showError } = useToast();

  React.useEffect(() => {
    if (isOpen) {
      const isCurrentlyLocked = Boolean(
        conversation?.has_presence_lock || conversation?.is_locked,
      );
      setIsLockedError(isCurrentlyLocked);
      setForceDelete(false);
      setLoading(false);
    }
  }, [isOpen, conversation]);

  if (!conversation) return null;

  const handleDelete = async () => {
    setLoading(true);
    try {
      await deleteConversation(conversation.conversation_id, forceDelete);
      showSuccess(
        "Conversation deleted",
        `Conversation ${conversation.conversation_id.slice(0, 8)}... was removed`,
      );
      onClose();
      if (onSuccess) onSuccess(conversation.conversation_id);
    } catch (err) {
      if (err.status === 409 || err.code === "PRESENCE_LOCKED") {
        setIsLockedError(true);
        showError(
          "Session is currently active",
          "Turn on Force Delete below to override active session.",
        );
      } else {
        showError("Failed to delete", err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md bg-card border-border-subtle">
        <DialogHeader>
          <div className="flex items-center gap-3 text-presence-destructive mb-2">
            <div className="p-2.5 rounded-full bg-presence-destructive-surface border border-presence-destructive-border">
              <Trash2 className="h-5 w-5 text-presence-destructive" />
            </div>
            <DialogTitle className="text-text-main">
              Delete Conversation
            </DialogTitle>
          </div>
          <DialogDescription className="text-text-muted">
            Are you sure you want to permanently delete this conversation and
            its local files?
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-lg border border-border-subtle bg-canvas p-3 text-sm my-2">
          <p className="font-semibold text-text-main truncate">
            {conversation.title || "Untitled conversation"}
          </p>
          <p className="font-mono text-xs text-text-muted mt-1 truncate">
            {conversation.conversation_id}
          </p>
        </div>

        {/* 409 Presence Lock Warning */}
        {isLockedError && (
          <div className="rounded-lg border border-presence-warning-border bg-presence-warning-surface p-3 text-xs text-presence-warning space-y-2">
            <div className="flex items-center gap-2 font-semibold">
              <ShieldAlert className="h-4 w-4 text-presence-warning shrink-0" />
              <span>Active Session Lock Detected</span>
            </div>
            <p className="text-[11px] leading-relaxed text-presence-warning font-normal">
              An active Antigravity CLI or IDE process currently holds a lock
              file for this conversation. Deleting an active session could
              disrupt a live agent turn.
            </p>
            <label className="flex items-center gap-2 pt-1 font-medium cursor-pointer text-presence-warning">
              <input
                type="checkbox"
                checked={forceDelete}
                onChange={(e) => setForceDelete(e.target.checked)}
                className="rounded border-border-subtle text-presence-destructive focus:ring-presence-destructive"
              />
              <span>Force delete anyway (override active presence lock)</span>
            </label>
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            variant="outline"
            onClick={onClose}
            disabled={loading}
            className="text-xs"
          >
            Cancel
          </Button>

          <Button
            variant="destructive"
            onClick={handleDelete}
            disabled={loading || (isLockedError && !forceDelete)}
            className="text-xs gap-1.5"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
            <span>{forceDelete ? "Force Delete" : "Confirm Delete"}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
