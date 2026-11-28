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

  const animationsEnabled = settings?.animationsEnabled !== false;

  const kpiCards = [
    {
      id: 'sessions',
      title: 'Total Sessions',
      value: totalSessions,
      icon: MessageSquare,
      to: '/conversations',
      ariaLabel: 'View all sessions',
      spotlightColor: 'rgba(255, 255, 255, 0.16)',
      focusRing: 'group-focus-visible:ring-google-blue',
      cardGradient: 'linear-gradient(135deg, rgb(40 119 255) 0%, rgb(54 104 193) 55%, rgb(30 70 143) 100%)',
      hoverShadow: 'hover:shadow-blue-950/20',
      skeletonWidth: 'w-24'
    },
    {
      id: 'locks',
      title: 'Active Sessions',
      value: activeLocks,
      icon: Radio,
      to: '/conversations?status=active',
      ariaLabel: 'View active sessions and presence locks',
      spotlightColor: 'rgba(255, 255, 255, 0.16)',
      focusRing: 'group-focus-visible:ring-google-red',
      cardGradient: 'linear-gradient(135deg, rgb(238 69 57) 0%, rgb(191 66 57) 55%, rgb(143 37 30) 100%)',
      hoverShadow: 'hover:shadow-red-950/20',
      skeletonWidth: 'w-20',
      isLive: activeLocks > 0
    },
    {
      id: 'turns',
      title: 'Turn Steps',
      value: totalTurns,
      icon: Layers,
      to: '/conversations?sort=step_count&order=desc',
      ariaLabel: 'View sessions ordered by turn count',
      spotlightColor: 'rgba(255, 255, 255, 0.16)',
      focusRing: 'group-focus-visible:ring-google-yellow',
      cardGradient: 'linear-gradient(135deg, rgb(235 170 20) 0%, rgb(191 135 32) 55%, rgb(143 92 16) 100%)',
      hoverShadow: 'hover:shadow-amber-950/20',
      skeletonWidth: 'w-24'
    },
    {
      id: 'workspaces',
      title: 'Workspaces',
      value: totalProjects,
      icon: FolderGit2,
      to: '/conversations?view=projects',
      ariaLabel: 'View workspace projects',
      spotlightColor: 'rgba(255, 255, 255, 0.16)',
      focusRing: 'group-focus-visible:ring-google-green',
      cardGradient: 'linear-gradient(135deg, rgb(46 178 86) 0%, rgb(46 138 74) 55%, rgb(28 97 49) 100%)',
      hoverShadow: 'hover:shadow-emerald-950/20',
      skeletonWidth: 'w-20'
    }
  ];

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

      {/* 4 Mission Control KPI Cards: Filled smoky-grainy gradient cards with glassmorphism finish */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((card) => {
          const IconComponent = card.icon;
          return (
            <div
              key={card.id}
              className="relative group cursor-pointer focus-visible:outline-none"
              onClick={() => navigate(card.to)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  navigate(card.to);
                }
              }}
              aria-label={card.ariaLabel}
            >
              {/* Main Filled Card Container */}
              <CardSpotlight
                color={card.spotlightColor}
                style={{ backgroundImage: card.cardGradient }}
                className={cn(
                  'relative z-10 bg-transparent text-white border-white/20 hover:border-white/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)] transition-all duration-300 ease-out hover:shadow-xl group-hover:shadow-xl focus-visible:outline-none group-focus-visible:ring-2 group-focus-visible:ring-offset-2',
                  animationsEnabled &&
                    'group-hover:scale-[1.02] group-focus-visible:scale-[1.02] motion-reduce:group-hover:scale-100 motion-reduce:group-focus-visible:scale-100',
                  card.focusRing,
                  card.hoverShadow
                )}
              >
                {/* Smoky vignette & subtle grainy noise overlay */}
                <div
                  className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.16),transparent_60%),radial-gradient(circle_at_bottom_left,rgba(15,23,42,0.16),transparent_65%)]"
                  aria-hidden="true"
                />
                <div className="metric-grain-overlay" aria-hidden="true" />

                <div className="relative z-10 p-4 sm:p-5 flex items-center justify-between gap-4 h-full min-h-[105px]">
                  {/* Left Column: Descriptive label on top, Metric on bottom */}
                  <div className="flex flex-col justify-between h-full min-w-0 flex-1">
                    <span className="text-xs font-bold text-white/80 group-hover:text-white block truncate transition-colors duration-200 tracking-wide drop-shadow-xs">
                      {card.title}
                    </span>

                    <div className="mt-3">
                      {statsLoading ? (
                        <Skeleton className={cn('h-9 sm:h-10 rounded-md bg-white/25', card.skeletonWidth)} />
                      ) : (
                        <div className="text-3xl sm:text-4xl font-bold text-white font-sans tracking-tight leading-none flex items-center gap-2.5 drop-shadow-xs">
                          <CountUp to={card.value} className="font-sans" />
                          {card.isLive && (
                            <span className="inline-flex rounded-full h-2.5 w-2.5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)] animate-pulse" />
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Column: Glassmorphic icon */}
                  <div
                    className={cn(
                      'w-11 h-11 sm:w-12 sm:h-12 rounded-xl border border-white/25 bg-white/15 backdrop-blur-md text-white flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] shrink-0 transition-all duration-200 group-hover:bg-white/20',
                      animationsEnabled && 'group-hover:scale-105 motion-reduce:group-hover:scale-100'
                    )}
                  >
                    <IconComponent className="h-5 w-5 sm:h-6 sm:w-6 drop-shadow-xs" />
                  </div>
                </div>
              </CardSpotlight>
            </div>
          );
        })}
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

