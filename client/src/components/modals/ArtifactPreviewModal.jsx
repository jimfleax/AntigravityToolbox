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
      <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col p-6">
        <DialogHeader className="flex flex-row items-center justify-between pb-3 border-b border-[#2e3343]">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-blue-600/10 border border-blue-500/20 text-blue-400">
              {isMarkdown ? <FileText className="h-5 w-5" /> : <Code2 className="h-5 w-5" />}
            </div>
            <div>
              <DialogTitle className="text-base font-semibold text-white">
                {artifact.name || 'Artifact Preview'}
              </DialogTitle>
              <DialogDescription className="font-mono text-[11px] text-slate-400 mt-0.5">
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
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </Button>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto mt-4 p-4 rounded-lg bg-[#121317] border border-[#2e3343] font-mono text-xs text-slate-300">
          {isMarkdown ? (
            <div className="prose prose-invert prose-sm max-w-none font-sans">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {artifact.content || '*Empty content*'}
              </ReactMarkdown>
            </div>
          ) : (
            <pre className="whitespace-pre-wrap break-all leading-relaxed">
              <code>{artifact.content || '// Empty artifact'}</code>
            </pre>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
