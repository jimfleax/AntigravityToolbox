import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';

import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

import { fetchArtifactContent, getArtifactRawUrl } from '../../api/artifacts.js';
import { fetchSkillContent } from '../../api/skills.js';
import { MarkdownIcon } from '../ui/MarkdownIcon.jsx';
import { Button } from '../ui/button.jsx';
import { Badge } from '../ui/badge.jsx';
import { Skeleton } from '../ui/skeleton.jsx';
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs.jsx';
import { useToast } from '../ui/toast.jsx';
import { formatFileSize, formatDate } from '../../lib/formatters.js';
import { cn } from '../../lib/utils.js';
import { ModernCodeBlock } from '../ui/ModernCodeBlock.jsx';

import {
  Copy,
  Check,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  FolderGit2,
  MessageSquare,
  Clock,
  HardDrive,
  Info,
  Lightbulb,
  AlertCircle,
  AlertTriangle,
  ShieldAlert,
  ListTree,
  Maximize2,
  Minimize2,
  X,
  FileCode,
  Sparkles,
  FolderOpen
} from 'lucide-react';

// Custom Markdown Code Block with Prism Syntax Highlighting and Copy
function ReaderCodeBlock({ inline, className, children, ...props }) {
  const match = /language-(\w+)/.exec(className || '');
  const lang = match ? match[1] : '';
  const codeString = String(children).replace(/\n$/, '');

  if (inline) {
    return (
      <code
        className="bg-surface-hover border border-border-subtle px-1.5 py-0.5 rounded text-accent-blue font-mono text-[11px]"
        {...props}
      >
        {children}
      </code>
    );
  }

  return <ModernCodeBlock code={codeString} language={lang || 'text'} />;
}

// GitHub Alert Callouts: NOTE, TIP, IMPORTANT, WARNING, CAUTION
const ALERT_TYPES = {
  NOTE: {
    title: 'Note',
    icon: Info,
    border: 'border-l-4 border-l-google-blue border-border-subtle',
    bg: 'bg-accent-blue-surface/40',
    titleColor: 'text-google-blue'
  },
  TIP: {
    title: 'Tip',
    icon: Lightbulb,
    border: 'border-l-4 border-l-google-green border-border-subtle',
    bg: 'bg-presence-active-surface/40',
    titleColor: 'text-presence-active'
  },
  IMPORTANT: {
    title: 'Important',
    icon: AlertCircle,
    border: 'border-l-4 border-l-accent-purple border-border-subtle',
    bg: 'bg-accent-purple-surface/40',
    titleColor: 'text-accent-purple'
  },
  WARNING: {
    title: 'Warning',
    icon: AlertTriangle,
    border: 'border-l-4 border-l-google-yellow border-border-subtle',
    bg: 'bg-presence-warning-surface/40',
    titleColor: 'text-presence-warning'
  },
  CAUTION: {
    title: 'Caution',
    icon: ShieldAlert,
    border: 'border-l-4 border-l-google-red border-border-subtle',
    bg: 'bg-presence-destructive-surface/40',
    titleColor: 'text-google-red'
  }
};

function ReaderBlockquote({ children }) {
  const textContent = React.Children.toArray(children)
    .map((c) => (c?.props?.children ? String(c.props.children) : ''))
    .join(' ');

  const alertMatch = textContent.match(/\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i);

  if (alertMatch) {
    const alertKey = alertMatch[1].toUpperCase();
    const config = ALERT_TYPES[alertKey] || ALERT_TYPES.NOTE;
    const AlertIcon = config.icon;

    return (
      <div
        className={cn(
          'my-4 p-3.5 rounded-r-xl border border-l-4 shadow-2xs',
          config.border,
          config.bg
        )}
      >
        <div className={cn('flex items-center gap-2 font-bold text-xs mb-1.5', config.titleColor)}>
          <AlertIcon className="h-4 w-4 shrink-0" />
          <span>{config.title}</span>
        </div>
        <div className="text-xs text-text-main leading-relaxed [&>p]:my-1">
          {children}
        </div>
      </div>
    );
  }

  return (
    <blockquote className="my-3 pl-4 border-l-4 border-accent-blue/40 italic text-text-muted bg-surface-hover/30 py-1 rounded-r-md text-xs">
      {children}
    </blockquote>
  );
}

