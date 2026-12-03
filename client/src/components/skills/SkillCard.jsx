import * as React from "react";
import { EntityCard } from "../ui/EntityCard.jsx";
import { Badge } from "../ui/badge.jsx";
import { Button } from "../ui/button.jsx";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "../ui/dropdown-menu.jsx";
import { useContextMenu } from "../ui/context-menu.jsx";
import { formatRelativeTime } from "../../lib/formatters.js";
import { cn } from "../../lib/utils.js";
import {
  Sparkles,
  Copy,
  Check,
  FolderOpen,
  FileCode,
  Terminal,
  MoreVertical,
  CloudUpload,
  Eye,
} from "lucide-react";

/**
 * Compact SkillCard built on top of EntityCard.
 */
export const SkillCard = React.memo(function SkillCard({
  skill,
  isSelected = false,
  onSelect,
  onOpenEditor,
  onRevealFolder,
  onCopyTrigger,
  onCopyPath,
  onBackup,
}) {
  const { openContextMenu } = useContextMenu();
  const [copiedTrigger, setCopiedTrigger] = React.useState(false);
  const [copiedPath, setCopiedPath] = React.useState(false);

  if (!skill) return null;
  const isBuiltin = skill.source === "builtin";

  const handleCopyTrigger = async (e) => {
    e?.stopPropagation?.();
    const triggerText = `/${skill.name}`;
    try {
      await navigator.clipboard.writeText(triggerText);
      setCopiedTrigger(true);
      if (onCopyTrigger) onCopyTrigger(triggerText);
      setTimeout(() => setCopiedTrigger(false), 2000);
    } catch (err) {
      console.error("Failed to copy slash command trigger", err);
    }
  };

  const handleCopyPath = async (e) => {
    e?.stopPropagation?.();
    try {
      await navigator.clipboard.writeText(skill.path);
      setCopiedPath(true);
      if (onCopyPath) onCopyPath(skill.path);
      setTimeout(() => setCopiedPath(false), 2000);
    } catch (err) {
      console.error("Failed to copy skill path", err);
    }
  };

  const handleContextMenu = (e) => {
    openContextMenu(
      e,
      [
        onSelect && {
          id: "skill-preview",
          label: "Preview Skill Documentation",
          icon: Eye,
          variant: "accent",
          onSelect: () => onSelect(skill),
        },
        onOpenEditor && {
          id: "skill-open-editor",
          label: "Open in Code Editor",
          icon: FileCode,
          onSelect: () => onOpenEditor(skill),
        },
        onRevealFolder && {
          id: "skill-reveal",
          label: "Reveal in Folder",
          icon: FolderOpen,
          onSelect: () => onRevealFolder(skill),
        },
        { type: "separator" },
        {
          id: "skill-copy-trigger",
          label: `Copy "/${skill.name}"`,
          icon: Terminal,
          onSelect: () => handleCopyTrigger(e),
        },
        {
          id: "skill-copy-path",
          label: "Copy SKILL.md Path",
          icon: Copy,
          onSelect: () => handleCopyPath(e),
        },
        onBackup && !isBuiltin && { type: "separator" },
        onBackup &&
          !isBuiltin && {
            id: "skill-backup",
            label: "Back up to Drive",
            icon: CloudUpload,
            onSelect: () => onBackup(skill),
          },
      ],
      { label: "Skill actions" },
    );
  };

  return (
    <EntityCard
      accent={isBuiltin ? "green" : "purple"}
      isSelected={isSelected}
      onClick={() => onSelect && onSelect(skill)}
      onContextMenu={handleContextMenu}
    >
      <div className="space-y-1.5">
        <EntityCard.Header
          icon={Sparkles}
          iconClassName={
            isBuiltin
              ? "bg-presence-active-surface text-presence-active border-presence-active-border"
              : "bg-accent-purple-surface text-accent-purple border-accent-purple-border"
          }
          title={skill.name}
          titleHoverClassName={
            isBuiltin
              ? "group-hover:text-presence-active"
              : "group-hover:text-accent-purple"
          }
          badges={
            <Badge
              className={cn(
                "text-[10px] font-medium px-1.5 py-0 border shrink-0",
                isBuiltin
                  ? "bg-presence-active-surface text-presence-active border-presence-active-border"
                  : "bg-accent-purple-surface text-accent-purple border-accent-purple-border",
              )}
            >
              {isBuiltin ? "Built-in" : "User"}
            </Badge>
          }
        />

        <EntityCard.Body>
          {skill.description || "No description provided for this skill."}
        </EntityCard.Body>
      </div>

      <EntityCard.Footer
        className={
          isBuiltin
            ? "border-t-presence-active-border/60"
            : "border-t-accent-purple-border/55"
        }
        metaItems={[
          skill.modified_at
            ? `Updated ${formatRelativeTime(skill.modified_at)}`
            : "Skill",
        ]}
        actions={
          <>
            <Button
              variant="ghost"
              size="icon"
              onClick={handleCopyTrigger}
              className={cn(
                "h-6 w-6 cursor-pointer transition-opacity",
                copiedTrigger
                  ? "text-presence-active opacity-100"
                  : "text-text-muted hover:text-accent-blue sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100",
              )}
              title={`Copy /${skill.name}`}
              aria-label={`Copy /${skill.name}`}
            >
              {copiedTrigger ? (
                <Check className="h-3 w-3" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={(e) => e.stopPropagation()}
                  className="h-6 w-6 text-text-muted hover:text-text-main cursor-pointer"
                  title="Skill options"
                  aria-label="Skill options"
                >
                  <MoreVertical className="h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                {onOpenEditor && (
                  <DropdownMenuItem
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenEditor(skill);
                    }}
                    className="gap-2 cursor-pointer"
                  >
                    <FileCode className="h-3.5 w-3.5 text-accent-blue" />
                    <span>Open in Code Editor</span>
                  </DropdownMenuItem>
                )}

                {onRevealFolder && (
                  <DropdownMenuItem
                    onClick={(e) => {
                      e.stopPropagation();
                      onRevealFolder(skill);
                    }}
                    className="gap-2 cursor-pointer"
                  >
                    <FolderOpen className="h-3.5 w-3.5 text-presence-active" />
                    <span>Reveal in Folder</span>
                  </DropdownMenuItem>
                )}

                <DropdownMenuSeparator />

                <DropdownMenuItem
                  onClick={handleCopyTrigger}
                  className="gap-2 cursor-pointer"
                >
                  <Terminal className="h-3.5 w-3.5 text-accent-purple" />
                  <span>Copy &ldquo;/{skill.name}&rdquo;</span>
                </DropdownMenuItem>

                <DropdownMenuItem
                  onClick={handleCopyPath}
                  className="gap-2 cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5 text-text-muted" />
                  <span>
                    {copiedPath ? "Path Copied!" : "Copy SKILL.md Path"}
                  </span>
                </DropdownMenuItem>

                {onBackup && !isBuiltin && (
                  <DropdownMenuItem
                    onClick={(e) => {
                      e.stopPropagation();
                      onBackup(skill);
                    }}
                    className="gap-2 cursor-pointer"
                  >
                    <CloudUpload className="h-3.5 w-3.5 text-accent-blue" />
                    <span>Back up to Drive</span>
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />
    </EntityCard>
  );
});

export default SkillCard;
