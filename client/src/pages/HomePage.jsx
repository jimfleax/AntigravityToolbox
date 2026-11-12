import * as React from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { fetchStats, fetchConversations } from '../api/conversations.js';
import { getDynamicGreeting, formatRelativeTime, formatDate } from '../lib/formatters.js';
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/card.jsx';
import { Button } from '../components/ui/button.jsx';
import { Badge } from '../components/ui/badge.jsx';
import { Skeleton } from '../components/ui/skeleton.jsx';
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
  Clock,
  Trash2,
  ExternalLink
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
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-white flex items-center gap-2">
            <span>{greeting}, Developer!</span>
            <span className="inline-block animate-wave origin-bottom-right">👋</span>
          </h1>
          <p className="text-xs md:text-sm text-slate-400 mt-1 flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 text-slate-500" />
            <span>{todayFormatted}</span>
            <span className="text-slate-600">•</span>
            <span>Antigravity Dashboard Mission Control</span>
          </p>
        </div>

        <Button
          onClick={() => navigate('/conversations')}
          variant="secondary"
          className="self-start md:self-auto gap-2 text-xs"
        >
          <MessageSquare className="h-4 w-4 text-blue-400" />
          <span>Browse All Sessions</span>
        </Button>
      </div>

      {/* 4 Mission Control KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Sessions */}
        <Card className="hover:border-blue-500/30 transition-colors">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-slate-400">Total Sessions</CardTitle>
            <div className="p-2 rounded-lg bg-blue-600/10 text-blue-400 border border-blue-500/20">
              <MessageSquare className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            {statsLoading ? (
              <Skeleton className="h-8 w-20" />
            ) : (
              <div className="text-2xl font-bold text-white font-mono">{totalSessions.toLocaleString()}</div>
            )}
            <p className="text-[11px] text-slate-500 mt-1">Cross-workspace conversations</p>
          </CardContent>
        </Card>

        {/* Active Locks */}
        <Card className={activeLocks > 0 ? 'border-emerald-500/30 bg-emerald-500/5' : ''}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-slate-400">Active Locks</CardTitle>
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Radio className="h-4 w-4 animate-pulse" />
            </div>
          </CardHeader>
          <CardContent>
            {statsLoading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <div className="text-2xl font-bold text-white font-mono flex items-center gap-2">
                <span>{activeLocks}</span>
                {activeLocks > 0 && (
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping"></span>
                )}
              </div>
            )}
            <p className="text-[11px] text-slate-500 mt-1">
              {activeLocks > 0 ? 'Live IDE/CLI processes running' : 'All sessions idle'}
            </p>
          </CardContent>
        </Card>

        {/* Step Turns */}
        <Card className="hover:border-purple-500/30 transition-colors">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-slate-400">Turn Steps</CardTitle>
            <div className="p-2 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20">
              <Layers className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            {statsLoading ? (
              <Skeleton className="h-8 w-24" />
            ) : (
              <div className="text-2xl font-bold text-white font-mono">{totalTurns.toLocaleString()}</div>
            )}
            <p className="text-[11px] text-slate-500 mt-1">Indexed interaction turns</p>
          </CardContent>
        </Card>

        {/* Projects */}
        <Card className="hover:border-amber-500/30 transition-colors">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-slate-400">Workspaces</CardTitle>
            <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <FolderGit2 className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            {statsLoading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <div className="text-2xl font-bold text-white font-mono">{totalProjects}</div>
            )}
            <p className="text-[11px] text-slate-500 mt-1">Discovered local projects</p>
          </CardContent>
        </Card>
      </div>

      {/* Hero Search Bar */}
      <form onSubmit={handleHeroSubmit} className="relative">
        <div className="relative flex items-center">
          <Search className="absolute left-4 h-5 w-5 text-slate-400" />
          <input
            type="text"
            placeholder="Search recent conversations by topic, prompt, or keywords..."
            value={heroSearch}
            onChange={(e) => setHeroSearch(e.target.value)}
            className="w-full h-13 pl-12 pr-28 rounded-xl border border-[#2e3343] bg-[#1a1c23] text-sm text-white placeholder:text-slate-500 shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500/80 transition-all"
          />
          <Button
            type="submit"
            size="sm"
            className="absolute right-2.5 h-8 px-3 text-xs bg-blue-600 hover:bg-blue-500 text-white"
          >
            Search
          </Button>
        </div>
      </form>

      {/* Recent Activity Feed (modified within 7 days) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Clock className="h-4 w-4 text-blue-400" />
              <span>Recent Activity Feed</span>
              <span className="text-xs font-normal text-slate-400">(Past 7 days)</span>
            </h2>
            <p className="text-xs text-slate-500">Quickly resume or inspect recently touched sessions</p>
          </div>

          <Link
            to="/conversations"
            className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 font-medium transition-colors"
          >
            <span>View All</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {recentLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-20 w-full rounded-xl" />
            ))}
          </div>
        ) : recentChats.length === 0 ? (
          <Card className="p-8 text-center border-dashed border-[#2e3343] bg-transparent">
            <MessageSquare className="h-8 w-8 text-slate-600 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-400">No active conversations found</p>
            <p className="text-xs text-slate-500 mt-1">Start a conversation using `agy` in your terminal</p>
          </Card>
        ) : (
          <div className="space-y-2.5">
            <AnimatePresence initial={false}>
              {displayedChats.map((conv) => {
                const isLocked = Boolean(conv.has_presence_lock || conv.is_locked);
                return (
                  <motion.div
                    key={conv.conversation_id}
                    layout
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="group rounded-xl border border-[#2e3343] bg-[#1a1c23] hover:bg-[#222530] p-4 transition-all duration-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      {/* Left Details */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          {isLocked && (
                            <Badge variant="success" className="gap-1 text-[10px]">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping"></span>
                              Active
                            </Badge>
                          )}
                          {conv.source && (
                            <Badge variant="secondary" className="uppercase text-[10px]">
                              {conv.source}
                            </Badge>
                          )}
                          {conv.project_name && (
                            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[#16181e] text-slate-300 border border-[#2e3343]">
                              {conv.project_name}
                            </span>
                          )}
                          <span className="text-[11px] text-slate-500 font-mono">
                            {conv.step_count || 0} turns
                          </span>
                          <span className="text-[11px] text-slate-500">
                            • {formatRelativeTime(conv.last_modified_time)}
                          </span>
                        </div>

                        <Link
                          to={`/conversations/${conv.conversation_id}`}
                          className="font-medium text-sm text-white hover:text-blue-400 transition-colors line-clamp-1"
                        >
                          {conv.title || 'Untitled conversation'}
                        </Link>

                        <p className="text-xs text-slate-400 mt-1 line-clamp-1 font-mono">
                          {conv.preview || 'No preview available'}
                        </p>
                      </div>

                      {/* Action Buttons */}
                      <div className="flex items-center gap-1.5 shrink-0 self-start sm:self-center">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={(e) => handleCopyId(conv.conversation_id, e)}
                          title="Copy Conversation ID"
                          className="h-8 px-2 text-xs text-slate-400 hover:text-white"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          <span className="hidden lg:inline ml-1">Copy ID</span>
                        </Button>

                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={(e) => handleCopyResume(conv.conversation_id, e)}
                          title="Copy CLI Resume Command"
                          className="h-8 px-2.5 text-xs text-slate-300 gap-1.5"
                        >
                          <Terminal className="h-3.5 w-3.5 text-blue-400" />
                          <span className="hidden sm:inline">Resume</span>
                        </Button>

                        <Button
                          variant="default"
                          size="sm"
                          onClick={() => navigate(`/conversations/${conv.conversation_id}`)}
                          className="h-8 px-3 text-xs gap-1.5 bg-blue-600 hover:bg-blue-500 text-white"
                        >
                          <span>Transcript</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>

                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteTarget(conv)}
                          title="Delete Session"
                          className="h-8 w-8 text-slate-500 hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>

            {/* Framer Motion Spring Expand/Collapse Toggle */}
            {remainingCount > 0 && !showAllRecent && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="pt-2 text-center"
              >
                <Button
                  variant="outline"
                  onClick={() => setShowAllRecent(true)}
                  className="text-xs gap-2 border-[#2e3343] hover:bg-[#1a1c23] text-slate-300"
                >
                  <ChevronDown className="h-4 w-4" />
                  <span>View {remainingCount} more recent chats</span>
                </Button>
              </motion.div>
            )}

            {showAllRecent && recentChats.length > initialLimit && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="pt-2 text-center"
              >
                <Button
                  variant="outline"
                  onClick={() => setShowAllRecent(false)}
                  className="text-xs gap-2 border-[#2e3343] hover:bg-[#1a1c23] text-slate-300"
                >
                  <ChevronUp className="h-4 w-4" />
                  <span>Collapse recent chats</span>
                </Button>
              </motion.div>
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
          setDeleteTarget(null);
          refetchRecent();
        }}
      />
    </div>
  );
}
