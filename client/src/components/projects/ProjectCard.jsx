import * as React from 'react';
import { EntityCard } from '../ui/EntityCard.jsx';
import { formatRelativeTime } from '../../lib/formatters.js';
import {
  FolderGit2,
  MessageSquare,
  ArrowRight,
  Copy
} from 'lucide-react';

/**
 * Compact ProjectCard built on top of the standardized EntityCard primitive.
 */
export const ProjectCard = React.memo(function ProjectCard({
  project,
  onSelectProject,
  onCopyPath
}) {
  if (!project) return null;

  const conversationCount = project.conversation_count || 0;
  const relativeTime = formatRelativeTime(project.last_activity);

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
    'Global Workspace'
  );

  return (
    <EntityCard onClick={() => onSelectProject(project.name)}>
      <EntityCard.Header
        icon={FolderGit2}
        iconClassName="bg-accent-blue-surface text-accent-blue border-accent-blue-border"
        title={project.name}
        subtitle={pathSubtitle}
        badges={
          <div
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-accent-blue-surface text-accent-blue border border-accent-blue-border text-[11px] font-semibold font-mono shrink-0"
            title={`${conversationCount} total conversations`}
          >
            <MessageSquare className="h-3 w-3" />
            <span>{conversationCount}</span>
          </div>
        }
      />

      <EntityCard.Footer
        metaItems={[project.last_activity ? `Active ${relativeTime}` : 'No recent activity']}
        actions={
          <ArrowRight className="h-3.5 w-3.5 text-text-muted group-hover:text-accent-blue group-hover:translate-x-0.5 transition-all" />
        }
      />
    </EntityCard>
  );
});

export default ProjectCard;
