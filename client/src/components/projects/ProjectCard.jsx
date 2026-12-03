import * as React from "react";
import { useNavigate } from "react-router-dom";
import { EntityCard } from "../ui/EntityCard.jsx";
import { useContextMenu } from "../ui/context-menu.jsx";
import { useToast } from "../ui/toast.jsx";
import {
  openDirectoryInFileManager,
  openDirectoryInTerminal,
} from "../../api/system.js";
import { formatRelativeTime } from "../../lib/formatters.js";
import { cn } from "../../lib/utils.js";
import {
  FolderGit2,
  MessageSquare,
  ArrowRight,
  Copy,
  Layers,
  FolderOpen,
  Terminal,
} from "lucide-react";

const PROJECT_PALETTE = [
  {
    accent: "blue",
    badgeClass:
      "bg-accent-blue-surface text-accent-blue border-accent-blue-border",
    titleHover: "group-hover:text-accent-blue",
    arrowHover: "group-hover:text-accent-blue",
    footerBorder: "border-t-accent-blue-border/55",
  },
  {
    accent: "purple",
    badgeClass:
      "bg-accent-purple-surface text-accent-purple border-accent-purple-border",
    titleHover: "group-hover:text-accent-purple",
    arrowHover: "group-hover:text-accent-purple",
    footerBorder: "border-t-accent-purple-border/55",
  },
  {
    accent: "green",
    badgeClass:
      "bg-presence-active-surface text-presence-active border-presence-active-border",
    titleHover: "group-hover:text-presence-active",
    arrowHover: "group-hover:text-presence-active",
    footerBorder: "border-t-presence-active-border/60",
  },
  {
    accent: "amber",
    badgeClass:
      "bg-presence-warning-surface text-presence-warning border-presence-warning-border",
    titleHover: "group-hover:text-presence-warning",
    arrowHover: "group-hover:text-presence-warning",
    footerBorder: "border-t-presence-warning-border/60",
  },
];

function getProjectTheme(name = "") {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return PROJECT_PALETTE[hash % PROJECT_PALETTE.length];
}

/**
 * Compact ProjectCard built on top of the standardized EntityCard primitive.
 */
export const ProjectCard = React.memo(function ProjectCard({
  project,
  onSelectProject,
  onCopyPath,
}) {
  const navigate = useNavigate();
  const { openContextMenu } = useContextMenu();
  const { showSuccess, showError } = useToast();
  if (!project) return null;

  const conversationCount = project.conversation_count || 0;
  const relativeTime = formatRelativeTime(project.last_activity);
  const theme = getProjectTheme(project.name);

  const pathSubtitle = project.workspace_path ? (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        if (onCopyPath) onCopyPath(project.workspace_path, e);
      }}
      title="Click to copy workspace path"
      className="text-[11px] text-text-muted hover:text-accent-blue cursor-pointer truncate font-mono inline-flex items-center gap-1 max-w-full text-left transition-colors group/loc"
    >
      <span className="truncate">{project.workspace_path}</span>
      <Copy className="h-2.5 w-2.5 opacity-0 group-hover/loc:opacity-100 group-hover:opacity-60 shrink-0 transition-opacity" />
    </button>
  ) : (
    "Global Workspace"
  );

  const handleContextMenu = (e) => {
    openContextMenu(
      e,
      [
        onSelectProject && {
          id: "proj-open-convs",
          label: "View Project Conversations",
          icon: MessageSquare,
          variant: "accent",
          onSelect: () => onSelectProject(project.name),
        },
        {
          id: "proj-open-artifacts",
          label: "View Project Artifacts",
          icon: Layers,
          onSelect: () =>
            navigate(
              `/artifacts?project=${encodeURIComponent(project.name)}`,
            ),
        },
        { type: "separator" },
        {
          id: "proj-copy-name",
          label: "Copy Project Name",
          icon: Copy,
          onSelect: async () => {
            try {
              await navigator.clipboard?.writeText?.(project.name);
              showSuccess("Project name copied", project.name);
            } catch {
              // Ignore clipboard errors
            }
          },
        },
        project.workspace_path && {
          id: "proj-copy-path",
          label: "Copy Workspace Path",
          icon: Copy,
          onSelect: () => {
            if (onCopyPath) {
              onCopyPath(project.workspace_path, e);
            } else {
              navigator.clipboard?.writeText?.(project.workspace_path);
              showSuccess("Workspace path copied", project.workspace_path);
            }
          },
        },
        project.workspace_path && { type: "separator" },
        project.workspace_path && {
          id: "proj-open-fm",
          label: "Open in File Manager",
          icon: FolderOpen,
          onSelect: async () => {
            try {
              await openDirectoryInFileManager(project.workspace_path);
              showSuccess("File Manager Launched", project.workspace_path);
            } catch (err) {
              showError("Failed to open folder", err.message);
            }
          },
        },
        project.workspace_path && {
          id: "proj-open-term",
          label: "Open in Terminal",
          icon: Terminal,
          onSelect: async () => {
            try {
              await openDirectoryInTerminal(project.workspace_path);
              showSuccess("Terminal Launched", project.workspace_path);
            } catch (err) {
              showError("Failed to launch terminal", err.message);
            }
          },
        },
      ],
      { label: "Project actions" },
    );
  };

  return (
    <EntityCard
      accent={theme.accent}
      onClick={() => onSelectProject(project.name)}
      onContextMenu={handleContextMenu}
    >
      <EntityCard.Header
        icon={FolderGit2}
        iconClassName={theme.badgeClass}
        title={project.name}
        titleHoverClassName={theme.titleHover}
        subtitle={pathSubtitle}
        badges={
          <div
            className={cn(
              "inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold font-mono shrink-0",
              theme.badgeClass,
            )}
            title={`${conversationCount} total conversations`}
          >
            <MessageSquare className="h-3 w-3" />
            <span>{conversationCount}</span>
          </div>
        }
      />

      <EntityCard.Footer
        className={theme.footerBorder}
        metaItems={[
          project.last_activity
            ? `Active ${relativeTime}`
            : "No recent activity",
        ]}
        actions={
          <ArrowRight
            className={cn(
              "h-3.5 w-3.5 text-text-muted group-hover:translate-x-0.5 transition-all",
              theme.arrowHover,
            )}
          />
        }
      />
    </EntityCard>
  );
});

export default ProjectCard;
