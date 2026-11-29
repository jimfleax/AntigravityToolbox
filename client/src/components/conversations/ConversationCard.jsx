import * as React from 'react';
import { Card } from '../ui/card.jsx';
import { Button } from '../ui/button.jsx';
import { formatRelativeTime } from '../../lib/formatters.js';
import {
  FolderGit2,
  GitBranch,
  Copy,
  Terminal,
  Play,
  Trash2,
  ArrowRight,
  CloudUpload
} from 'lucide-react';
import { cn } from '../../lib/utils.js';

const CONVERSATION_ACCENTS = {
  active: {
    card: 'border-presence-active-border border-l-4 border-l-google-green bg-gradient-to-br from-white via-white to-presence-active-surface/45 hover:border-google-green/70 hover:shadow-[0_6px_20px_-6px_rgba(52,168,83,0.22)]',
    prompt: 'bg-presence-active-surface/50 border-presence-active-border border-l-3 border-l-google-green',
    titleHover: 'group-hover:text-presence-active',
    divider: 'border-presence-active-border/60'
  },
  subagent: {
    card: 'border-accent-purple-border border-l-4 border-l-accent-purple bg-gradient-to-br from-white via-white to-accent-purple-surface/45 hover:border-accent-purple/70 hover:shadow-[0_6px_20px_-6px_rgba(132,48,206,0.22)]',
    prompt: 'bg-accent-purple-surface/50 border-accent-purple-border border-l-3 border-l-accent-purple',
    titleHover: 'group-hover:text-accent-purple',
    divider: 'border-accent-purple-border/60'
  },
  ide: {
    card: 'border-accent-blue-border border-l-4 border-l-google-blue bg-gradient-to-br from-white via-white to-accent-blue-surface/40 hover:border-google-blue/70 hover:shadow-[0_6px_20px_-6px_rgba(66,133,244,0.22)]',
    prompt: 'bg-accent-blue-surface/50 border-accent-blue-border border-l-3 border-l-google-blue',
    titleHover: 'group-hover:text-accent-blue',
    divider: 'border-accent-blue-border/60'
  },
  cli: {
    card: 'border-accent-blue-border border-l-4 border-l-accent-blue bg-gradient-to-br from-white via-accent-blue-surface/15 to-accent-purple-surface/25 hover:border-accent-blue/70 hover:shadow-[0_6px_20px_-6px_rgba(26,115,232,0.22)]',
    prompt: 'bg-accent-blue-surface/45 border-accent-blue-border border-l-3 border-l-accent-blue',
    titleHover: 'group-hover:text-accent-blue',
    divider: 'border-accent-blue-border/60'
  }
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
  onDelete,
  onBackup,
  launching = false,
  showOpenArrow = true,
  className
}) {
  if (!conversation) return null;

  const isLocked = Boolean(conversation.has_presence_lock || conversation.is_locked);
  const stepCount = conversation.step_count || 0;
  const projectName = conversation.project_name || 'Global';
  const timeAgo = formatRelativeTime(conversation.last_modified_time);
  const hasSubagents = conversation.subagent_count > 0;
  const accentTheme = isLocked
    ? CONVERSATION_ACCENTS.active
    : conversation.parent_id
      ? CONVERSATION_ACCENTS.subagent
      : conversation.source === 'ide'
        ? CONVERSATION_ACCENTS.ide
        : CONVERSATION_ACCENTS.cli;

  const handleCardClick = () => {
    onClick?.(conversation);
  };

  return (
    <Card
      accent="none"
      onClick={handleCardClick}
      className={cn(
        'p-5 hover:shadow-md transition-all cursor-pointer group border select-none',
        accentTheme.card,
        className
      )}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {/* Header with Title and Relevant Status Badges */}
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <h3 className={cn('text-base font-semibold text-text-main transition-colors truncate', accentTheme.titleHover)}>
              {conversation.title || 'Untitled Session'}
            </h3>

            {isLocked && (
              <span className="flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-md bg-presence-active-surface text-presence-active border border-presence-active-border">
                <span className="h-1.5 w-1.5 rounded-full bg-presence-active inline-block"></span>
                Active Lock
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
            <p className={cn('text-xs text-text-main line-clamp-2 my-2 italic p-2.5 rounded-lg border', accentTheme.prompt)}>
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
              {stepCount} {stepCount === 1 ? 'turn' : 'turns'}
            </span>
            <span>•</span>
            <span className="uppercase px-1.5 py-0.5 rounded text-[10px] font-bold bg-accent-purple-surface/70 text-accent-purple border border-accent-purple-border">
              {conversation.source === 'ide' ? 'IDE' : 'CLI'}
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
                  {conversation.subagent_count}{' '}
                  {conversation.subagent_count === 1 ? 'subagent' : 'subagents'}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Actions Column */}
        <div className={cn('flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0', accentTheme.divider)}>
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
