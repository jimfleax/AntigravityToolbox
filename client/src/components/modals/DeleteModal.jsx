import * as React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '../ui/dialog.jsx';
import { Button } from '../ui/button.jsx';
import { AlertTriangle, Trash2, Loader2, ShieldAlert } from 'lucide-react';
import { deleteConversation } from '../../api/operations.js';
import { useToast } from '../ui/toast.jsx';

export function DeleteModal({ isOpen, onClose, conversation, onSuccess }) {
  const [loading, setLoading] = React.useState(false);
  const [isLockedError, setIsLockedError] = React.useState(false);
  const [forceDelete, setForceDelete] = React.useState(false);
  const { showSuccess, showError } = useToast();

  React.useEffect(() => {
    if (isOpen) {
      const isCurrentlyLocked = Boolean(conversation?.has_presence_lock || conversation?.is_locked);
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
      showSuccess('Conversation deleted', `Conversation ${conversation.conversation_id.slice(0, 8)}... was removed`);
      onClose();
      if (onSuccess) onSuccess(conversation.conversation_id);
    } catch (err) {
      if (err.status === 409 || err.code === 'PRESENCE_LOCKED') {
        setIsLockedError(true);
        showError('Session is currently active', 'Turn on Force Delete below to override active session.');
      } else {
        showError('Failed to delete', err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-3 text-red-400 mb-2">
            <div className="p-2.5 rounded-full bg-red-500/10 border border-red-500/20">
              <Trash2 className="h-5 w-5 text-red-400" />
            </div>
            <DialogTitle>Delete Conversation</DialogTitle>
          </div>
          <DialogDescription>
            Are you sure you want to permanently delete this conversation and its local files?
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-lg border border-[#2e3343] bg-[#121317] p-3 text-sm my-2">
          <p className="font-medium text-white truncate">{conversation.title || 'Untitled conversation'}</p>
          <p className="font-mono text-xs text-slate-400 mt-1 truncate">{conversation.conversation_id}</p>
        </div>

        {isLockedError && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-amber-300 font-medium text-xs">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>Active session lock detected</span>
            </div>
            <p className="text-xs text-amber-200/80 leading-relaxed">
              This session appears active or locked by another process. Normal deletion is blocked to prevent data corruption.
            </p>
            <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={forceDelete}
                onChange={(e) => setForceDelete(e.target.checked)}
                className="h-4 w-4 rounded border-[#2e3343] bg-[#1a1c23] text-blue-600 focus:ring-blue-500"
              />
              <span className="text-xs font-semibold text-red-300">Force delete anyway (override lock)</span>
            </label>
          </div>
        )}

        <DialogFooter className="mt-4">
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={handleDelete}
            disabled={loading || (isLockedError && !forceDelete)}
            className="gap-2"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {forceDelete ? 'Force Delete' : 'Delete'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
