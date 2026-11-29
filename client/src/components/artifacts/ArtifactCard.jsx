import * as React from 'react';
import { Link } from 'react-router-dom';
import { EntityCard } from '../ui/EntityCard.jsx';
import { Badge } from '../ui/badge.jsx';
import { Button } from '../ui/button.jsx';
import { formatRelativeTime } from '../../lib/formatters.js';
import { cn } from '../../lib/utils.js';
import { MarkdownIcon } from '../ui/MarkdownIcon.jsx';
import {
  Code2,
  ClipboardList,
  Terminal,
  Image as ImageIcon,
  Copy,
  CloudUpload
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
    label: 'MD',
    icon: MarkdownIcon,
    bg: 'bg-accent-blue-surface',
    text: 'text-accent-blue',
    border: 'border-accent-blue-border'
  }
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
  _onFilterConversation
}) {
  if (!artifact) return null;

  const categoryConfig = CATEGORY_CONFIG[artifact.category] || CATEGORY_CONFIG.document;
  const isMd = artifact.extension === 'md' || artifact.name?.endsWith('.md');
  const CategoryIcon = isMd && artifact.category !== 'plan' ? MarkdownIcon : categoryConfig.icon;
  const metadata = artifact.metadata || {};

  const hasValidProject = Boolean(artifact.project_name && artifact.project_name !== 'Unknown');
  const projectLabel = artifact.project_name || 'Global';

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
      <span className="truncate max-w-[100px] sm:max-w-[120px]" title={projectLabel}>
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
    <span className="shrink-0">{formatRelativeTime(artifact.modified_at)}</span>
  ];

  return (
    <EntityCard
      isSelected={isSelected}
      onClick={() => onSelect && onSelect(artifact)}
    >
      <div className="space-y-1.5">
        <EntityCard.Header
          icon={CategoryIcon}
          iconClassName={cn(categoryConfig.bg, categoryConfig.text, categoryConfig.border)}
          title={artifact.name}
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
                  'text-[10px] font-medium px-1.5 py-0 border',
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

        {metadata.summary && (
          <EntityCard.Body>{metadata.summary}</EntityCard.Body>
        )}
      </div>

      <EntityCard.Footer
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
