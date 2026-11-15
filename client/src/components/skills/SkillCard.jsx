import * as React from 'react';
import { EntityCard } from '../ui/EntityCard.jsx';
import { Badge } from '../ui/badge.jsx';
import { Button } from '../ui/button.jsx';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator
} from '../ui/dropdown-menu.jsx';
import { formatRelativeTime, formatFileSize } from '../../lib/formatters.js';
import { cn } from '../../lib/utils.js';
import {
  Sparkles,
  Copy,
  Check,
  FolderOpen,
  FileCode,
  Terminal,
  MoreVertical,
  BookOpen
} from 'lucide-react';

export const SkillCard = React.memo(function SkillCard({
  skill,
  isSelected = false,
  onSelect,
  onOpenEditor,
  onRevealFolder,
  onCopyTrigger,
  onCopyPath
}) {
  const [copiedTrigger, setCopiedTrigger] = React.useState(false);
  const [copiedPath, setCopiedPath] = React.useState(false);

  if (!skill) return null;
  const isBuiltin = skill.source === 'builtin';

  const handleCopyTrigger = async (e) => {
    e.stopPropagation();
    const triggerText = `/${skill.name}`;
    try {
      await navigator.clipboard.writeText(triggerText);
      setCopiedTrigger(true);
      if (onCopyTrigger) onCopyTrigger(triggerText);
      setTimeout(() => setCopiedTrigger(false), 2000);
    } catch (err) {
      console.error('Failed to copy slash command trigger', err);
    }
  };

  const handleCopyPath = async (e) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(skill.path);
      setCopiedPath(true);
      if (onCopyPath) onCopyPath(skill.path);
      setTimeout(() => setCopiedPath(false), 2000);
    } catch (err) {
      console.error('Failed to copy skill path', err);
    }
  };

  return (
    <EntityCard
      isSelected={isSelected}
      onClick={() => onSelect && onSelect(skill)}
    >
      <div className="space-y-3">
        {/* Header: Sparkles Icon, Name, and Source Badge */}
        <EntityCard.Header
          icon={Sparkles}
          iconClassName={
            isBuiltin
              ? 'bg-presence-active-surface text-presence-active border-presence-active-border'
              : 'bg-accent-purple-surface text-accent-purple border-accent-purple-border'
          }
          title={skill.name}
          subtitle={skill.directory ? skill.directory.split('/').slice(-2).join('/') : skill.name}
          badges={
            <Badge
              className={cn(
                'text-[10px] capitalize font-medium px-2 py-0.5 border shrink-0',
                isBuiltin
                  ? 'bg-presence-active-surface text-presence-active border-presence-active-border'
                  : 'bg-accent-purple-surface text-accent-purple border-accent-purple-border'
              )}
            >
              {isBuiltin ? 'Built-in' : 'User'}
            </Badge>
          }
        />

        {/* Copy Trigger Chip: Clickable pill showing /command */}
        <div>
          <button
            type="button"
            onClick={handleCopyTrigger}
            title={`Click to copy /${skill.name}`}
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono transition-all border cursor-pointer select-none',
              copiedTrigger
                ? 'bg-presence-active-surface text-presence-active border-presence-active-border font-semibold'
                : 'bg-surface-hover/80 text-accent-blue border-border-subtle hover:bg-accent-blue-surface hover:border-accent-blue/40'
            )}
          >
            <Terminal className="h-3 w-3 shrink-0" />
            <span>/{skill.name}</span>
            {copiedTrigger ? (
              <Check className="h-3 w-3 text-presence-active ml-0.5" />
            ) : (
              <Copy className="h-3 w-3 text-text-muted opacity-60 group-hover:opacity-100 ml-0.5" />
            )}
          </button>
        </div>

        {/* Body: Description */}
        <EntityCard.Body>
          {skill.description || 'No description provided for this skill.'}
        </EntityCard.Body>
      </div>

      {/* Footer: Metadata & Actions */}
      <EntityCard.Footer
        metaItems={[
          skill.size !== undefined ? formatFileSize(skill.size) : null,
          skill.modified_at ? formatRelativeTime(skill.modified_at) : null
        ].filter(Boolean)}
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                if (onSelect) onSelect(skill);
              }}
              className="h-7 px-2.5 text-[11px] gap-1 font-semibold group-hover:border-accent-blue/60 group-hover:text-accent-blue transition-colors cursor-pointer"
            >
              <BookOpen className="h-3 w-3" />
              <span>Read</span>
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={(e) => e.stopPropagation()}
                  className="h-7 w-7 text-text-muted hover:text-text-main cursor-pointer"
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
                  <span>{copiedPath ? 'Path Copied!' : 'Copy SKILL.md Path'}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />
    </EntityCard>
  );
});

export default SkillCard;
