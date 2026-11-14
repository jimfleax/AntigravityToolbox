import * as React from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { fetchStats, fetchConversations } from '../api/conversations.js';
import { formatDate, formatRelativeTime, getDynamicGreeting } from '../lib/formatters.js';
import { Card } from '../components/ui/card.jsx';
import { Button } from '../components/ui/button.jsx';
import { Skeleton } from '../components/ui/skeleton.jsx';
import { GradientText } from '../components/ui/GradientText.jsx';
import { useToast } from '../components/ui/toast.jsx';
import { DeleteModal } from '../components/modals/DeleteModal.jsx';
import {
  MessageSquare,
  Radio,
  Layers,
  FolderGit2,
  Search,
  Copy,
  Terminal,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Trash2
} from 'lucide-react';

export function HomePage() {
  const navigate = useNavigate();
  const { showSuccess } = useToast();
  const [heroSearch, setHeroSearch] = React.useState('');
  const [showAllRecent, setShowAllRecent] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState(null);

  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ['stats'],
    queryFn: fetchStats,
    refetchInterval: 5000
  });

  const { data: recentData, isLoading: recentLoading, refetch: refetchRecent } = useQuery({
    queryKey: ['recentConversations'],
    queryFn: () => fetchConversations({ pageSize: 25, sort: 'last_modified_time', order: 'desc' }),
    refetchInterval: 5000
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

  const handleHeroSubmit = (e) => {
    e.preventDefault();
    if (heroSearch.trim()) {
      navigate(`/conversations?search=${encodeURIComponent(heroSearch.trim())}`);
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
            <GradientText
              colors={['#4285F4', '#EA4335', '#FBBC05', '#34A853', '#4285F4']}
              animate={true}
              animationSpeed={6}
              className="font-extrabold tracking-wide"
            >
              {greeting}!
            </GradientText>
          </h1>
          <p className="text-sm md:text-base text-text-muted mt-3 flex items-center gap-2">
            <b>{todayFormatted}</b>
          </p>
        </div>

        <Button
          onClick={() => navigate('/conversations')}
          variant="secondary"
          className="self-start md:self-auto gap-2 text-xs shadow-xs shrink-0"
        >
          <MessageSquare className="h-4 w-4 text-accent-blue" />
          <span>Browse All Sessions</span>
        </Button>
      </div>

      {/* 4 Mission Control KPI Cards with Google Official Theme Shades */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Total Sessions (Google Blue: #4285F4) */}
        <Card className="border border-border-subtle border-t-[5px] border-t-google-blue bg-gradient-to-b from-google-blue/[0.03] via-card to-card hover:shadow-md hover:border-border-subtle/80 transition-all">
          <div className="p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-bold text-text-muted uppercase tracking-wider block truncate">
                  Total Sessions
                </span>
                {statsLoading ? (
                  <Skeleton className="h-9 sm:h-10 w-24 rounded-md mt-1.5" />
                ) : (
                  <div className="text-3xl sm:text-4xl font-extrabold text-text-main font-mono tracking-tight leading-none mt-1.5">
                    {totalSessions.toLocaleString()}
                  </div>
                )}
              </div>
              <div className="w-12 h-12 rounded-xl bg-accent-blue-surface text-accent-blue border border-accent-blue-border flex items-center justify-center shadow-xs shrink-0">
                <MessageSquare className="h-6 w-6" />
              </div>
            </div>
            <p className="text-[11px] text-text-muted font-medium mt-2.5 leading-tight truncate">
              Cross-workspace conversations
            </p>
          </div>
        </Card>

        {/* 2. Active Locks (Google Red: #EA4335) */}
        <Card className="border border-border-subtle border-t-[5px] border-t-google-red bg-gradient-to-b from-google-red/[0.03] via-card to-card hover:shadow-md hover:border-border-subtle/80 transition-all">
          <div className="p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-bold text-text-muted uppercase tracking-wider block truncate">
                  Active Locks
                </span>
                {statsLoading ? (
                  <Skeleton className="h-9 sm:h-10 w-20 rounded-md mt-1.5" />
                ) : (
                  <div className="text-3xl sm:text-4xl font-extrabold text-text-main font-mono tracking-tight leading-none mt-1.5 flex items-center gap-2.5">
                    <span>{activeLocks}</span>
                    {activeLocks > 0 && (
                      <span className="inline-flex rounded-full h-2.5 w-2.5 bg-presence-destructive"></span>
                    )}
                  </div>
                )}
              </div>
              <div className="w-12 h-12 rounded-xl bg-presence-destructive-surface text-presence-destructive border border-presence-destructive-border flex items-center justify-center shadow-xs shrink-0">
                <Radio className="h-6 w-6" />
              </div>
            </div>
            <p className="text-[11px] text-text-muted font-medium mt-2.5 leading-tight truncate">
              {activeLocks > 0 ? 'Live IDE/CLI processes running' : 'All sessions idle'}
            </p>
          </div>
        </Card>

        {/* 3. Step Turns (Google Yellow: #FBBC05) */}
        <Card className="border border-border-subtle border-t-[5px] border-t-google-yellow bg-gradient-to-b from-google-yellow/[0.03] via-card to-card hover:shadow-md hover:border-border-subtle/80 transition-all">
          <div className="p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-bold text-text-muted uppercase tracking-wider block truncate">
                  Turn Steps
                </span>
                {statsLoading ? (
                  <Skeleton className="h-9 sm:h-10 w-24 rounded-md mt-1.5" />
                ) : (
                  <div className="text-3xl sm:text-4xl font-extrabold text-text-main font-mono tracking-tight leading-none mt-1.5">
                    {totalTurns.toLocaleString()}
                  </div>
                )}
              </div>
              <div className="w-12 h-12 rounded-xl bg-presence-warning-surface text-presence-warning border border-presence-warning-border flex items-center justify-center shadow-xs shrink-0">
                <Layers className="h-6 w-6" />
              </div>
            </div>
            <p className="text-[11px] text-text-muted font-medium mt-2.5 leading-tight truncate">
              Indexed interaction turns
            </p>
          </div>
        </Card>

        {/* 4. Workspaces (Google Green: #34A853) */}
        <Card
          onClick={() => navigate('/conversations?view=projects')}
          className="border border-border-subtle border-t-[5px] border-t-google-green bg-gradient-to-b from-google-green/[0.03] via-card to-card hover:shadow-md hover:border-border-subtle/80 transition-all cursor-pointer group"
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
                    {totalProjects}
                  </div>
                )}
              </div>
              <div className="w-12 h-12 rounded-xl bg-presence-active-surface text-presence-active border border-presence-active-border flex items-center justify-center shadow-xs shrink-0 group-hover:scale-105 transition-transform">
                <FolderGit2 className="h-6 w-6" />
              </div>
            </div>
            <p className="text-[11px] text-text-muted font-medium mt-2.5 leading-tight truncate">
              Discovered local projects • Click to view
            </p>
          </div>
        </Card>
      </div>

      {/* Hero Search Bar */}
      <form onSubmit={handleHeroSubmit} className="relative">
        <div className="relative flex items-center">
          <Search className="absolute left-4 h-5 w-5 text-text-muted" />
          <input
            type="text"
            placeholder="Search recent conversations by topic, prompt, or keywords..."
            value={heroSearch}
            onChange={(e) => setHeroSearch(e.target.value)}
            className="w-full h-13 pl-12 pr-28 rounded-xl border border-border-subtle bg-card text-sm text-text-main placeholder:text-text-muted shadow-sm focus:outline-none focus:ring-2 focus:ring-accent-blue/30 focus:border-accent-blue transition-all"
          />
          <Button
            type="submit"
            size="sm"
            className="absolute right-2.5 h-8 px-4 text-xs font-medium"
          >
            Search
          </Button>
        </div>
      </form>

      {/* Recent Activity Section (7-Day Limit, Collapsed to 5 with View More) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-text-main">Recent Activity</h2>
            <span className="text-xs font-mono font-medium text-text-muted">
              Past 7 days
            </span>
          </div>

          <Link
            to="/conversations"
            className="text-xs text-accent-blue hover:text-accent-blue-hover hover:underline flex items-center gap-1 font-medium"
          >
            <span>View All ({allConversations.length})</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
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
            <AnimatePresence initial={false}>
              {displayedChats.map((conv, idx) => {
                const isLocked = Boolean(conv.has_presence_lock || conv.is_locked);
                const stepCount = conv.step_count || 0;
                const projectName = conv.project_name || 'Global';
                const timeAgo = formatRelativeTime(conv.last_modified_time);

                return (
                  <motion.div
                    key={conv.conversation_id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.2, delay: idx * 0.03 }}
                  >
                    <Card
                      onClick={() => navigate(`/conversations/${conv.conversation_id}`)}
                      className="p-4 hover:border-border-subtle/80 hover:shadow-md transition-all cursor-pointer group bg-card border border-border-subtle"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        {/* Title and metadata */}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm font-semibold text-text-main group-hover:text-accent-blue transition-colors truncate">
                              {conv.title || 'Untitled Session'}
                            </h3>

                            {isLocked && (
                              <span className="flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-md bg-presence-active-surface text-presence-active border border-presence-active-border">
                                <span className="h-1.5 w-1.5 rounded-full bg-presence-active inline-block"></span>
                                Active
                              </span>
                            )}
                          </div>

                          {/* Metadata row */}
                          <div className="flex items-center gap-2 text-xs text-text-muted mt-1.5 flex-wrap font-medium">
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#e8f0fe] text-[#1a73e8] border border-[#d2e3fc] text-[11px] font-semibold">
                              <FolderGit2 className="h-3 w-3 shrink-0" />
                              <span>{projectName}</span>
                            </span>
                            <span>•</span>
                            <span>{stepCount} {stepCount === 1 ? 'turn' : 'turns'}</span>
                            <span>•</span>
                            <span className="uppercase">{conv.source === 'ide' ? 'IDE' : 'CLI'}</span>
                          </div>

                          {/* Preview Prompt Snippet */}
                          {conv.first_user_prompt && (
                            <p className="text-xs text-text-muted line-clamp-1 mt-1.5 italic">
                              "{conv.first_user_prompt}"
                            </p>
                          )}
                        </div>

                        {/* Relative Timestamp & Actions */}
                        <div className="flex items-center gap-2 shrink-0 sm:self-center">
                          <span className="text-xs text-text-muted font-mono font-medium mr-1">{timeAgo}</span>

                          {/* Quick copy ID */}
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={(e) => handleCopyId(conv.conversation_id, e)}
                            title="Copy Conversation ID"
                            className="h-8 w-8 text-text-muted hover:text-text-main"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </Button>

                          {/* Copy CLI Resume */}
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={(e) => handleCopyResume(conv.conversation_id, e)}
                            title="Copy CLI Resume Command (agy --conversation)"
                            className="h-8 w-8 text-text-muted hover:text-accent-blue"
                          >
                            <Terminal className="h-3.5 w-3.5" />
                          </Button>

                          {/* Delete conversation */}
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteTarget(conv);
                            }}
                            title="Delete Conversation"
                            className="h-8 w-8 text-text-muted hover:text-presence-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>

                          {/* Go to Transcript */}
                          <Button
                            variant="default"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/conversations/${conv.conversation_id}`);
                            }}
                            className="text-xs gap-1.5 h-8 px-2.5 font-medium shadow-xs"
                          >
                            <span>Open</span>
                            <ArrowRight className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    </Card>
                  </motion.div>
                );
              })}
            </AnimatePresence>

            {/* View More / View Less Spring Toggle Button */}
            {recentChats.length > initialLimit && (
              <div className="pt-2 flex justify-center">
                <Button
                  variant="outline"
                  onClick={() => setShowAllRecent((prev) => !prev)}
                  className="gap-2 text-xs text-text-main hover:text-text-main border-border-subtle hover:bg-surface-hover font-medium"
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
