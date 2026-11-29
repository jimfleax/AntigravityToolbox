import * as React from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useSuspenseQuery, useQueryClient } from '@tanstack/react-query';
import { fetchStats, fetchConversations } from '../api/conversations.js';
import { formatDate, getDynamicGreeting } from '../lib/formatters.js';
import { Card } from '../components/ui/card.jsx';
import { Button } from '../components/ui/button.jsx';
import { Skeleton } from '../components/ui/skeleton.jsx';
import { ConversationListSkeleton } from '../components/common/Skeletons.jsx';
import { AsyncBoundary } from '../components/common/AsyncBoundary.jsx';
import { useToast } from '../components/ui/toast.jsx';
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

const LazyDeleteModal = React.lazy(() =>
  import('../components/modals/DeleteModal.jsx').then((m) => ({ default: m.DeleteModal }))
);

const SEARCH_PLACEHOLDERS = [
  'Search conversations by topic or query...',
  'Search by prompt, e.g. refactor auth...',
  'Find tool calls, e.g. run_command or write_file...',
  'Search conversations across workspaces...'
];

const NESTING_FILTERS = [
  { id: 'root', label: 'Root Sessions' },
  { id: 'all', label: 'All' },
  { id: 'subagents', label: 'Subagents', icon: GitBranch }
];

const INITIAL_RECENT_LIMIT = 5;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function HomeKpiSkeleton() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {[1, 2, 3, 4].map((i) => (
        <Card key={i} className="p-4 sm:p-5 min-h-[105px] flex items-center justify-between gap-4 border border-border-subtle bg-card">
          <div className="space-y-3 flex-1">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-9 w-20" />
          </div>
          <Skeleton className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl shrink-0" />
        </Card>
      ))}
    </div>
  );
}

function HomeRecentSkeleton() {
  return <ConversationListSkeleton count={4} />;
}

function HomeKpiGrid({ animationsEnabled, onNavigate }) {
  const { data: stats } = useSuspenseQuery({
    queryKey: ['stats'],
    queryFn: fetchStats
  });

  const totalSessions = stats?.total_conversations || 0;
  const activeLocks = stats?.active_presence_count || 0;
  const totalTurns = stats?.total_steps || 0;
  const totalProjects = stats?.top_projects?.length || 0;

  const kpiCards = React.useMemo(
    () => [
      {
        id: 'sessions',
        title: 'Total Sessions',
        value: totalSessions,
        icon: MessageSquare,
        to: '/conversations',
        ariaLabel: 'View all sessions',
        spotlightColor: 'rgba(255, 255, 255, 0.16)',
        focusRing: 'group-focus-visible:ring-google-blue',
        brandColor: '#4285F4',
        cardGradient: 'linear-gradient(135deg, #4285F4 0%, #3367D6 55%, #1E4D9E 100%)',
        hoverShadow: 'hover:shadow-blue-950/20'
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
        brandColor: '#EA4335',
        cardGradient: 'linear-gradient(135deg, #EA4335 0%, #C53929 55%, #962317 100%)',
        hoverShadow: 'hover:shadow-red-950/20',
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
        brandColor: '#FBBC05',
        cardGradient: 'linear-gradient(135deg, #FBBC05 0%, #D99B04 55%, #9E6800 100%)',
        hoverShadow: 'hover:shadow-amber-950/20'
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
        brandColor: '#34A853',
        cardGradient: 'linear-gradient(135deg, #34A853 0%, #278B43 55%, #1A6530 100%)',
        hoverShadow: 'hover:shadow-emerald-950/20'
      }
    ],
    [totalSessions, activeLocks, totalTurns, totalProjects]
  );

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {kpiCards.map((card) => {
        const IconComponent = card.icon;
        return (
          <div
            key={card.id}
            className="relative group cursor-pointer focus-visible:outline-none"
            onClick={() => onNavigate(card.to)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onNavigate(card.to);
              }
            }}
            aria-label={card.ariaLabel}
          >
            <CardSpotlight
              color={card.spotlightColor}
              style={{ backgroundColor: card.brandColor, backgroundImage: card.cardGradient }}
              className={cn(
                'relative z-10 bg-transparent text-white border-white/20 hover:border-white/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)] transition-all duration-300 ease-out hover:shadow-xl group-hover:shadow-xl focus-visible:outline-none group-focus-visible:ring-2 group-focus-visible:ring-offset-2',
                animationsEnabled &&
                  'group-hover:scale-[1.02] group-focus-visible:scale-[1.02] motion-reduce:group-hover:scale-100 motion-reduce:group-focus-visible:scale-100',
                card.focusRing,
                card.hoverShadow
              )}
            >
              <div
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.16),transparent_60%),radial-gradient(circle_at_bottom_left,rgba(15,23,42,0.16),transparent_65%)]"
                aria-hidden="true"
              />
              <div className="metric-grain-overlay" aria-hidden="true" />

              <div className="relative z-10 p-4 sm:p-5 flex items-center justify-between gap-4 h-full min-h-[105px]">
                <div className="flex flex-col justify-between h-full min-w-0 flex-1">
                  <span className="text-xs font-bold text-white/80 group-hover:text-white block truncate transition-colors duration-200 tracking-wide drop-shadow-xs">
                    {card.title}
                  </span>

                  <div className="mt-3">
                    <div className="text-3xl sm:text-4xl font-bold text-white font-sans tracking-tight leading-none flex items-center gap-2.5 drop-shadow-xs">
                      <CountUp to={card.value} className="font-sans" />
                      {card.isLive && (
                        <span className="inline-flex rounded-full h-2.5 w-2.5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)] animate-pulse" />
                      )}
                    </div>
                  </div>
                </div>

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
  );
}

