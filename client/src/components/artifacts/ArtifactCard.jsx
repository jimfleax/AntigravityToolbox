import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { EntityCard } from "../ui/EntityCard.jsx";
import { Badge } from "../ui/badge.jsx";
import { Button } from "../ui/button.jsx";
import { useContextMenu } from "../ui/context-menu.jsx";
import { useToast } from "../ui/toast.jsx";
import { getArtifactRawUrl } from "../../api/artifacts.js";
import { formatRelativeTime } from "../../lib/formatters.js";
import { cn } from "../../lib/utils.js";
import { MarkdownIcon } from "../ui/MarkdownIcon.jsx";
import {
  Code2,
  ClipboardList,
  Terminal,
  Image as ImageIcon,
  Copy,
  CloudUpload,
  ExternalLink,
  MessageSquare,
  FolderGit2,
  Download,
  Eye,
} from "lucide-react";

const CATEGORY_CONFIG = {
  plan: {
    label: "Plan",
    accent: "purple",
    titleHover: "group-hover:text-accent-purple",
    footerBorder: "border-t-accent-purple-border/55",
    icon: ClipboardList,
    bg: "bg-accent-purple-surface",
    text: "text-accent-purple",
    border: "border-accent-purple-border",
  },
  code: {
    label: "Code",
    accent: "green",
    titleHover: "group-hover:text-presence-active",
    footerBorder: "border-t-presence-active-border/60",
    icon: Code2,
    bg: "bg-presence-active-surface",
    text: "text-presence-active",
    border: "border-presence-active-border",
  },
  image: {
    label: "Image",
    accent: "red",
    titleHover: "group-hover:text-presence-destructive",
    footerBorder: "border-t-presence-destructive-border/55",
    icon: ImageIcon,
    bg: "bg-presence-destructive-surface",
    text: "text-presence-destructive",
    border: "border-presence-destructive-border",
  },
  scratch: {
    label: "Scratch",
    accent: "amber",
    titleHover: "group-hover:text-presence-warning",
    footerBorder: "border-t-presence-warning-border/60",
    icon: Terminal,
    bg: "bg-presence-warning-surface",
    text: "text-presence-warning",
    border: "border-presence-warning-border",
  },
  document: {
    label: "MD",
    accent: "blue",
    titleHover: "group-hover:text-accent-blue",
    footerBorder: "border-t-accent-blue-border/55",
    icon: MarkdownIcon,
    bg: "bg-accent-blue-surface",
    text: "text-accent-blue",
    border: "border-accent-blue-border",
  },
};

/**
 * Compact ArtifactCard built on top of EntityCard.
 */
