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
          <p className="text-sm md:text-base text-slate-600 mt-3 flex items-center gap-2">
            <b>{todayFormatted}</b>
          </p>
        </div>

        <Button
          onClick={() => navigate('/conversations')}
          variant="secondary"
          className="self-start md:self-auto gap-2 text-xs shadow-xs shrink-0"
        >
          <MessageSquare className="h-4 w-4 text-[#1a73e8]" />
          <span>Browse All Sessions</span>
        </Button>
      </div>

      {/* 4 Mission Control KPI Cards with Google Official Theme Shades */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Total Sessions (Google Blue: #4285F4) */}
        <Card className="border border-[#dadce0] border-t-[5px] border-t-[#4285F4] bg-gradient-to-b from-[#4285F4]/[0.03] via-white to-white hover:shadow-md hover:border-slate-300 transition-all">
          <div className="p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block truncate">
                  Total Sessions
                </span>
                {statsLoading ? (
                  <Skeleton className="h-9 sm:h-10 w-24 rounded-md mt-1.5" />
                ) : (
                  <div className="text-3xl sm:text-4xl font-extrabold text-slate-900 font-mono tracking-tight leading-none mt-1.5">
                    {totalSessions.toLocaleString()}
                  </div>
                )}
              </div>
              <div className="w-12 h-12 rounded-xl bg-[#D2E3FC] text-[#1A73E8] border border-[#AECBFA] flex items-center justify-center shadow-xs shrink-0">
                <MessageSquare className="h-6 w-6" />
              </div>
            </div>
            <p className="text-[11px] text-slate-500 font-medium mt-2.5 leading-tight truncate">
              Cross-workspace conversations
            </p>
          </div>
        </Card>

        {/* 2. Active Locks (Google Red: #EA4335) */}
        <Card className="border border-[#dadce0] border-t-[5px] border-t-[#EA4335] bg-gradient-to-b from-[#EA4335]/[0.03] via-white to-white hover:shadow-md hover:border-slate-300 transition-all">
          <div className="p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block truncate">
                  Active Locks
                </span>
                {statsLoading ? (
                  <Skeleton className="h-9 sm:h-10 w-20 rounded-md mt-1.5" />
                ) : (
                  <div className="text-3xl sm:text-4xl font-extrabold text-slate-900 font-mono tracking-tight leading-none mt-1.5 flex items-center gap-2.5">
                    <span>{activeLocks}</span>
                    {activeLocks > 0 && (
                      <span className="relative flex h-3 w-3">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#EA4335] opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-3 w-3 bg-[#EA4335]"></span>
                      </span>
                    )}
                  </div>
                )}
              </div>
              <div className="w-12 h-12 rounded-xl bg-[#FAD2CF] text-[#EA4335] border border-[#F6AEA9] flex items-center justify-center shadow-xs shrink-0">
                <Radio className="h-6 w-6 animate-pulse" />
              </div>
            </div>
            <p className="text-[11px] text-slate-500 font-medium mt-2.5 leading-tight truncate">
              {activeLocks > 0 ? 'Live IDE/CLI processes running' : 'All sessions idle'}
            </p>
          </div>
        </Card>

        {/* 3. Step Turns (Google Yellow: #FBBC05) */}
        <Card className="border border-[#dadce0] border-t-[5px] border-t-[#FBBC05] bg-gradient-to-b from-[#FBBC05]/[0.03] via-white to-white hover:shadow-md hover:border-slate-300 transition-all">
          <div className="p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block truncate">
                  Turn Steps
                </span>
                {statsLoading ? (
                  <Skeleton className="h-9 sm:h-10 w-24 rounded-md mt-1.5" />
                ) : (
                  <div className="text-3xl sm:text-4xl font-extrabold text-slate-900 font-mono tracking-tight leading-none mt-1.5">
                    {totalTurns.toLocaleString()}
                  </div>
                )}
              </div>
              <div className="w-12 h-12 rounded-xl bg-[#FEEFC3] text-[#B06000] border border-[#FDD663] flex items-center justify-center shadow-xs shrink-0">
                <Layers className="h-6 w-6" />
              </div>
            </div>
            <p className="text-[11px] text-slate-500 font-medium mt-2.5 leading-tight truncate">
              Indexed interaction turns
            </p>
          </div>
        </Card>

        {/* 4. Workspaces (Google Green: #34A853) */}
        <Card className="border border-[#dadce0] border-t-[5px] border-t-[#34A853] bg-gradient-to-b from-[#34A853]/[0.03] via-white to-white hover:shadow-md hover:border-slate-300 transition-all">
          <div className="p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block truncate">
                  Workspaces
                </span>
                {statsLoading ? (
                  <Skeleton className="h-9 sm:h-10 w-20 rounded-md mt-1.5" />
                ) : (
                  <div className="text-3xl sm:text-4xl font-extrabold text-slate-900 font-mono tracking-tight leading-none mt-1.5">
                    {totalProjects}
                  </div>
                )}
              </div>
              <div className="w-12 h-12 rounded-xl bg-[#CEEAD6] text-[#137333] border border-[#A8DAB5] flex items-center justify-center shadow-xs shrink-0">
                <FolderGit2 className="h-6 w-6" />
              </div>
            </div>
            <p className="text-[11px] text-slate-500 font-medium mt-2.5 leading-tight truncate">
              Discovered local projects
            </p>
          </div>
        </Card>
      </div>

      {/* Hero Search Bar */}
      <form onSubmit={handleHeroSubmit} className="relative">
        <div className="relative flex items-center">
          <Search className="absolute left-4 h-5 w-5 text-slate-500" />
          <input
            type="text"
            placeholder="Search recent conversations by topic, prompt, or keywords..."
            value={heroSearch}
            onChange={(e) => setHeroSearch(e.target.value)}
            className="w-full h-13 pl-12 pr-28 rounded-xl border border-[#dadce0] bg-white text-sm text-slate-900 placeholder:text-slate-500 shadow-sm focus:outline-none focus:ring-2 focus:ring-[#1a73e8]/30 focus:border-[#1a73e8] transition-all"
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
            <h2 className="text-base font-semibold text-slate-900">Recent Activity</h2>
            <span className="text-xs font-mono font-medium text-slate-500">
              Past 7 days
            </span>
          </div>

          <Link
            to="/conversations"
            className="text-xs text-[#1a73e8] hover:text-[#1557b0] hover:underline flex items-center gap-1 font-medium"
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
          <Card className="p-8 text-center bg-white border border-[#dadce0]">
            <MessageSquare className="h-10 w-10 text-slate-400 mx-auto mb-2" />
            <h3 className="text-sm font-semibold text-slate-800">No Recent Conversations</h3>
            <p className="text-xs text-slate-600 mt-1 max-w-sm mx-auto">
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
                      className="p-4 hover:border-slate-300 hover:shadow-md transition-all cursor-pointer group bg-white border border-[#dadce0]"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        {/* Title and metadata */}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm font-semibold text-slate-900 group-hover:text-[#1a73e8] transition-colors truncate">
                              {conv.title || 'Untitled Session'}
                            </h3>

                            {isLocked && (
                              <span className="flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-md bg-[#e6f4ea] text-[#137333] border border-[#ceead6]">
                                <span className="h-1.5 w-1.5 rounded-full bg-[#34a853] inline-block"></span>
                                Active
                              </span>
                            )}
                          </div>

                          {/* Metadata row */}
                          <div className="flex items-center gap-2 text-xs text-slate-500 mt-1 flex-wrap font-medium">
                            <span className="text-slate-700 font-medium">{projectName}</span>
                            <span>•</span>
                            <span>{stepCount} {stepCount === 1 ? 'turn' : 'turns'}</span>
                            <span>•</span>
                            <span className="uppercase">{conv.source === 'ide' ? 'IDE' : 'CLI'}</span>
                          </div>

                          {/* Preview Prompt Snippet */}
                          {conv.first_user_prompt && (
                            <p className="text-xs text-slate-700 line-clamp-1 mt-1.5 italic">
                              "{conv.first_user_prompt}"
                            </p>
                          )}
                        </div>

                        {/* Relative Timestamp & Actions */}
                        <div className="flex items-center gap-2 shrink-0 sm:self-center">
                          <span className="text-xs text-slate-500 font-mono font-medium mr-1">{timeAgo}</span>

                          {/* Quick copy ID */}
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={(e) => handleCopyId(conv.conversation_id, e)}
                            title="Copy Conversation ID"
                            className="h-8 w-8 text-slate-500 hover:text-slate-900"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </Button>

                          {/* Copy CLI Resume */}
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={(e) => handleCopyResume(conv.conversation_id, e)}
                            title="Copy CLI Resume Command (agy --conversation)"
                            className="h-8 w-8 text-slate-500 hover:text-[#1a73e8]"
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
                            className="h-8 w-8 text-slate-500 hover:text-[#d93025]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>

                          {/* Go to Transcript */}
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/conversations/${conv.conversation_id}`);
                            }}
                            className="text-xs gap-1 h-8 px-2.5 font-medium"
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
                  className="gap-2 text-xs text-slate-700 hover:text-slate-900 border-[#dadce0] hover:bg-[#f1f3f4] font-medium"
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
