import * as React from "react";
import { Card } from "../ui/card.jsx";
import { Button } from "../ui/button.jsx";
import { useContextMenu } from "../ui/context-menu.jsx";
import { getExportUrl } from "../../api/operations.js";
import { formatRelativeTime } from "../../lib/formatters.js";
import {
  FolderGit2,
  GitBranch,
  Copy,
  Terminal,
  Play,
  Trash2,
  ArrowRight,
  CloudUpload,
  ExternalLink,
  Download,
  FileText,
  Layers,
} from "lucide-react";
import { cn } from "../../lib/utils.js";

const CONVERSATION_ACCENTS = {
  active: {
    card: "border-presence-active-border border-l-4 border-l-google-green bg-card hover:border-google-green/70 hover:shadow-md",
    prompt: "bg-surface-hover/70 border-border-subtle/80",
    titleHover: "group-hover:text-presence-active",
    divider: "border-presence-active-border/60",
  },
  subagent: {
    card: "border-accent-purple-border border-l-4 border-l-accent-purple bg-card hover:border-accent-purple/70 hover:shadow-md",
    prompt: "bg-surface-hover/70 border-border-subtle/80",
    titleHover: "group-hover:text-accent-purple",
    divider: "border-accent-purple-border/60",
  },
  ide: {
    card: "border-border-subtle bg-card hover:border-google-blue/60 hover:shadow-md",
    prompt: "bg-surface-hover/70 border-border-subtle/80",
    titleHover: "group-hover:text-accent-blue",
    divider: "border-border-subtle",
  },
  cli: {
    card: "border-border-subtle bg-card hover:border-accent-blue/60 hover:shadow-md",
    prompt: "bg-surface-hover/70 border-border-subtle/80",
    titleHover: "group-hover:text-accent-blue",
    divider: "border-border-subtle",
  },
};

/**
 * Standardized ConversationCard component used across HomePage and ConversationsPage.
 * Eliminates ~130 lines of duplicate JSX and styles.
 */