export const ArtifactCard = React.memo(function ArtifactCard({
  artifact,
  isSelected = false,
  onSelect,
  onCopyPath,
  onBackup,
  onFilterProject,
  onFilterConversation,
  _onFilterConversation,
}) {
  const navigate = useNavigate();
  const { openContextMenu } = useContextMenu();
  const { showSuccess } = useToast();
  if (!artifact) return null;
  const filterConversationHandler =
    onFilterConversation || _onFilterConversation;

  const categoryConfig =
    CATEGORY_CONFIG[artifact.category] || CATEGORY_CONFIG.document;
  const isMd = artifact.extension === "md" || artifact.name?.endsWith(".md");
  const CategoryIcon =
    isMd && artifact.category !== "plan" ? MarkdownIcon : categoryConfig.icon;
  const metadata = artifact.metadata || {};

  const hasValidProject = Boolean(
    artifact.project_name && artifact.project_name !== "Unknown",
  );
  const projectLabel = artifact.project_name || "Global";

  const metaItems = [
    hasValidProject && onFilterProject ? (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onFilterProject(artifact.project_name);
        }}
        className="truncate max-w-[100px] sm:max-w-[120px] hover:text-accent-blue hover:underline cursor-pointer text-left"
        title={`Filter by project: ${artifact.project_name}`}
      >
        {projectLabel}
      </button>
    ) : (
      <span
        className="truncate max-w-[100px] sm:max-w-[120px]"
        title={projectLabel}
      >
        {projectLabel}
      </span>
    ),
    <Link
      to={`/conversations/${artifact.conversation_id}`}
      onClick={(e) => e.stopPropagation()}
      className="truncate max-w-[110px] sm:max-w-[140px] hover:text-accent-blue hover:underline transition-colors"
      title={`Open Conversation: ${artifact.conversation_title || artifact.conversation_id}`}
    >
      {artifact.conversation_title || artifact.conversation_id?.slice(0, 8)}
    </Link>,
    <span className="shrink-0">
      {formatRelativeTime(artifact.modified_at)}
    </span>,
  ];

  const handleContextMenu = (e) => {
    const filePath = artifact.path || artifact.relative_path;
    const rawUrl =
      artifact.conversation_id && (artifact.relative_path || artifact.name)
        ? getArtifactRawUrl(
            artifact.conversation_id,
            artifact.relative_path || artifact.name,
          )
        : "";

    openContextMenu(
      e,
      [
        onSelect && {
          id: "art-preview",
          label: "Preview Artifact",
          icon: Eye,
          variant: "accent",
          onSelect: () => onSelect(artifact),
        },
        artifact.conversation_id && {
          id: "art-open-conv",
          label: "Open Source Conversation",
          icon: ExternalLink,
          onSelect: () =>
            navigate(`/conversations/${artifact.conversation_id}`),
        },
        { type: "separator" },
        hasValidProject &&
          onFilterProject && {
            id: "art-filter-proj",
            label: `Filter by Project: ${artifact.project_name}`,
            icon: FolderGit2,
            onSelect: () => onFilterProject(artifact.project_name),
          },
        filterConversationHandler &&
          artifact.conversation_id && {
            id: "art-filter-conv",
            label: "Filter by This Conversation",
            icon: MessageSquare,
            onSelect: () => filterConversationHandler(artifact.conversation_id),
          },
        { type: "separator" },
        filePath && {
          id: "art-copy-path",
          label: "Copy File Path",
          icon: Copy,
          onSelect: () => {
            if (onCopyPath) {
              onCopyPath(filePath, e);
            } else {
              navigator.clipboard?.writeText?.(filePath);
              showSuccess("Path copied", filePath);
            }
          },
        },
        artifact.name && {
          id: "art-copy-name",
          label: "Copy Filename",
          icon: Copy,
          onSelect: async () => {
            try {
              await navigator.clipboard?.writeText?.(artifact.name);
              showSuccess("Filename copied", artifact.name);
            } catch {
              // Ignore clipboard errors
            }
          },
        },
        rawUrl && {
          id: "art-download",
          label: "Download Raw File",
          icon: Download,
          onSelect: () => {
            const a = document.createElement("a");
            a.href = rawUrl;
            a.download = artifact.name || "artifact";
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
          },
        },
        onBackup && {
          id: "art-backup",
          label: "Back up to Drive",
          icon: CloudUpload,
          onSelect: () => onBackup(artifact, e),
        },
      ],
      { label: "Artifact actions" },
    );
  };

  return (
    <EntityCard
      accent={categoryConfig.accent}
      isSelected={isSelected}
      onClick={() => onSelect && onSelect(artifact)}
      onContextMenu={handleContextMenu}
    >
      <div className="space-y-1.5">
        <EntityCard.Header
          icon={CategoryIcon}
          iconClassName={cn(
            categoryConfig.bg,
            categoryConfig.text,
            categoryConfig.border,
          )}
          title={artifact.name}
          titleHoverClassName={categoryConfig.titleHover}
          badges={
            <>
              {metadata.requestFeedback && (
                <Badge
                  className="text-[10px] font-medium px-1.5 py-0 border bg-presence-warning-surface text-presence-warning border-presence-warning-border"
                  title="Feedback Required"
                >
                  Feedback
                </Badge>
              )}
              <Badge
                className={cn(
                  "text-[10px] font-medium px-1.5 py-0 border",
                  categoryConfig.bg,
                  categoryConfig.text,
                  categoryConfig.border,
                )}
              >
                {categoryConfig.label}
              </Badge>
            </>
          }
        />

        {metadata.summary && (
          <EntityCard.Body>{metadata.summary}</EntityCard.Body>
        )}
      </div>

      <EntityCard.Footer
        className={categoryConfig.footerBorder}
        metaItems={metaItems}
        actions={
          (onCopyPath || onBackup) && (
            <div className="flex items-center gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
              {onBackup && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={(e) => {
                    e.stopPropagation();
                    onBackup(artifact, e);
                  }}
                  className="h-6 w-6 text-text-muted hover:text-accent-blue cursor-pointer"
                  title="Back up to Drive"
                  aria-label="Back up to Drive"
                >
                  <CloudUpload className="h-3 w-3" />
                </Button>
              )}
              {onCopyPath && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCopyPath(artifact.path || artifact.relative_path, e);
                  }}
                  className="h-6 w-6 text-text-muted hover:text-text-main cursor-pointer"
                  title="Copy artifact path"
                  aria-label="Copy artifact path"
                >
                  <Copy className="h-3 w-3" />
                </Button>
              )}
            </div>
          )
        }
      />
    </EntityCard>
  );
});

export default ArtifactCard;