const HEADING_STYLES = {
  1: 'text-xl font-bold text-text-main border-b border-border-subtle pb-2 mt-6 mb-3 tracking-tight',
  2: 'text-lg font-bold text-text-main border-b border-border-subtle/60 pb-1.5 mt-5 mb-2.5 tracking-tight',
  3: 'text-base font-bold text-text-main mt-4 mb-2 tracking-tight',
  4: 'text-sm font-bold text-text-main mt-3 mb-1.5',
  5: 'text-xs font-bold text-text-main mt-2.5 mb-1',
  6: 'text-xs font-semibold text-text-muted uppercase mt-2 mb-1'
};

function HeadingRenderer({ level, children, ...props }) {
  const Tag = `h${level}`;
  const text = String(children || '')
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-');

  return (
    <Tag id={text} className={HEADING_STYLES[level] || HEADING_STYLES[4]} {...props}>
      {children}
    </Tag>
  );
}

const Heading1 = (props) => <HeadingRenderer level={1} {...props} />;
const Heading2 = (props) => <HeadingRenderer level={2} {...props} />;
const Heading3 = (props) => <HeadingRenderer level={3} {...props} />;
const Heading4 = (props) => <HeadingRenderer level={4} {...props} />;

const TableRenderer = ({ children, ...props }) => (
  <div className="my-4 overflow-x-auto rounded-xl border border-border-subtle bg-card shadow-2xs">
    <table className="w-full text-xs text-left border-collapse" {...props}>
      {children}
    </table>
  </div>
);

const ThRenderer = ({ children, ...props }) => (
  <th className="p-3 bg-surface-hover border-b border-border-subtle font-bold text-text-main" {...props}>
    {children}
  </th>
);

const TdRenderer = ({ children, ...props }) => (
  <td className="p-3 border-b border-border-subtle/60 text-text-main" {...props}>
    {children}
  </td>
);

const LinkRenderer = ({ href, children, ...props }) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer noopener"
    className="text-accent-blue hover:underline font-medium inline-flex items-center gap-0.5"
    {...props}
  >
    <span>{children}</span>
    <ExternalLink className="h-3 w-3 inline" />
  </a>
);

const REMARK_PLUGINS = [remarkGfm];

