import { Dialog, DialogContent, DialogTitle } from "../ui/dialog.jsx";
import { SleekMarkdownReader } from "../artifacts/SleekMarkdownReader.jsx";

export function ArtifactPreviewModal({ isOpen, onClose, artifact }) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        hideClose
        className="max-w-5xl h-[85vh] p-0 overflow-hidden bg-transparent border-0 shadow-none"
      >
        <DialogTitle className="sr-only">
          {artifact?.name || "Artifact Preview"}
        </DialogTitle>
        {artifact && (
          <SleekMarkdownReader artifact={artifact} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

export default ArtifactPreviewModal;
