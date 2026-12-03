import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import {
  fetchArtifactContent,
  getArtifactRawUrl,
} from "../../api/artifacts.js";
import { fetchSkillContent } from "../../api/skills.js";
import { MarkdownIcon } from "../ui/MarkdownIcon.jsx";
import { Button } from "../ui/button.jsx";
import { Badge } from "../ui/badge.jsx";
import { Skeleton } from "../ui/skeleton.jsx";
import { Tabs, TabsList, TabsTrigger } from "../ui/tabs.jsx";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "../ui/dropdown-menu.jsx";
import { useToast } from "../ui/toast.jsx";
import { useContextMenu } from "../ui/context-menu.jsx";
import { formatFileSize, formatDate } from "../../lib/formatters.js";
import { cn } from "../../lib/utils.js";
import { ModernCodeBlock } from "../ui/ModernCodeBlock.jsx";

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
  FolderOpen,
  MoreVertical,
} from "lucide-react";

// Custom Markdown Code Block with Prism Syntax Highlighting and Copy
function ReaderCodeBlock({ inline, className, children, ...props }) {
  const match = /language-(\w+)/.exec(className || "");
  const lang = match ? match[1] : "";
  const codeString = String(children).replace(/\n$/, "");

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

  return <ModernCodeBlock code={codeString} language={lang || "text"} />;
}

// GitHub Alert Callouts: NOTE, TIP, IMPORTANT, WARNING, CAUTION
const ALERT_TYPES = {
  NOTE: {
    title: "Note",
    icon: Info,
    border: "border-l-4 border-l-google-blue border-border-subtle",
    bg: "bg-accent-blue-surface/40",
    titleColor: "text-google-blue",
  },
  TIP: {
    title: "Tip",
    icon: Lightbulb,
    border: "border-l-4 border-l-google-green border-border-subtle",
    bg: "bg-presence-active-surface/40",
    titleColor: "text-presence-active",
  },
  IMPORTANT: {
    title: "Important",
    icon: AlertCircle,
    border: "border-l-4 border-l-accent-purple border-border-subtle",
    bg: "bg-accent-purple-surface/40",
    titleColor: "text-accent-purple",
  },
  WARNING: {
    title: "Warning",
    icon: AlertTriangle,
    border: "border-l-4 border-l-google-yellow border-border-subtle",
    bg: "bg-presence-warning-surface/40",
    titleColor: "text-presence-warning",
  },
  CAUTION: {
    title: "Caution",
    icon: ShieldAlert,
    border: "border-l-4 border-l-google-red border-border-subtle",
    bg: "bg-presence-destructive-surface/40",
    titleColor: "text-google-red",
  },
};

