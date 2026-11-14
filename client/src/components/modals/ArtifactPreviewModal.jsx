import * as React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription
} from '../ui/dialog.jsx';
import { Button } from '../ui/button.jsx';
import { Badge } from '../ui/badge.jsx';
import { Copy, Check, FileText, Code2 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useToast } from '../ui/toast.jsx';

export function ArtifactPreviewModal({ isOpen, onClose, artifact }) {
  const [copied, setCopied] = React.useState(false);
  const { showSuccess } = useToast();

  if (!artifact) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(artifact.content || '');
      setCopied(true);
      showSuccess('Copied to clipboard', 'Artifact content copied');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
    }
  };

  const isMarkdown = artifact.path?.endsWith('.md') || artifact.name?.endsWith('.md');

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col p-6 bg-card border-border-subtle">
        <DialogHeader className="flex flex-row items-center justify-between pb-3 border-b border-border-subtle">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-accent-blue-surface border border-accent-blue-border text-accent-blue">
              {isMarkdown ? <FileText className="h-5 w-5" /> : <Code2 className="h-5 w-5" />}
            </div>
            <div>
              <DialogTitle className="text-base font-semibold text-text-main">
                {artifact.name || 'Artifact Preview'}
              </DialogTitle>
              <DialogDescription className="font-mono text-[11px] text-text-muted mt-0.5">
                {artifact.path || 'Workspace artifact'}
              </DialogDescription>
            </div>
          </div>

          <div className="flex items-center gap-2 pr-6">
            {artifact.category && (
              <Badge variant="secondary" className="capitalize text-[10px]">
                {artifact.category}
              </Badge>
            )}
            <Button variant="outline" size="sm" onClick={handleCopy} className="gap-1.5 h-8">
              {copied ? <Check className="h-3.5 w-3.5 text-presence-active" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </Button>
          </div>
        </DialogHeader>

        {/* Content Viewer */}
        <div className="flex-1 overflow-y-auto p-4 my-2 rounded-lg bg-canvas border border-border-subtle font-mono text-xs leading-relaxed text-text-main">
          {isMarkdown ? (
            <div className="prose prose-sm max-w-none text-text-main">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {artifact.content || '*Empty artifact file*'}
              </ReactMarkdown>
            </div>
          ) : (
            <pre className="whitespace-pre-wrap overflow-x-auto text-text-main">
              {artifact.content || '/* Empty file */'}
            </pre>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