export function SleekMarkdownReader({
  artifact,
  onClose,
  isExpanded = false,
  onToggleExpand,
  onOpenEditor,
  onRevealFolder
}) {
  const { showSuccess } = useToast();
  const [activeTab, setActiveTab] = React.useState('preview');
  const [copied, setCopied] = React.useState(false);

  const convId = artifact?.conversation_id;
  const artifactPath = artifact?.relative_path || artifact?.name;
  const isSkill = Boolean(artifact?.source && !artifact?.conversation_id);

  // 1. Fetch live artifact content if artifact is a conversation artifact and content missing
  const { data: artifactContentData, isLoading: isArtifactLoading } = useQuery({
    queryKey: ['artifactContent', convId, artifactPath],
    queryFn: () => fetchArtifactContent(convId, artifactPath),
    enabled: Boolean(convId && artifactPath && !artifact?.content)
  });

  // 2. Fetch live skill content if artifact is a skill and content missing
  const { data: skillContentData, isLoading: isSkillLoading } = useQuery({
    queryKey: ['skillContent', artifact?.path],
    queryFn: () => fetchSkillContent(artifact.path),
    enabled: Boolean(isSkill && artifact?.path && !artifact?.content)
  });

  const isLoading = isArtifactLoading || isSkillLoading;

  const activeArtifact = {
    ...artifact,
    ...(artifactContentData || {}),
    ...(skillContentData || {})
  };

  const rawContent = activeArtifact.content || '';
  const isImage = ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'].includes(
    activeArtifact.extension?.toLowerCase()
  );
  const isMarkdown =
    isSkill ||
    activeArtifact.extension === 'md' ||
    activeArtifact.name?.endsWith('.md') ||
    activeArtifact.category === 'plan' ||
    activeArtifact.category === 'document';

  // Extract outline / table of contents from markdown headings
  const outline = React.useMemo(() => {
    if (!rawContent || !isMarkdown) return [];
    const lines = rawContent.split('\n');
    const items = [];
    for (const line of lines) {
      const match = /^(#{1,3})\s+(.+)$/.exec(line);
      if (match) {
        const level = match[1].length;
        const text = match[2].trim();
        const id = text
          .toLowerCase()
          .replace(/[^\w\s-]/g, '')
          .replace(/\s+/g, '-');
        items.push({ level, text, id });
      }
    }
    return items;
  }, [rawContent, isMarkdown]);

  const handleCopyContent = async () => {
    try {
      await navigator.clipboard.writeText(rawContent);
      setCopied(true);
      showSuccess('Copied to clipboard', `${activeArtifact.name} content copied.`);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error(err);
    }
  };

  const handleDownload = () => {
    const element = document.createElement('a');
    const file = new Blob([rawContent], { type: 'text/plain;charset=utf-8' });
    element.href = URL.createObjectURL(file);
    element.download = activeArtifact.name ? (activeArtifact.name.endsWith('.md') ? activeArtifact.name : `${activeArtifact.name}.md`) : 'document.md';
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
    showSuccess('Download started', activeArtifact.name);
  };

  const scrollToSection = (id) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  if (!artifact) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center bg-card rounded-2xl border border-border-subtle">
        <div className="w-12 h-12 rounded-2xl bg-surface-hover flex items-center justify-center text-text-muted mb-3">
          <FileText className="h-6 w-6" />
        </div>
        <h3 className="font-bold text-sm text-text-main">No item selected</h3>
        <p className="text-xs text-text-muted mt-1 max-w-xs">
          Select an item from the list to inspect its contents, outline, and source code.
        </p>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-card rounded-2xl border border-border-subtle shadow-xs overflow-hidden select-text">
      {/* ---------------- Reader Header Bar ---------------- */}
      <div className="p-4 sm:p-5 border-b border-border-subtle bg-card/90 backdrop-blur-md space-y-3 shrink-0">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className={cn(
              "w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-xs border",
              isSkill
                ? (activeArtifact.source === 'builtin'
                    ? 'bg-presence-active-surface text-presence-active border-presence-active-border'
                    : 'bg-accent-purple-surface text-accent-purple border-accent-purple-border')
                : 'bg-accent-blue-surface text-accent-blue border-accent-blue-border'
            )}>
              {isSkill ? (
                <Sparkles className="h-5 w-5" />
              ) : isImage ? (
                <ImageIcon className="h-5 w-5" />
              ) : isMarkdown ? (
                <MarkdownIcon className="h-5 w-5" />
              ) : (
                <FileCode className="h-5 w-5" />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  className="text-base font-bold text-text-main truncate"
                  title={activeArtifact.name}
                >
                  {activeArtifact.name}
                </h2>
                {!isSkill && (
                  <Badge variant="outline" className="text-[10px] uppercase font-mono px-1.5 py-0.5">
                    .{activeArtifact.extension || 'file'}
                  </Badge>
                )}
                {activeArtifact.category && (
                  <Badge variant="secondary" className="text-[10px] capitalize">
                    {activeArtifact.category}
                  </Badge>
                )}
                {activeArtifact.source && (
                  <Badge
                    className={cn(
                      'text-[10px] capitalize font-medium px-2 py-0.5 border',
                      activeArtifact.source === 'builtin'
                        ? 'bg-presence-active-surface text-presence-active border-presence-active-border'
                        : 'bg-accent-purple-surface text-accent-purple border-accent-purple-border'
                    )}
                  >
                    {activeArtifact.source === 'builtin' ? 'Built-in' : 'User'}
                  </Badge>
                )}
              </div>

              <div className="flex items-center gap-3 text-xs text-text-muted mt-1 flex-wrap">
                {activeArtifact.project_name && (
                  <span className="flex items-center gap-1 font-medium">
                    <FolderGit2 className="h-3 w-3 text-text-muted" />
                    {activeArtifact.project_name}
                  </span>
                )}
                {activeArtifact.conversation_id && (
                  <Link
                    to={`/conversations/${activeArtifact.conversation_id}`}
                    className="flex items-center gap-1 text-accent-blue hover:underline truncate max-w-[200px]"
                    title={`Open Conversation: ${activeArtifact.conversation_title || activeArtifact.conversation_id}`}
                  >
                    <MessageSquare className="h-3 w-3" />
                    <span>{activeArtifact.conversation_title || 'Conversation'}</span>
                  </Link>
                )}
                {activeArtifact.path && !activeArtifact.conversation_id && (
                  <span
                    className="flex items-center gap-1 text-[11px] font-mono text-text-muted truncate max-w-sm"
                    title={activeArtifact.path}
                  >
                    <FileCode className="h-3 w-3 shrink-0" />
                    <span className="truncate">{activeArtifact.path}</span>
                  </span>
                )}
                {activeArtifact.size !== undefined && (
                  <span className="flex items-center gap-1 font-mono text-[11px]">
                    <HardDrive className="h-3 w-3" />
                    {formatFileSize(activeArtifact.size)}
                  </span>
                )}
                {activeArtifact.modified_at && (
                  <span className="flex items-center gap-1 text-[11px]">
                    <Clock className="h-3 w-3" />
                    {formatDate(activeArtifact.modified_at)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Action Buttons Toolbar */}
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenEditor && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenEditor(activeArtifact)}
                className="h-8 gap-1.5 text-xs font-semibold cursor-pointer"
                title="Open in Code Editor"
              >
                <FileCode className="h-3.5 w-3.5 text-accent-blue" />
                <span className="hidden sm:inline">Editor</span>
              </Button>
            )}

            {onRevealFolder && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onRevealFolder(activeArtifact)}
                className="h-8 gap-1.5 text-xs font-semibold cursor-pointer"
                title="Reveal in File Manager"
              >
                <FolderOpen className="h-3.5 w-3.5 text-presence-active" />
                <span className="hidden sm:inline">Folder</span>
              </Button>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={handleCopyContent}
              className="h-8 gap-1.5 text-xs font-semibold cursor-pointer"
              title="Copy content to clipboard"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-presence-active" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
            </Button>

            {!isImage && (
              <Button
                variant="outline"
                size="icon"
                onClick={handleDownload}
                className="h-8 w-8 text-text-muted hover:text-text-main cursor-pointer"
                title="Download file"
              >
                <Download className="h-3.5 w-3.5" />
              </Button>
            )}

            {onToggleExpand && (
              <Button
                variant="ghost"
                size="icon"
                onClick={onToggleExpand}
                className="h-8 w-8 text-text-muted hover:text-text-main cursor-pointer"
                title={isExpanded ? 'Collapse reader' : 'Expand reader'}
              >
                {isExpanded ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </Button>
            )}

            {onClose && (
              <Button
                variant="ghost"
                size="icon"
                onClick={onClose}
                className="h-8 w-8 text-text-muted hover:text-text-main cursor-pointer"
                title="Close reader"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>

        {/* View Mode Tabs (Preview vs Raw vs Outline) */}
        {!isImage && (
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-border-subtle/60">
            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
              <div className="flex items-center justify-between">
                <TabsList className="h-8">
                  <TabsTrigger value="preview" className="text-xs px-3 py-1 font-semibold">
                    Preview
                  </TabsTrigger>
                  <TabsTrigger value="raw" className="text-xs px-3 py-1 font-semibold">
                    Raw Source
                  </TabsTrigger>
                  {outline.length > 0 && (
                    <TabsTrigger value="outline" className="text-xs px-3 py-1 font-semibold gap-1.5">
                      <ListTree className="h-3 w-3" />
                      <span>Outline ({outline.length})</span>
                    </TabsTrigger>
                  )}
                </TabsList>

                {activeArtifact.metadata?.summary && (
                  <span className="hidden md:inline text-[11px] text-text-muted font-normal italic truncate max-w-sm">
                    {activeArtifact.metadata.summary}
                  </span>
                )}
              </div>
            </Tabs>
          </div>
        )}
      </div>

      {/* ---------------- Reader Scrollable Body ---------------- */}
      <div className="flex-1 overflow-y-auto p-5 sm:p-6 bg-canvas/40">
        {isLoading ? (
          <div className="space-y-4 max-w-3xl mx-auto py-6">
            <Skeleton className="h-8 w-3/4 rounded-lg" />
            <Skeleton className="h-4 w-full rounded" />
            <Skeleton className="h-4 w-5/6 rounded" />
            <Skeleton className="h-32 w-full rounded-xl" />
            <Skeleton className="h-4 w-2/3 rounded" />
          </div>
        ) : isImage ? (
          /* Image Artifact Viewer */
          <div className="h-full flex flex-col items-center justify-center p-6 text-center">
            <div className="p-3 bg-card rounded-2xl border border-border-subtle shadow-md max-w-full overflow-hidden">
              <img
                src={getArtifactRawUrl(activeArtifact.conversation_id, activeArtifact.relative_path)}
                alt={activeArtifact.name}
                className="max-h-[70vh] max-w-full object-contain rounded-lg"
              />
            </div>
            <p className="text-xs text-text-muted font-mono mt-3">
              {activeArtifact.name} ({formatFileSize(activeArtifact.size)})
            </p>
          </div>
        ) : activeTab === 'outline' ? (
          /* Table of Contents Outline */
          <div className="max-w-2xl mx-auto py-2">
            <h3 className="text-xs font-bold text-text-muted uppercase tracking-wider mb-4 flex items-center gap-2">
              <ListTree className="h-4 w-4 text-accent-blue" />
              <span>Table of Contents</span>
            </h3>
            <div className="space-y-1.5 border-l-2 border-border-subtle pl-4">
              {outline.map((item, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setActiveTab('preview');
                    setTimeout(() => scrollToSection(item.id), 100);
                  }}
                  className={cn(
                    'block text-left text-xs transition-colors hover:text-accent-blue hover:underline cursor-pointer py-1 truncate w-full',
                    item.level === 1 && 'font-bold text-text-main text-sm',
                    item.level === 2 && 'font-semibold text-text-main pl-3',
                    item.level >= 3 && 'font-normal text-text-muted pl-6'
                  )}
                >
                  {item.text}
                </button>
              ))}
            </div>
          </div>
        ) : activeTab === 'raw' || !isMarkdown ? (
          /* Raw / Source Code Viewer */
          <div className="max-w-4xl mx-auto">
            <ReaderCodeBlock className={`language-${activeArtifact.extension || (isSkill ? 'markdown' : 'text')}`}>
              {rawContent || '/* Empty file */'}
            </ReaderCodeBlock>
          </div>
        ) : (
          /* Rendered Markdown Reader */
          <div className="max-w-3xl mx-auto prose prose-sm max-w-none text-text-main leading-relaxed">
            <ReactMarkdown
              remarkPlugins={REMARK_PLUGINS}
              components={{
                code: ReaderCodeBlock,
                blockquote: ReaderBlockquote,
                h1: Heading1,
                h2: Heading2,
                h3: Heading3,
                h4: Heading4,
                table: TableRenderer,
                th: ThRenderer,
                td: TdRenderer,
                a: LinkRenderer
              }}
            >
              {rawContent || '*Empty file*'}
            </ReactMarkdown>
          </div>
        )}
      </div>
    </div>
  );
}

export default SleekMarkdownReader;
