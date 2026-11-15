import * as React from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { fetchStats, fetchConversations } from '../api/conversations.js';
import { formatDate, getDynamicGreeting } from '../lib/formatters.js';
import { Card } from '../components/ui/card.jsx';
import { Button } from '../components/ui/button.jsx';
import { Skeleton } from '../components/ui/skeleton.jsx';
import { useToast } from '../components/ui/toast.jsx';
import { DeleteModal } from '../components/modals/DeleteModal.jsx';
import { CardSpotlight } from '../components/ui/CardSpotlight.jsx';
import { CountUp } from '../components/ui/CountUp.jsx';
import { HeroSearchInput } from '../components/ui/HeroSearchInput.jsx';
import { ConversationCard } from '../components/conversations/ConversationCard.jsx';
import { useSettings } from '../hooks/useSettings.js';
import { cn } from '../lib/utils.js';
import {
  MessageSquare,
  Radio,
  Layers,
  FolderGit2,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Calendar,
  GitBranch
} from 'lucide-react';

export function HomePage() {
  const navigate = useNavigate();
  const { showSuccess } = useToast();
  const { settings } = useSettings();
  const defaultNesting = settings?.hideSubagentsByDefault === false ? 'all' : 'root';
  const [heroSearch, setHeroSearch] = React.useState('');
  const [showAllRecent, setShowAllRecent] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState(null);
  const [recentNesting, setRecentNesting] = React.useState(defaultNesting);

  React.useEffect(() => {
    setRecentNesting(defaultNesting);
  }, [defaultNesting]);

  const searchPlaceholders = [
    "Search conversations by topic or query...",
    "Search by prompt, e.g. refactor auth...",
    "Find tool calls, e.g. run_command or write_file...",
    "Search conversations across workspaces..."
  ];

  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ['stats'],
    queryFn: fetchStats
  });

  const { data: recentData, isLoading: recentLoading, refetch: refetchRecent } = useQuery({
    queryKey: ['recentConversations', recentNesting],
    queryFn: () =>
      fetchConversations({
        nesting: recentNesting,
        pageSize: 25,
        sort: 'last_modified_time',
        order: 'desc'
      })
  });

  const greeting = getDynamicGreeting();
  const todayFormatted = formatDate(new Date());

  // Filter conversations from the last 7 days (or fallback to recent 10 if all are older)
  const allConversations = recentData?.data || [];
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  let recentChats = allConversations.filter((c) => {
    if (!c.last_modified_time) return false;
    const time = new Date(c.last_modified_time).getTime();
    return time >= sevenDaysAgo;
  });

  if (recentChats.length === 0 && allConversations.length > 0) {
    recentChats = allConversations.slice(0, 10);
  }

  const initialLimit = 5;
  const displayedChats = showAllRecent ? recentChats : recentChats.slice(0, initialLimit);
  const remainingCount = Math.max(0, recentChats.length - initialLimit);

  const handleCopyId = async (id, e) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(id);
      showSuccess('Copied to clipboard', `ID ${id.slice(0, 8)}... copied`);
    } catch (err) {
      console.error(err);
    }
  };

  const handleCopyResume = async (id, e) => {
    e.stopPropagation();
    const cmd = `agy --conversation ${id}`;
    try {
      await navigator.clipboard.writeText(cmd);
      showSuccess('Resume command copied', cmd);
    } catch (err) {
      console.error(err);
    }
  };

  const handleHeroSubmit = (query) => {
    const trimmed = (query || heroSearch).trim();
    if (trimmed) {
      navigate(`/conversations?search=${encodeURIComponent(trimmed)}`);
    }
  };

  const totalSessions = stats?.total_conversations || 0;
  const activeLocks = stats?.active_presence_count || 0;
  const totalTurns = stats?.total_steps || 0;
  const totalProjects = stats?.top_projects?.length || 0;

  return (
    <div className="space-y-8 pb-12">
      {/* Top Greeting & Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-2">
        <div className="flex-1 min-w-0 pr-4 sm:pr-8">
          <h1 className="text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-extrabold tracking-wide leading-tight py-1">
            <span
              className={cn(
                'animated-gradient-text',
                settings?.animationsEnabled === false && '!animate-none'
              )}
            >
              {greeting}!
            </span>
          </h1>
          <p className="text-sm md:text-base text-text-muted mt-3 flex items-center gap-2">
            <Calendar className="h-4 w-4 text-accent-blue shrink-0" />
            <b>{todayFormatted}</b>
          </p>
        </div>

        <Button
          onClick={() => navigate('/conversations')}
          variant="secondary"
          className="self-start md:self-auto gap-2 text-xs shadow-xs shrink-0 cursor-pointer"
        >
          <MessageSquare className="h-4 w-4 text-accent-blue" />
          <span>Browse All Sessions</span>
        </Button>
      </div>

      {/* 4 Mission Control KPI Cards with Google Official Theme Shades & Spotlight */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Total Sessions (Google Blue: #4285F4) */}
        <CardSpotlight
          color="rgba(66, 133, 244, 0.08)"
          onClick={() => navigate('/conversations')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              navigate('/conversations');
            }
          }}
          aria-label="View all sessions"
          className="border-t-[5px] border-t-google-blue bg-gradient-to-b from-google-blue/[0.03] via-card to-card hover:shadow-md hover:border-border-subtle/80 transition-all cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-google-blue"
        >
          <div className="p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-bold text-text-muted uppercase tracking-wider block truncate group-hover:text-google-blue transition-colors">
                  Total Sessions
                </span>
                {statsLoading ? (
                  <Skeleton className="h-9 sm:h-10 w-24 rounded-md mt-1.5" />
                ) : (
                  <div className="text-3xl sm:text-4xl font-extrabold text-text-main font-mono tracking-tight leading-none mt-1.5">
                    <CountUp to={totalSessions} />
                  </div>
                )}
              </div>
              <div className="w-12 h-12 rounded-xl bg-accent-blue-surface text-accent-blue border border-accent-blue-border flex items-center justify-center shadow-xs shrink-0 group-hover:scale-105 transition-transform">
                <MessageSquare className="h-6 w-6" />
              </div>
            </div>
            <p className="text-[11px] text-text-muted font-medium mt-2.5 leading-tight truncate">
              Cross-workspace conversations
            </p>
          </div>
        </CardSpotlight>

        {/* 2. Active Locks (Google Red: #EA4335) */}
        <CardSpotlight
          color="rgba(234, 67, 53, 0.08)"
          onClick={() => navigate('/conversations?status=active')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              navigate('/conversations?status=active');
            }
          }}
          aria-label="View active conversations and locks"
          className="border-t-[5px] border-t-google-red bg-gradient-to-b from-google-red/[0.03] via-card to-card hover:shadow-md hover:border-border-subtle/80 transition-all cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-google-red"
        >
          <div className="p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-bold text-text-muted uppercase tracking-wider block truncate group-hover:text-google-red transition-colors">
                  Active Locks
                </span>
                {statsLoading ? (
                  <Skeleton className="h-9 sm:h-10 w-20 rounded-md mt-1.5" />
                ) : (
                  <div className="text-3xl sm:text-4xl font-extrabold text-text-main font-mono tracking-tight leading-none mt-1.5 flex items-center gap-2.5">
                    <CountUp to={activeLocks} />
                    {activeLocks > 0 && (
                      <span className="inline-flex rounded-full h-2.5 w-2.5 bg-presence-destructive animate-pulse" />
                    )}
                  </div>
                )}
              </div>
              <div className="w-12 h-12 rounded-xl bg-presence-destructive-surface text-presence-destructive border border-presence-destructive-border flex items-center justify-center shadow-xs shrink-0 group-hover:scale-105 transition-transform">
                <Radio className="h-6 w-6" />
              </div>
            </div>
            <p className="text-[11px] text-text-muted font-medium mt-2.5 leading-tight truncate">
              {activeLocks > 0 ? 'Live IDE/CLI processes running' : 'All sessions idle'}
            </p>
          </div>
        </CardSpotlight>

        {/* 3. Turn Steps (Google Yellow: #FBBC05) */}
        <CardSpotlight
          color="rgba(251, 188, 5, 0.08)"
          onClick={() => navigate('/conversations?sort=step_count&order=desc')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              navigate('/conversations?sort=step_count&order=desc');
            }
          }}
          aria-label="View sessions ordered by turn count"
          className="border-t-[5px] border-t-google-yellow bg-gradient-to-b from-google-yellow/[0.03] via-card to-card hover:shadow-md hover:border-border-subtle/80 transition-all cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-google-yellow"
        >
          <div className="p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-bold text-text-muted uppercase tracking-wider block truncate group-hover:text-google-yellow transition-colors">
                  Turn Steps
                </span>
                {statsLoading ? (
                  <Skeleton className="h-9 sm:h-10 w-24 rounded-md mt-1.5" />
                ) : (
                  <div className="text-3xl sm:text-4xl font-extrabold text-text-main font-mono tracking-tight leading-none mt-1.5">
                    <CountUp to={totalTurns} />
                  </div>
                )}
              </div>
              <div className="w-12 h-12 rounded-xl bg-presence-warning-surface text-presence-warning border border-presence-warning-border flex items-center justify-center shadow-xs shrink-0 group-hover:scale-105 transition-transform">
                <Layers className="h-6 w-6" />
              </div>
            </div>
            <p className="text-[11px] text-text-muted font-medium mt-2.5 leading-tight truncate">
              Indexed interaction turns
            </p>
          </div>
        </CardSpotlight>

        {/* 4. Workspaces (Google Green: #34A853) */}
        <CardSpotlight
          color="rgba(52, 168, 83, 0.08)"
          onClick={() => navigate('/conversations?view=projects')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              navigate('/conversations?view=projects');
            }
          }}
          aria-label="View workspace projects"
          className="border-t-[5px] border-t-google-green bg-gradient-to-b from-google-green/[0.03] via-card to-card hover:shadow-md hover:border-border-subtle/80 transition-all cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-google-green"
        >
          <div className="p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-bold text-text-muted uppercase tracking-wider block truncate group-hover:text-google-green transition-colors">
                  Workspaces
                </span>
                {statsLoading ? (
                  <Skeleton className="h-9 sm:h-10 w-20 rounded-md mt-1.5" />
                ) : (
                  <div className="text-3xl sm:text-4xl font-extrabold text-text-main font-mono tracking-tight leading-none mt-1.5">
                    <CountUp to={totalProjects} />
                  </div>
                )}
              </div>
              <div className="w-12 h-12 rounded-xl bg-presence-active-surface text-presence-active border border-presence-active-border flex items-center justify-center shadow-xs shrink-0 group-hover:scale-105 transition-transform">
                <FolderGit2 className="h-6 w-6" />
              </div>
            </div>
            <p className="text-[11px] text-text-muted font-medium mt-2.5 leading-tight truncate">
              Discovered local projects
            </p>
          </div>
        </CardSpotlight>
      </div>

      {/* Hero Search Bar with Animated Placeholders */}
      <div className="w-full">
        <HeroSearchInput
          placeholders={searchPlaceholders}
          value={heroSearch}
          onChange={(e) => setHeroSearch(e.target.value)}
          onSubmit={handleHeroSubmit}
        />
      </div>

      {/* Recent Activity Section (7-Day Limit, Collapsed to 5 with View More) */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-text-main">Recent Activity</h2>
            <span className="text-xs font-mono font-medium text-text-muted">
              Past 7 days
            </span>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {/* Filtering Controls for Recent Activity */}
            <div className="inline-flex p-0.5 rounded-lg bg-surface-hover border border-border-subtle/70 text-xs">
              {[
                { id: 'root', label: 'Root Sessions' },
                { id: 'all', label: 'All' },
                { id: 'subagents', label: 'Subagents', icon: GitBranch }
              ].map((item) => {
                const isActive = recentNesting === item.id;
                const IconComp = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setRecentNesting(item.id)}
                    className={cn(
                      'px-2.5 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer flex items-center gap-1.5',
                      isActive
                        ? 'bg-card text-text-main shadow-xs font-semibold'
                        : 'text-text-muted hover:text-text-main hover:bg-card/60'
                    )}
                  >
                    {IconComp && <IconComp className="h-3 w-3 text-accent-purple" />}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <Link
              to={recentNesting === 'root' ? '/conversations' : `/conversations?nesting=${recentNesting}`}
              className="text-xs text-accent-blue hover:text-accent-blue-hover hover:underline flex items-center gap-1 font-medium shrink-0"
            >
              <span>View All ({allConversations.length})</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {recentLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Card key={i} className="p-4 space-y-3">
                <Skeleton className="h-5 w-1/3" />
                <Skeleton className="h-4 w-2/3" />
              </Card>
            ))}
          </div>
        ) : displayedChats.length === 0 ? (
          <Card className="p-8 text-center bg-card border border-border-subtle">
            <MessageSquare className="h-10 w-10 text-text-muted mx-auto mb-2" />
            <h3 className="text-sm font-semibold text-text-main">No Recent Conversations</h3>
            <p className="text-xs text-text-muted mt-1 max-w-sm mx-auto">
              No conversations have been recorded or modified in the last 7 days.
            </p>
          </Card>
        ) : (
          <div className="space-y-3">
            {displayedChats.map((conv) => (
              <ConversationCard
                key={conv.conversation_id}
                conversation={conv}
                onClick={() => navigate(`/conversations/${conv.conversation_id}`)}
                onCopyId={handleCopyId}
                onCopyResume={handleCopyResume}
                onDelete={(c) => setDeleteTarget(c)}
              />
            ))}

            {/* View More / View Less Spring Toggle Button */}
            {recentChats.length > initialLimit && (
              <div className="pt-2 flex justify-center">
                <Button
                  variant="outline"
                  onClick={() => setShowAllRecent((prev) => !prev)}
                  className="gap-2 text-xs text-text-main hover:text-text-main border-border-subtle hover:bg-surface-hover font-medium cursor-pointer"
                >
                  {showAllRecent ? (
                    <>
                      <ChevronUp className="h-3.5 w-3.5" />
                      <span>Show Less</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="h-3.5 w-3.5" />
                      <span>View {remainingCount} More Recent Chats</span>
                    </>
                  )}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      <DeleteModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        conversation={deleteTarget}
        onSuccess={() => {
          refetchRecent();
        }}
      />
    </div>
  );
}

export default HomePage;