function ReaderBlockquote({ children }) {
  const textContent = React.Children.toArray(children)
    .map((c) => (c?.props?.children ? String(c.props.children) : ""))
    .join(" ");

  const alertMatch = textContent.match(
    /\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i,
  );

  if (alertMatch) {
    const alertKey = alertMatch[1].toUpperCase();
    const config = ALERT_TYPES[alertKey] || ALERT_TYPES.NOTE;
    const AlertIcon = config.icon;

    return (
      <div
        className={cn(
          "my-4 p-3.5 rounded-r-xl border border-l-4 shadow-2xs",
          config.border,
          config.bg,
        )}
      >
        <div
          className={cn(
            "flex items-center gap-2 font-bold text-xs mb-1.5",
            config.titleColor,
          )}
        >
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
  1: "text-xl font-bold text-text-main border-b border-border-subtle pb-2 mt-6 mb-3 tracking-tight",
  2: "text-lg font-bold text-text-main border-b border-border-subtle/60 pb-1.5 mt-5 mb-2.5 tracking-tight",
  3: "text-base font-bold text-text-main mt-4 mb-2 tracking-tight",
  4: "text-sm font-bold text-text-main mt-3 mb-1.5",
  5: "text-xs font-bold text-text-main mt-2.5 mb-1",
  6: "text-xs font-semibold text-text-muted uppercase mt-2 mb-1",
};

function HeadingRenderer({ level, children, ...props }) {
  const Tag = `h${level}`;
  const text = String(children || "")
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-");

  return (
    <Tag
      id={text}
      className={HEADING_STYLES[level] || HEADING_STYLES[4]}
      {...props}
    >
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
  <th
    className="p-3 bg-surface-hover border-b border-border-subtle font-bold text-text-main"
    {...props}
  >
    {children}
  </th>
);

const TdRenderer = ({ children, ...props }) => (
  <td
    className="p-3 border-b border-border-subtle/60 text-text-main"
    {...props}
  >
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
const READER_MARKDOWN_COMPONENTS = {
  code: ReaderCodeBlock,
  blockquote: ReaderBlockquote,
  h1: Heading1,
  h2: Heading2,
  h3: Heading3,
  h4: Heading4,
  table: TableRenderer,
  th: ThRenderer,
  td: TdRenderer,
  a: LinkRenderer,
};

export const SleekMarkdownReader = React.memo(function SleekMarkdownReader({
  artifact,
  onClose,
  isExpanded = false,
  onToggleExpand,
  onOpenEditor,
  onRevealFolder,
}) {
  const navigate = useNavigate();
  const { openContextMenu } = useContextMenu();
  const { showSuccess } = useToast();
  const [activeTab, setActiveTab] = React.useState("preview");
  const [copied, setCopied] = React.useState(false);
  const [copiedPath, setCopiedPath] = React.useState(false);

  const convId = artifact?.conversation_id;
  const artifactPath = artifact?.relative_path || artifact?.name;
  const isSkill = Boolean(artifact?.source && !artifact?.conversation_id);

  // 1. Fetch live artifact content if artifact is a conversation artifact and content missing
  const { data: artifactContentData, isLoading: isArtifactLoading } = useQuery({
    queryKey: ["artifactContent", convId, artifactPath],
    queryFn: () => fetchArtifactContent(convId, artifactPath),
    enabled: Boolean(convId && artifactPath && !artifact?.content),
  });

  // 2. Fetch live skill content if artifact is a skill and content missing
  const { data: skillContentData, isLoading: isSkillLoading } = useQuery({
    queryKey: ["skillContent", artifact?.path],
    queryFn: () => fetchSkillContent(artifact.path),
    enabled: Boolean(isSkill && artifact?.path && !artifact?.content),
  });

  const isLoading = isArtifactLoading || isSkillLoading;

  const activeArtifact = React.useMemo(
    () => ({
      ...artifact,
      ...(artifactContentData || {}),
      ...(skillContentData || {}),
    }),
    [artifact, artifactContentData, skillContentData],
  );

  const rawContent = activeArtifact.content || "";
  const isImage = ["png", "jpg", "jpeg", "gif", "svg", "webp"].includes(
    activeArtifact.extension?.toLowerCase(),
  );
  const isMarkdown =
    isSkill ||
    activeArtifact.extension === "md" ||
    activeArtifact.name?.endsWith(".md") ||
    activeArtifact.category === "plan" ||
    activeArtifact.category === "document";

  // Extract outline / table of contents from markdown headings
  const outline = React.useMemo(() => {
    if (!rawContent || !isMarkdown) return [];
    const lines = rawContent.split("\n");
    const items = [];
    for (const line of lines) {
      const match = /^(#{1,3})\s+(.+)$/.exec(line);
      if (match) {
        const level = match[1].length;
        const text = match[2].trim();
        const id = text
          .toLowerCase()
          .replace(/[^\w\s-]/g, "")
          .replace(/\s+/g, "-");
        items.push({ level, text, id });
      }
    }
    return items;
  }, [rawContent, isMarkdown]);

  const handleCopyContent = async () => {
    try {
      await navigator.clipboard.writeText(rawContent);
      setCopied(true);
      showSuccess(
        "Copied to clipboard",
        `${activeArtifact.name} content copied.`,
      );
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error(err);
    }
  };

  const handleCopyPath = async () => {
    const pathToCopy = activeArtifact.path || activeArtifact.relative_path;
    if (!pathToCopy) return;
    try {
      await navigator.clipboard.writeText(pathToCopy);
      setCopiedPath(true);
      showSuccess("Path copied", pathToCopy);
      setTimeout(() => setCopiedPath(false), 2000);
    } catch (err) {
      console.error(err);
    }
  };

  const handleDownload = () => {
    const element = document.createElement("a");
    const file = new Blob([rawContent], { type: "text/plain;charset=utf-8" });
    element.href = URL.createObjectURL(file);
    element.download = activeArtifact.name
      ? activeArtifact.name.endsWith(".md")
        ? activeArtifact.name
        : `${activeArtifact.name}.md`
      : "document.md";
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
    showSuccess("Download started", activeArtifact.name);
  };

  const scrollToSection = (id) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const effectiveTab = React.useMemo(() => {
    if (isImage) return activeTab === "info" ? "info" : "preview";
    if (activeTab === "outline" && outline.length === 0) return "preview";
    return activeTab;
  }, [activeTab, isImage, outline.length]);

  if (!artifact) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-white via-white to-accent-blue-surface/40 rounded-2xl border border-accent-blue-border/85 shadow-xs">
        <div className="w-12 h-12 rounded-2xl bg-accent-blue-surface border border-accent-blue-border flex items-center justify-center text-accent-blue mb-3 shadow-2xs">
          <FileText className="h-6 w-6" />
        </div>
        <h3 className="font-bold text-sm text-text-main">No item selected</h3>
        <p className="text-xs text-text-muted mt-1 max-w-xs">
          Select an item from the list to inspect its contents, outline, and
          properties.
        </p>
      </div>
    );
  }

  const displayPath = activeArtifact.path || activeArtifact.relative_path;
  const hasMoreActions = Boolean(onOpenEditor || onRevealFolder || !isImage);
  const typeLabel = isSkill
    ? activeArtifact.source === "builtin"
      ? "Built-in"
      : "User"
    : activeArtifact.category ||
      (activeArtifact.extension ? `.${activeArtifact.extension}` : null);

  const handleReaderContextMenu = (e) => {
    openContextMenu(
      e,
      [
        {
          id: "reader-tab-sub",
          type: "submenu",
          label: "Switch Reader Tab",
          icon: FileText,
          items: [
            {
              id: "reader-tab-preview",
              label: "Preview",
              checked: effectiveTab === "preview",
              onSelect: () => setActiveTab("preview"),
            },
            !isImage && {
              id: "reader-tab-raw",
              label: "Raw Source",
              checked: effectiveTab === "raw",
              onSelect: () => setActiveTab("raw"),
            },
            !isImage &&
              outline.length > 0 && {
                id: "reader-tab-outline",
                label: `Outline (${outline.length})`,
                checked: effectiveTab === "outline",
                onSelect: () => setActiveTab("outline"),
              },
            {
              id: "reader-tab-info",
              label: "Info & Properties",
              checked: effectiveTab === "info",
              onSelect: () => setActiveTab("info"),
            },
          ],
        },
        { type: "separator" },
        !isImage &&
          rawContent && {
            id: "reader-copy-content",
            label: "Copy Content",
            icon: Copy,
            variant: "accent",
            onSelect: handleCopyContent,
          },
        displayPath && {
          id: "reader-copy-path",
          label: "Copy File Path",
          icon: Copy,
          onSelect: handleCopyPath,
        },
        activeArtifact.name && {
          id: "reader-copy-name",
          label: "Copy Filename",
          icon: Copy,
          onSelect: async () => {
            try {
              await navigator.clipboard?.writeText?.(activeArtifact.name);
              showSuccess("Filename copied", activeArtifact.name);
            } catch {
              // Ignore clipboard errors
            }
          },
        },
        (onOpenEditor || onRevealFolder || !isImage) && { type: "separator" },
        onOpenEditor && {
          id: "reader-open-editor",
          label: "Open in Code Editor",
          icon: FileCode,
          onSelect: () => onOpenEditor(activeArtifact),
        },
        onRevealFolder && {
          id: "reader-reveal-folder",
          label: "Reveal in Folder",
          icon: FolderOpen,
          onSelect: () => onRevealFolder(activeArtifact),
        },
        !isImage && {
          id: "reader-download",
          label: "Download File",
          icon: Download,
          onSelect: handleDownload,
        },
        activeArtifact.conversation_id && {
          id: "reader-open-conv",
          label: "Open Source Conversation",
          icon: ExternalLink,
          onSelect: () =>
            navigate(`/conversations/${activeArtifact.conversation_id}`),
        },
        (onToggleExpand || onClose) && { type: "separator" },
        onToggleExpand && {
          id: "reader-toggle-expand",
          label: isExpanded ? "Collapse Reader" : "Expand Reader",
          icon: isExpanded ? Minimize2 : Maximize2,
          onSelect: onToggleExpand,
        },
        onClose && {
          id: "reader-close",
          label: "Close Reader",
          icon: X,
          onSelect: onClose,
        },
      ],
      { label: "Reader menu" },
    );
  };

  return (
    <div
      onContextMenu={handleReaderContextMenu}
      className="h-full flex flex-col bg-card rounded-2xl border border-accent-blue-border/85 shadow-[0_4px_20px_-6px_rgba(66,133,244,0.16)] overflow-hidden select-text"
    >
      {/* ---------------- Compact Reader Header Bar ---------------- */}
      <div className="px-3.5 py-2.5 border-b border-accent-blue-border/75 bg-gradient-to-r from-accent-blue-surface/45 via-white to-accent-purple-surface/25 backdrop-blur-md space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <div
              className={cn(
                "w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border",
                isSkill
                  ? activeArtifact.source === "builtin"
                    ? "bg-presence-active-surface text-presence-active border-presence-active-border"
                    : "bg-accent-purple-surface text-accent-purple border-accent-purple-border"
                  : "bg-accent-blue-surface text-accent-blue border-accent-blue-border",
              )}
            >
              {isSkill ? (
                <Sparkles className="h-3.5 w-3.5" />
              ) : isImage ? (
                <ImageIcon className="h-3.5 w-3.5" />
              ) : isMarkdown ? (
                <MarkdownIcon className="h-3.5 w-3.5" />
              ) : (
                <FileCode className="h-3.5 w-3.5" />
              )}
            </div>

            <h2
              className="text-sm font-semibold text-text-main truncate"
              title={activeArtifact.name}
            >
              {activeArtifact.name}
            </h2>

            {typeLabel && (
              <Badge
                className={cn(
                  "text-[10px] capitalize font-medium px-1.5 py-0 border shrink-0",
                  isSkill
                    ? activeArtifact.source === "builtin"
                      ? "bg-presence-active-surface text-presence-active border-presence-active-border"
                      : "bg-accent-purple-surface text-accent-purple border-accent-purple-border"
                    : "bg-accent-blue-surface text-accent-blue border-accent-blue-border",
                )}
              >
                {typeLabel}
              </Badge>
            )}
          </div>

          {/* Compact Action Buttons */}
          <div className="flex items-center gap-1 shrink-0">
            {!isImage && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleCopyContent}
                className="h-7 px-2 gap-1 text-[11px] font-medium cursor-pointer"
                title="Copy content to clipboard"
                aria-label="Copy content to clipboard"
              >
                {copied ? (
                  <Check className="h-3 w-3 text-presence-active" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span className="hidden sm:inline">
                  {copied ? "Copied" : "Copy"}
                </span>
              </Button>
            )}

            {hasMoreActions && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-text-muted hover:text-text-main cursor-pointer"
                    title="More actions"
                    aria-label="More actions"
                  >
                    <MoreVertical className="h-3.5 w-3.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  {onOpenEditor && (
                    <DropdownMenuItem
                      onClick={() => onOpenEditor(activeArtifact)}
                      className="gap-2 cursor-pointer"
                    >
                      <FileCode className="h-3.5 w-3.5 text-accent-blue" />
                      <span>Open in Code Editor</span>
                    </DropdownMenuItem>
                  )}

                  {onRevealFolder && (
                    <DropdownMenuItem
                      onClick={() => onRevealFolder(activeArtifact)}
                      className="gap-2 cursor-pointer"
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-presence-active" />
                      <span>Reveal in Folder</span>
                    </DropdownMenuItem>
                  )}

                  {(onOpenEditor || onRevealFolder) && !isImage && (
                    <DropdownMenuSeparator />
                  )}

                  {!isImage && (
                    <DropdownMenuItem
                      onClick={handleDownload}
                      className="gap-2 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5 text-text-muted" />
                      <span>Download File</span>
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {onToggleExpand && (
              <Button
                variant="ghost"
                size="icon"
                onClick={onToggleExpand}
                className="h-7 w-7 text-text-muted hover:text-text-main cursor-pointer"
                title={isExpanded ? "Collapse reader" : "Expand reader"}
                aria-label={isExpanded ? "Collapse reader" : "Expand reader"}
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
                className="h-7 w-7 text-text-muted hover:text-text-main cursor-pointer"
                title="Close reader"
                aria-label="Close reader"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </div>

        {/* Compact Mode Tabs: Preview | Raw | Outline | Info */}
        <Tabs
          value={effectiveTab}
          onValueChange={setActiveTab}
          className="w-full"
        >
          <TabsList className="h-7 p-0.5 w-full sm:w-auto overflow-x-auto scrollbar-none">
            <TabsTrigger
              value="preview"
              className="text-[11px] px-2.5 py-0.5 font-medium"
            >
              Preview
            </TabsTrigger>
            {!isImage && (
              <TabsTrigger
                value="raw"
                className="text-[11px] px-2.5 py-0.5 font-medium"
              >
                Raw
              </TabsTrigger>
            )}
            {!isImage && outline.length > 0 && (
              <TabsTrigger
                value="outline"
                className="text-[11px] px-2.5 py-0.5 font-medium gap-1"
              >
                <ListTree className="h-3 w-3" />
                <span>Outline ({outline.length})</span>
              </TabsTrigger>
            )}
            <TabsTrigger
              value="info"
              className="text-[11px] px-2.5 py-0.5 font-medium gap-1"
            >
              <Info className="h-3 w-3" />
              <span>Info</span>
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* ---------------- Reader Scrollable Body ---------------- */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-gradient-to-b from-accent-blue-surface/10 to-white">
        {isLoading ? (
          <div className="space-y-4 max-w-3xl mx-auto py-6">
            <Skeleton className="h-8 w-3/4 rounded-lg" />
            <Skeleton className="h-4 w-full rounded" />
            <Skeleton className="h-4 w-5/6 rounded" />
            <Skeleton className="h-32 w-full rounded-xl" />
            <Skeleton className="h-4 w-2/3 rounded" />
          </div>
        ) : effectiveTab === "info" ? (
          /* Dedicated Properties / Info View */
          <div className="max-w-2xl mx-auto space-y-5 py-1 text-xs">
            {activeArtifact.metadata?.summary && (
              <section className="space-y-1.5">
                <h3 className="text-[10px] font-bold uppercase tracking-wider text-accent-blue">
                  Summary
                </h3>
                <p className="text-xs text-text-main leading-relaxed bg-gradient-to-br from-white to-accent-blue-surface/30 p-3 rounded-xl border border-accent-blue-border/80">
                  {activeArtifact.metadata.summary}
                </p>
              </section>
            )}

            {(activeArtifact.project_name ||
              activeArtifact.conversation_id ||
              activeArtifact.source ||
              activeArtifact.metadata?.userFacing ||
              activeArtifact.metadata?.requestFeedback) && (
              <section className="space-y-1.5">
                <h3 className="text-[10px] font-bold uppercase tracking-wider text-accent-purple">
                  Origin
                </h3>
                <div className="bg-gradient-to-br from-white to-accent-purple-surface/25 rounded-xl border border-accent-purple-border/80 divide-y divide-accent-purple-border/50">
                  {activeArtifact.project_name && (
                    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <span className="text-text-muted flex items-center gap-1.5 shrink-0">
                        <FolderGit2 className="h-3.5 w-3.5" />
                        <span>Project</span>
                      </span>
                      <span className="font-medium text-text-main truncate">
                        {activeArtifact.project_name}
                      </span>
                    </div>
                  )}

                  {activeArtifact.conversation_id && (
                    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <span className="text-text-muted flex items-center gap-1.5 shrink-0">
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>Conversation</span>
                      </span>
                      <Link
                        to={`/conversations/${activeArtifact.conversation_id}`}
                        className="text-accent-blue hover:underline font-medium truncate flex items-center gap-1"
                        title={`Open Conversation: ${activeArtifact.conversation_title || activeArtifact.conversation_id}`}
                      >
                        <span className="truncate">
                          {activeArtifact.conversation_title ||
                            activeArtifact.conversation_id.slice(0, 8)}
                        </span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </Link>
                    </div>
                  )}

                  {activeArtifact.source && (
                    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <span className="text-text-muted flex items-center gap-1.5 shrink-0">
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>Source</span>
                      </span>
                      <Badge
                        className={cn(
                          "text-[10px] capitalize font-medium px-2 py-0 border",
                          activeArtifact.source === "builtin"
                            ? "bg-presence-active-surface text-presence-active border-presence-active-border"
                            : "bg-accent-purple-surface text-accent-purple border-accent-purple-border",
                        )}
                      >
                        {activeArtifact.source === "builtin"
                          ? "Built-in"
                          : "User"}
                      </Badge>
                    </div>
                  )}

                  {(activeArtifact.metadata?.userFacing ||
                    activeArtifact.metadata?.requestFeedback) && (
                    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <span className="text-text-muted shrink-0">Flags</span>
                      <div className="flex items-center gap-1.5 flex-wrap justify-end">
                        {activeArtifact.metadata.userFacing && (
                          <Badge className="text-[10px] font-medium px-1.5 py-0 bg-accent-blue-surface text-accent-blue border border-accent-blue-border">
                            User Facing
                          </Badge>
                        )}
                        {activeArtifact.metadata.requestFeedback && (
                          <Badge className="text-[10px] font-medium px-1.5 py-0 bg-presence-warning-surface text-presence-warning border border-presence-warning-border">
                            Feedback Required
                          </Badge>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            )}

            <section className="space-y-1.5">
              <h3 className="text-[10px] font-bold uppercase tracking-wider text-accent-blue">
                File Details
              </h3>
              <div className="bg-gradient-to-br from-white to-accent-blue-surface/25 rounded-xl border border-accent-blue-border/80 divide-y divide-accent-blue-border/50">
                {displayPath && (
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <span className="text-text-muted flex items-center gap-1.5 shrink-0">
                      <FileCode className="h-3.5 w-3.5" />
                      <span>Path</span>
                    </span>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="font-mono text-[11px] text-text-main truncate"
                        title={displayPath}
                      >
                        {displayPath}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={handleCopyPath}
                        className="h-6 w-6 shrink-0 text-text-muted hover:text-text-main cursor-pointer"
                        title="Copy path"
                        aria-label="Copy path"
                      >
                        {copiedPath ? (
                          <Check className="h-3 w-3 text-presence-active" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </Button>
                    </div>
                  </div>
                )}

                {(activeArtifact.category || activeArtifact.extension) && (
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <span className="text-text-muted shrink-0">Type</span>
                    <span className="font-mono text-[11px] text-text-main capitalize">
                      {[
                        activeArtifact.category,
                        activeArtifact.extension
                          ? `.${activeArtifact.extension}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" • ")}
                    </span>
                  </div>
                )}

                {activeArtifact.size !== undefined && (
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <span className="text-text-muted flex items-center gap-1.5 shrink-0">
                      <HardDrive className="h-3.5 w-3.5" />
                      <span>Size</span>
                    </span>
                    <span className="font-mono text-[11px] text-text-main">
                      {formatFileSize(activeArtifact.size)}
                    </span>
                  </div>
                )}

                {activeArtifact.modified_at && (
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <span className="text-text-muted flex items-center gap-1.5 shrink-0">
                      <Clock className="h-3.5 w-3.5" />
                      <span>Modified</span>
                    </span>
                    <span className="text-[11px] text-text-main">
                      {formatDate(activeArtifact.modified_at)}
                    </span>
                  </div>
                )}
              </div>
            </section>
          </div>
        ) : isImage ? (
          /* Image Artifact Viewer */
          <div className="h-full flex flex-col items-center justify-center p-6 text-center">
            <div className="p-3 bg-white rounded-2xl border border-accent-blue-border shadow-md max-w-full overflow-hidden">
              <img
                src={getArtifactRawUrl(
                  activeArtifact.conversation_id,
                  activeArtifact.relative_path,
                )}
                alt={activeArtifact.name}
                className="max-h-[70vh] max-w-full object-contain rounded-lg"
              />
            </div>
          </div>
        ) : effectiveTab === "outline" ? (
          /* Table of Contents Outline */
          <div className="max-w-2xl mx-auto py-2">
            <h3 className="text-xs font-bold text-accent-blue uppercase tracking-wider mb-4 flex items-center gap-2">
              <ListTree className="h-4 w-4 text-accent-blue" />
              <span>Table of Contents</span>
            </h3>
            <div className="space-y-1.5 border-l-2 border-accent-blue-border pl-4">
              {outline.map((item, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setActiveTab("preview");
                    setTimeout(() => scrollToSection(item.id), 100);
                  }}
                  onContextMenu={(e) =>
                    openContextMenu(
                      e,
                      [
                        {
                          id: `outline-jump-${idx}`,
                          label: "Jump to Section",
                          icon: ListTree,
                          variant: "accent",
                          onSelect: () => {
                            setActiveTab("preview");
                            setTimeout(() => scrollToSection(item.id), 100);
                          },
                        },
                        {
                          id: `outline-copy-${idx}`,
                          label: "Copy Heading Text",
                          icon: Copy,
                          onSelect: async () => {
                            try {
                              await navigator.clipboard?.writeText?.(item.text);
                              showSuccess("Heading copied", item.text);
                            } catch {
                              // Ignore clipboard errors
                            }
                          },
                        },
                      ],
                      { label: "Outline item menu" },
                    )
                  }
                  className={cn(
                    "block text-left text-xs transition-colors hover:text-accent-blue hover:underline cursor-pointer py-1 truncate w-full",
                    item.level === 1 && "font-bold text-text-main text-sm",
                    item.level === 2 && "font-semibold text-text-main pl-3",
                    item.level >= 3 && "font-normal text-text-muted pl-6",
                  )}
                >
                  {item.text}
                </button>
              ))}
            </div>
          </div>
        ) : effectiveTab === "raw" || !isMarkdown ? (
          /* Raw / Source Code Viewer */
          <div className="max-w-4xl mx-auto">
            <ReaderCodeBlock
              className={`language-${activeArtifact.extension || (isSkill ? "markdown" : "text")}`}
            >
              {rawContent || "/* Empty file */"}
            </ReaderCodeBlock>
          </div>
        ) : (
          /* Rendered Markdown Reader */
          <div className="max-w-3xl mx-auto prose prose-sm max-w-none text-text-main leading-relaxed">
            <ReactMarkdown
              remarkPlugins={REMARK_PLUGINS}
              components={READER_MARKDOWN_COMPONENTS}
            >
              {rawContent || "*Empty file*"}
            </ReactMarkdown>
          </div>
        )}
      </div>
    </div>
  );
});

export default SleekMarkdownReader;
