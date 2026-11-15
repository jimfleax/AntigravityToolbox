import * as React from 'react';
import { Link } from 'react-router-dom';
import { EntityCard } from '../ui/EntityCard.jsx';
import { Badge } from '../ui/badge.jsx';
import { Button } from '../ui/button.jsx';
import { formatRelativeTime, formatFileSize } from '../../lib/formatters.js';
import { cn } from '../../lib/utils.js';
import { MarkdownIcon } from '../ui/MarkdownIcon.jsx';
import {
  Code2,
  ClipboardList,
  Terminal,
  Image as ImageIcon,
  FolderGit2,
  MessageSquare,
  Clock,
  HardDrive,
  Copy,
  BookOpen
} from 'lucide-react';

const CATEGORY_CONFIG = {
  plan: {
    label: 'Plan',
    icon: ClipboardList,
    bg: 'bg-accent-purple-surface',
    text: 'text-accent-purple',
    border: 'border-accent-purple-border'
  },
  code: {
    label: 'Code',
    icon: Code2,
    bg: 'bg-presence-active-surface',
    text: 'text-presence-active',
    border: 'border-presence-active-border'
  },
  image: {
    label: 'Image',
    icon: ImageIcon,
    bg: 'bg-presence-destructive-surface',
    text: 'text-presence-destructive',
    border: 'border-presence-destructive-border'
  },
  scratch: {
    label: 'Scratch',
    icon: Terminal,
    bg: 'bg-surface-hover',
    text: 'text-text-muted',
    border: 'border-border-subtle'
  },
  document: {
    label: 'Markdown',
    icon: MarkdownIcon,
    bg: 'bg-accent-blue-surface',
    text: 'text-accent-blue',
    border: 'border-accent-blue-border'
  }
};

/**
 * Standardized ArtifactCard built on top of EntityCard and React.memo.
 */
export const ArtifactCard = React.memo(function ArtifactCard({
  artifact,
  isSelected = false,
  onSelect,
  onCopyPath,
  onFilterProject,
  _onFilterConversation
}) {
  if (!artifact) return null;

  const categoryConfig = CATEGORY_CONFIG[artifact.category] || CATEGORY_CONFIG.document;
  const isMd = artifact.extension === 'md' || artifact.name?.endsWith('.md');
  const CategoryIcon = isMd && artifact.category !== 'plan' ? MarkdownIcon : categoryConfig.icon;
  const metadata = artifact.metadata || {};

  return (
    <EntityCard
      isSelected={isSelected}
      onClick={() => onSelect && onSelect(artifact)}
    >
      <div>
        {/* Top Header: Category Icon, Filename & Badges */}
        <EntityCard.Header
          icon={CategoryIcon}
          iconClassName={cn(categoryConfig.bg, categoryConfig.text, categoryConfig.border)}
          title={artifact.name}
          subtitle={artifact.relative_path || artifact.name}
          badges={
            <>
              <Badge variant="outline" className="text-[10px] uppercase font-mono px-1.5 py-0.5">
                .{artifact.extension || 'file'}
              </Badge>
              <Badge
                className={cn(
                  'text-[10px] capitalize font-medium px-2 py-0.5 border',
                  categoryConfig.bg,
                  categoryConfig.text,
                  categoryConfig.border
                )}
              >
                {categoryConfig.label}
              </Badge>
            </>
          }
        />

        {/* Metadata Summary / Excerpt */}
        {metadata.summary && (
          <EntityCard.Body className="bg-surface-hover/50 p-2 rounded-lg border border-border-subtle/50 font-normal">
            {metadata.summary}
          </EntityCard.Body>
        )}

        {/* Tags for UserFacing / Feedback */}
        {(metadata.userFacing || metadata.requestFeedback) && (
          <div className="flex items-center gap-1.5 my-2 flex-wrap">
            {metadata.userFacing && (
              <span className="text-[10px] font-medium text-accent-blue bg-accent-blue-surface px-1.5 py-0.5 rounded border border-accent-blue-border">
                User Facing
              </span>
            )}
            {metadata.requestFeedback && (
              <span className="text-[10px] font-medium text-presence-warning bg-presence-warning-surface px-1.5 py-0.5 rounded border border-presence-warning-border">
                Feedback Required
              </span>
            )}
          </div>
        )}
      </div>

      {/* Footer Info: Project, Conversation Link, Size, Timestamp */}
      <div className="pt-3 border-t border-border-subtle/80 space-y-2 text-xs text-text-muted mt-auto">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          {/* Project Tag */}
          <div className="flex items-center gap-1.5 min-w-0">
            <FolderGit2 className="h-3.5 w-3.5 text-text-muted shrink-0" />
            <span
              onClick={(e) => {
                if (onFilterProject && artifact.project_name && artifact.project_name !== 'Unknown') {
                  e.stopPropagation();
                  onFilterProject(artifact.project_name);
                }
              }}
              className={cn(
                'truncate font-medium',
                onFilterProject && artifact.project_name && artifact.project_name !== 'Unknown'
                  ? 'hover:text-accent-blue hover:underline cursor-pointer'
                  : 'text-text-main'
              )}
              title={`Project: ${artifact.project_name || 'Unknown'}`}
            >
              {artifact.project_name || 'Unknown Project'}
            </span>
          </div>

          {/* Size & Timestamp */}
          <div className="flex items-center gap-2 text-[11px] font-mono shrink-0">
            <span className="flex items-center gap-1">
              <HardDrive className="h-3 w-3 text-text-muted" />
              {formatFileSize(artifact.size)}
            </span>
            <span>•</span>
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3 text-text-muted" />
              {formatRelativeTime(artifact.modified_at)}
            </span>
          </div>
        </div>

        {/* Source Conversation Link */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <MessageSquare className="h-3.5 w-3.5 text-accent-blue shrink-0" />
            <Link
              to={`/conversations/${artifact.conversation_id}`}
              onClick={(e) => e.stopPropagation()}
              className="text-[11px] text-text-muted hover:text-accent-blue hover:underline transition-colors truncate font-medium"
              title={`Open Conversation: ${artifact.conversation_title}`}
            >
              {artifact.conversation_title || artifact.conversation_id?.slice(0, 8)}
            </Link>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {onCopyPath && (
              <Button
                variant="ghost"
                size="icon"
                onClick={(e) => {
                  e.stopPropagation();
                  onCopyPath(artifact.path || artifact.relative_path, e);
                }}
                className="h-7 w-7 text-text-muted hover:text-text-main cursor-pointer"
                title="Copy artifact path"
              >
                <Copy className="h-3.5 w-3.5" />
              </Button>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                if (onSelect) onSelect(artifact);
              }}
              className="h-7 px-2.5 text-[11px] gap-1 font-semibold group-hover:border-accent-blue/60 group-hover:text-accent-blue transition-colors cursor-pointer"
            >
              <BookOpen className="h-3 w-3" />
              <span>Read</span>
            </Button>
          </div>
        </div>
      </div>
    </EntityCard>
  );
});

export default ArtifactCard;