function HomeRecentFeed({
  recentNesting,
  showAllRecent,
  onToggleShowAll,
  onOpenConversation,
  onCopyId,
  onCopyResume,
  onDelete,
  onCountChange
}) {
  const { data: recentData } = useSuspenseQuery({
    queryKey: ['recentConversations', recentNesting],
    queryFn: () =>
      fetchConversations({
        nesting: recentNesting,
        pageSize: 25,
        sort: 'last_modified_time',
        order: 'desc'
      })
  });

  const allConversations = React.useMemo(() => recentData?.data || [], [recentData]);

  React.useEffect(() => {
    onCountChange(allConversations.length);
  }, [allConversations.length, onCountChange]);

  const recentChats = React.useMemo(() => {
    const sevenDaysAgo = Date.now() - SEVEN_DAYS_MS;
    const withinSevenDays = allConversations.filter((c) => {
      if (!c.last_modified_time) return false;
      return new Date(c.last_modified_time).getTime() >= sevenDaysAgo;
    });
    if (withinSevenDays.length === 0 && allConversations.length > 0) {
      return allConversations.slice(0, 10);
    }
    return withinSevenDays;
  }, [allConversations]);

  const displayedChats = React.useMemo(
    () => (showAllRecent ? recentChats : recentChats.slice(0, INITIAL_RECENT_LIMIT)),
    [showAllRecent, recentChats]
  );
  const remainingCount = Math.max(0, recentChats.length - INITIAL_RECENT_LIMIT);

  if (displayedChats.length === 0) {
    return (
      <Card accent="blue" className="p-8 text-center">
        <div className="w-12 h-12 rounded-2xl bg-accent-blue-surface text-accent-blue border border-accent-blue-border mx-auto mb-3 flex items-center justify-center">
          <MessageSquare className="h-6 w-6" />
        </div>
        <h3 className="text-sm font-semibold text-text-main">No Recent Conversations</h3>
        <p className="text-xs text-text-muted mt-1 max-w-sm mx-auto">
          No conversations have been recorded or modified in the last 7 days.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {displayedChats.map((conv) => (
        <ConversationCard
          key={conv.conversation_id}
          conversation={conv}
          onClick={onOpenConversation}
          onCopyId={onCopyId}
          onCopyResume={onCopyResume}
          onDelete={onDelete}
        />
      ))}

      {recentChats.length > INITIAL_RECENT_LIMIT && (
        <div className="pt-2 flex justify-center">
          <Button
            variant="secondary"
            onClick={onToggleShowAll}
            className="gap-2 text-xs font-semibold cursor-pointer"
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
  );
}

export function HomePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showSuccess } = useToast();
  const { settings } = useSettings();
  const defaultNesting = settings?.hideSubagentsByDefault === false ? 'all' : 'root';
  const [heroSearch, setHeroSearch] = React.useState('');
  const [showAllRecent, setShowAllRecent] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState(null);
  const [recentNesting, setRecentNesting] = React.useState(defaultNesting);
  const [recentLoadedCount, setRecentLoadedCount] = React.useState(0);

  React.useEffect(() => {
    setRecentNesting(defaultNesting);
  }, [defaultNesting]);

  const greeting = React.useMemo(() => getDynamicGreeting(), []);
  const todayFormatted = React.useMemo(() => formatDate(new Date()), []);

  const handleCopyId = React.useCallback(
    async (id, e) => {
      e.stopPropagation();
      try {
        await navigator.clipboard.writeText(id);
        showSuccess('Copied to clipboard', `ID ${id.slice(0, 8)}... copied`);
      } catch (err) {
        console.error(err);
      }
    },
    [showSuccess]
  );

  const handleCopyResume = React.useCallback(
    async (id, e) => {
      e.stopPropagation();
      const cmd = `agy --conversation ${id}`;
      try {
        await navigator.clipboard.writeText(cmd);
        showSuccess('Resume command copied', cmd);
      } catch (err) {
        console.error(err);
      }
    },
    [showSuccess]
  );

  const handleHeroSubmit = React.useCallback(
    (query) => {
      const trimmed = (query || heroSearch).trim();
      if (trimmed) {
        navigate(`/conversations?search=${encodeURIComponent(trimmed)}`);
      }
    },
    [heroSearch, navigate]
  );

  const handleOpenConversation = React.useCallback(
    (conv) => {
      navigate(`/conversations/${conv.conversation_id}`);
    },
    [navigate]
  );

  const handleToggleShowAll = React.useCallback(() => {
    setShowAllRecent((prev) => !prev);
  }, []);

  const handleCloseDelete = React.useCallback(() => setDeleteTarget(null), []);
  const handleDeleteSuccess = React.useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['recentConversations'] });
    queryClient.invalidateQueries({ queryKey: ['stats'] });
  }, [queryClient]);

  const animationsEnabled = settings?.animationsEnabled !== false;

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
          className="self-start md:self-auto gap-2 text-xs font-semibold shrink-0 cursor-pointer"
        >
          <MessageSquare className="h-4 w-4 text-accent-blue" />
          <span>Browse All Sessions</span>
        </Button>
      </div>

      {/* 4 Mission Control KPI Cards */}
      <AsyncBoundary
        errorTitle="Failed to load dashboard stats"
        fallback={<HomeKpiSkeleton />}
      >
        <HomeKpiGrid animationsEnabled={animationsEnabled} onNavigate={navigate} />
      </AsyncBoundary>

      {/* Hero Search Bar with Animated Placeholders */}
      <div className="w-full">
        <HeroSearchInput
          placeholders={SEARCH_PLACEHOLDERS}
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
            <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded-full bg-accent-blue-surface/70 text-accent-blue border border-accent-blue-border/80">
              Past 7 days
            </span>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <div className="inline-flex p-0.5 rounded-lg bg-accent-blue-surface/65 border border-accent-blue-border/85 text-xs">
              {NESTING_FILTERS.map((item) => {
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
                        ? 'bg-gradient-to-r from-google-blue to-accent-blue text-white shadow-xs font-semibold'
                        : 'text-accent-blue/80 hover:text-accent-blue hover:bg-white/70'
                    )}
                  >
                    {IconComp && (
                      <IconComp className={cn('h-3 w-3', isActive ? 'text-white' : 'text-accent-purple')} />
                    )}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <Link
              to={recentNesting === 'root' ? '/conversations' : `/conversations?nesting=${recentNesting}`}
              className="text-xs text-accent-blue hover:text-accent-blue-hover hover:underline flex items-center gap-1 font-medium shrink-0"
            >
              <span>View All ({recentLoadedCount})</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <AsyncBoundary
          resetKeys={[recentNesting]}
          errorTitle="Failed to load recent conversations"
          fallback={<HomeRecentSkeleton />}
        >
          <HomeRecentFeed
            recentNesting={recentNesting}
            showAllRecent={showAllRecent}
            onToggleShowAll={handleToggleShowAll}
            onOpenConversation={handleOpenConversation}
            onCopyId={handleCopyId}
            onCopyResume={handleCopyResume}
            onDelete={setDeleteTarget}
            onCountChange={setRecentLoadedCount}
          />
        </AsyncBoundary>
      </div>

      {/* Lazy-mounted Delete Confirmation Modal */}
      {deleteTarget && (
        <React.Suspense fallback={null}>
          <LazyDeleteModal
            isOpen={Boolean(deleteTarget)}
            onClose={handleCloseDelete}
            conversation={deleteTarget}
            onSuccess={handleDeleteSuccess}
          />
        </React.Suspense>
      )}
    </div>
  );
}

export default HomePage;