export const ConversationCard = React.memo(function ConversationCard({
  conversation,
  onClick,
  onCopyId,
  onCopyResume,
  onLaunchTerminal,
  onFilterProject,
  onDelete,
  onBackup,
  launching = false,
  showOpenArrow = true,
  className,
}) {
  const { openContextMenu } = useContextMenu();
  if (!conversation) return null;

  const isLocked = Boolean(
    conversation.has_presence_lock || conversation.is_locked,
  );
  const stepCount = conversation.step_count || 0;
  const projectName = conversation.project_name || "Global";
  const timeAgo = formatRelativeTime(conversation.last_modified_time);
  const hasSubagents = conversation.subagent_count > 0;
  const accentTheme = isLocked
    ? CONVERSATION_ACCENTS.active
    : conversation.parent_id
      ? CONVERSATION_ACCENTS.subagent
      : conversation.source === "ide"
        ? CONVERSATION_ACCENTS.ide
        : CONVERSATION_ACCENTS.cli;

  const handleCardClick = () => {
    onClick?.(conversation);
  };

  const triggerDownload = (url, filename) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleCardContextMenu = (e) => {
    const convId = conversation.conversation_id;
    const mdUrl =
      conversation.operations?.export_urls?.markdown ||
      getExportUrl(convId, "markdown");
    const jsonUrl =
      conversation.operations?.export_urls?.json ||
      getExportUrl(convId, "json");

    openContextMenu(
      e,
      [
        onClick && {
          id: "conv-open",
          label: "Open Transcript",
          icon: ExternalLink,
          variant: "accent",
          onSelect: () => onClick(conversation),
        },
        onLaunchTerminal && {
          id: "conv-launch",
          label: launching ? "Launching..." : "Resume in Terminal",
          icon: Play,
          disabled: launching,
          onSelect: () => onLaunchTerminal(convId, e),
        },
        { type: "separator" },
        onCopyId && {
          id: "conv-copy-id",
          label: "Copy Conversation ID",
          icon: Copy,
          onSelect: () => onCopyId(convId, e),
        },
        onCopyResume && {
          id: "conv-copy-resume",
          label: "Copy CLI Resume Command",
          icon: Terminal,
          onSelect: () => onCopyResume(convId, e),
        },
        onFilterProject &&
          conversation.project_name && {
            id: "conv-filter-project",
            label: `Filter by Project: ${conversation.project_name}`,
            icon: FolderGit2,
            onSelect: () => onFilterProject(conversation.project_name),
          },
        { type: "separator" },
        {
          id: "conv-export-sub",
          type: "submenu",
          label: "Export Transcript",
          icon: Download,
          items: [
            {
              id: "conv-export-md",
              label: "Download Markdown (.md)",
              icon: FileText,
              onSelect: () => triggerDownload(mdUrl, `${convId}.md`),
            },
            {
              id: "conv-export-json",
              label: "Download JSON (.json)",
              icon: Layers,
              onSelect: () => triggerDownload(jsonUrl, `${convId}.json`),
            },
          ],
        },
        onBackup && {
          id: "conv-backup",
          label: "Back up to Drive",
          icon: CloudUpload,
          onSelect: () => onBackup(conversation, e),
        },
        onDelete && { type: "separator" },
        onDelete && {
          id: "conv-delete",
          label: "Delete Session",
          icon: Trash2,
          variant: "destructive",
          onSelect: () => onDelete(conversation, e),
        },
      ],
      { label: "Conversation actions" },
    );
  };

  return (
    <Card
      accent="none"
      onClick={handleCardClick}
      onContextMenu={handleCardContextMenu}
      className={cn(
        "p-5 transition-all cursor-pointer group border select-none focus-within:ring-2 focus-within:ring-accent-blue/35",
        accentTheme.card,
        className,
      )}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {/* Header with Title and Relevant Status Badges */}
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleCardClick();
              }}
              className="text-left min-w-0 max-w-full rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue cursor-pointer"
            >
              <h3
                className={cn(
                  "text-base font-semibold text-text-main transition-colors truncate",
                  accentTheme.titleHover,
                )}
              >
                {conversation.title || "Untitled Session"}
              </h3>
            </button>

            {isLocked && (
              <span className="flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-md bg-presence-active-surface text-presence-active border border-presence-active-border">
                <span className="h-1.5 w-1.5 rounded-full bg-presence-active inline-block"></span>
                Active
              </span>
            )}

            {conversation.parent_id && (
              <span className="flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-accent-purple-surface text-accent-purple border border-accent-purple-border">
                <GitBranch className="h-3 w-3" />
                Subagent
              </span>
            )}
          </div>

          {/* First user prompt preview */}
          {conversation.first_user_prompt && (
            <p
              className={cn(
                "text-xs text-text-main line-clamp-2 my-2 italic p-2.5 rounded-lg border",
                accentTheme.prompt,
              )}
            >
              "{conversation.first_user_prompt}"
            </p>
          )}

          {/* Clean Metadata Row */}
          <div className="flex items-center gap-2.5 text-xs text-text-muted mt-2 flex-wrap font-medium">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-accent-blue-surface text-accent-blue border border-accent-blue-border text-xs font-semibold">
              <FolderGit2 className="h-3.5 w-3.5 shrink-0" />
              <span>{projectName}</span>
            </span>
            <span>•</span>
            <span>
              {stepCount} {stepCount === 1 ? "turn" : "turns"}
            </span>
            <span>•</span>
            <span className="uppercase px-1.5 py-0.5 rounded text-[10px] font-bold bg-accent-purple-surface/70 text-accent-purple border border-accent-purple-border">
              {conversation.source === "ide" ? "IDE" : "CLI"}
            </span>
            <span>•</span>
            <span className="font-mono">
              ID: {conversation.conversation_id.slice(0, 8)}...
            </span>
            <span>•</span>
            <span>{timeAgo}</span>
            {hasSubagents && (
              <>
                <span>•</span>
                <span className="text-accent-purple flex items-center gap-1 font-semibold">
                  <GitBranch className="h-3.5 w-3.5" />
                  {conversation.subagent_count}{" "}
                  {conversation.subagent_count === 1 ? "subagent" : "subagents"}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Actions Column */}
        <div
          className={cn(
            "flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0",
            accentTheme.divider,
          )}
        >
          <div className="flex items-center gap-1">
            {onCopyId && (
              <Button
                variant="ghost"
                size="icon"
                onClick={(e) => {
                  e.stopPropagation();
                  onCopyId(conversation.conversation_id, e);
                }}
                title="Copy Conversation ID"
                aria-label="Copy Conversation ID"
                className="h-8 w-8 text-text-muted hover:text-text-main"
              >
                <Copy className="h-3.5 w-3.5" />
              </Button>
            )}

            {onCopyResume && (
              <Button
                variant="ghost"
                size="icon"
                onClick={(e) => {
                  e.stopPropagation();
                  onCopyResume(conversation.conversation_id, e);
                }}
                title="Copy Resume Command"
                aria-label="Copy Resume Command"
                className="h-8 w-8 text-text-muted hover:text-accent-blue"
              >
                <Terminal className="h-3.5 w-3.5" />
              </Button>
            )}

            {onLaunchTerminal && (
              <Button
                variant="ghost"
                size="icon"
                onClick={(e) => {
                  e.stopPropagation();
                  onLaunchTerminal(conversation.conversation_id, e);
                }}
                title="Launch in Terminal"
                aria-label="Launch in Terminal"
                disabled={launching}
                className="h-8 w-8 text-text-muted hover:text-presence-active"
              >
                <Play className="h-3.5 w-3.5" />
              </Button>
            )}

            {onBackup && (
              <Button
                variant="ghost"
                size="icon"
                onClick={(e) => {
                  e.stopPropagation();
                  onBackup(conversation, e);
                }}
                title="Back up to Drive"
                aria-label="Back up to Drive"
                className="h-8 w-8 text-text-muted hover:text-accent-blue"
              >
                <CloudUpload className="h-3.5 w-3.5" />
              </Button>
            )}

            {onDelete && (
              <Button
                variant="ghost"
                size="icon"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(conversation, e);
                }}
                title="Delete Session"
                aria-label="Delete Session"
                className="h-8 w-8 text-text-muted hover:text-presence-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>

          {showOpenArrow && (
            <div className="hidden sm:flex items-center gap-1 text-xs text-accent-blue font-medium group-hover:translate-x-0.5 transition-transform">
              <span>View Session</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </div>
          )}
        </div>
      </div>
    </Card>
  );
});

export default ConversationCard;
