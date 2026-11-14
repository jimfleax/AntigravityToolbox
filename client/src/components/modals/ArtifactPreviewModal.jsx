import {
  Dialog,
  DialogContent
} from '../ui/dialog.jsx';
import { SleekMarkdownReader } from '../artifacts/SleekMarkdownReader.jsx';

export function ArtifactPreviewModal({ isOpen, onClose, artifact }) {
  if (!artifact) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        hideClose
        className="max-w-5xl h-[85vh] p-0 overflow-hidden bg-transparent border-0 shadow-none"
      >
        <SleekMarkdownReader artifact={artifact} onClose={onClose} />
      </DialogContent>
    </Dialog>
  );
}
