import { Card } from '../ui/card.jsx';
import { Button } from '../ui/button.jsx';
import { formatRelativeTime, formatDate } from '../../lib/formatters.js';
import {
  FolderGit2,
  MessageSquare,
  Clock,
  ArrowRight,
  Copy,
  Calendar
} from 'lucide-react';

/**
 * Sleek Project Card displaying project name, clickable blue location, activity date, and conversation stats.
 *
 * @param {object} props
 * @param {object} props.project - The project data object
 * @param {function} props.onSelectProject - Callback when clicking to view conversations
 * @param {function} props.onCopyPath - Callback when copying workspace path
 */
export function ProjectCard({ project, onSelectProject, onCopyPath }) {
  const conversationCount = project.conversation_count || 0;
  const relativeTime = formatRelativeTime(project.last_activity);
  const formattedDate = formatDate(project.last_activity);

  // Short formatted date e.g. "Nov 12, 2026"
  const shortDate = project.last_activity
    ? new Date(project.last_activity).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      })
    : 'Unknown date';

  return (
    <Card
      onClick={() => onSelectProject(project.name)}
      className="p-5 hover:border-accent-blue/80 hover:shadow-md transition-all duration-200 cursor-pointer group bg-card border border-border-subtle flex flex-col justify-between"
    >
      <div>
        {/* Top Header: Icon, Project Name, Clickable Blue Location, and Sessions Badge */}
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-xl bg-accent-blue-surface text-accent-blue border border-accent-blue-border flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
              <FolderGit2 className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h3
                className="text-base font-bold text-text-main group-hover:text-accent-blue transition-colors truncate"
                title={project.name}
              >
                {project.name}
              </h3>
              {project.workspace_path ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCopyPath(project.workspace_path, e);
                  }}
                  title="Click to copy location"
                  className="text-xs text-accent-blue hover:text-accent-blue-hover hover:underline cursor-pointer truncate font-mono inline-flex items-center gap-1 max-w-full text-left transition-colors group/loc"
                >
                  <span className="truncate">{project.workspace_path}</span>
                  <Copy className="h-3 w-3 opacity-60 group-hover/loc:opacity-100 shrink-0" />
                </button>
              ) : (
                <p className="text-xs text-text-muted truncate">
                  Global Workspace
                </p>
              )}
            </div>
          </div>

          <div
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-accent-blue-surface text-accent-blue border border-accent-blue-border text-xs font-bold font-mono shrink-0 shadow-xs"
            title={`${conversationCount} total conversations`}
          >
            <MessageSquare className="h-3 w-3" />
            <span>{conversationCount}</span>
          </div>
        </div>
      </div>

      {/* Card Footer: Activity Date & Blue Browse Button */}
      <div className="mt-4 space-y-3 pt-3 border-t border-border-subtle/60">
        <div className="flex items-center justify-between text-xs text-text-muted font-medium">
          <div className="flex items-center gap-1.5 min-w-0" title={formattedDate}>
            <Clock className="h-3.5 w-3.5 text-text-muted shrink-0" />
            <span className="text-text-muted shrink-0">Active:</span>
            <span className="font-semibold text-text-main truncate">
              {relativeTime}
            </span>
          </div>
          <span className="text-[11px] text-text-muted shrink-0 flex items-center gap-1 hidden sm:inline-flex">
            <Calendar className="h-3 w-3 text-text-muted" />
            {shortDate}
          </span>
        </div>

        <Button
          variant="default"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            onSelectProject(project.name);
          }}
          className="w-full text-sm font-semibold gap-1.5 h-8 justify-center shadow-xs"
        >
          <span>Browse Conversations</span>
          <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-1 transition-transform" />
        </Button>
      </div>
    </Card>
  );
}
