import * as React from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { fetchConversations } from '../api/conversations.js';
import { fetchProjects } from '../api/projects.js';
import { launchConversation } from '../api/operations.js';
import { formatRelativeTime } from '../lib/formatters.js';
import { Card } from '../components/ui/card.jsx';
import { Button } from '../components/ui/button.jsx';
import { Input } from '../components/ui/input.jsx';
import { Badge } from '../components/ui/badge.jsx';
import { Skeleton } from '../components/ui/skeleton.jsx';
import { useToast } from '../components/ui/toast.jsx';
import { DeleteModal } from '../components/modals/DeleteModal.jsx';
import {
  Search,
  Filter,
  MessageSquare,
  Terminal,
  Radio,
  Layers,
  Trash2,
  Copy,
  Play,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  X,
  ExternalLink
} from 'lucide-react';

export function ConversationsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();

  const [deleteTarget, setDeleteTarget] = React.useState(null);
  const [launchingId, setLaunchingId] = React.useState(null);

  // Filters from URL or defaults
  const page = Number(searchParams.get('page')) || 1;
  const pageSize = Number(searchParams.get('pageSize')) || 15;
  const search = searchParams.get('search') || '';
  const project = searchParams.get('project') || '';
  const source = searchParams.get('source') || '';
  const status = searchParams.get('status') || '';
  const nesting = searchParams.get('nesting') || '';
  const sort = searchParams.get('sort') || 'last_modified_time';
  const order = searchParams.get('order') || 'desc';

  // Debounced search state
  const [searchInput, setSearchInput] = React.useState(search);

  React.useEffect(() => {
    const handler = setTimeout(() => {
      if (searchInput !== search) {
        setFilter('search', searchInput);
      }
    }, 300);
    return () => clearTimeout(handler);
  }, [searchInput]);

  const setFilter = (key, value) => {
    const next = new URLSearchParams(searchParams);
    if (value && value !== 'all') {
      next.set(key, value);
    } else {
      next.delete(key);
    }
    // Reset page to 1 on any filter change except page
    if (key !== 'page') {
      next.set('page', '1');
    }
    setSearchParams(next);
  };

  const clearAllFilters = () => {
    setSearchInput('');
    setSearchParams(new URLSearchParams());
  };

  // Fetch projects list
  const { data: projectsData } = useQuery({
    queryKey: ['projects'],
    queryFn: fetchProjects
  });

  const projectList = projectsData?.projects || [];

  // Query conversations
  const queryParams = {
    page,
    pageSize,
    search: search.trim() || undefined,
    project: project || undefined,
    source: source || undefined,
    status: status || undefined,
    nesting: nesting || undefined,
    sort,
    order
  };

  const { data: convData, isLoading, refetch } = useQuery({
    queryKey: ['conversations', queryParams],
    queryFn: () => fetchConversations(queryParams),
    refetchInterval: 5000
  });

  const conversations = convData?.data || [];
  const pagination = convData?.pagination || { total: 0, page: 1, pageSize: 15, totalPages: 1 };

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

  const handleLaunch = async (id, e) => {
    e.stopPropagation();
    setLaunchingId(id);
    try {
      const res = await launchConversation(id);
      showSuccess('Terminal launched', res.command || `Resumed ${id.slice(0, 8)}`);
    } catch (err) {
      showError('Launch failed', err.message);
    } finally {
      setLaunchingId(null);
    }
  };

  const hasActiveFilters = Boolean(search || project || source || status || nesting);

  return (
    <div className="space-y-6 pb-12">
      {/* Title & Stats */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <span>Conversations</span>
            <span className="text-xs font-mono font-medium px-2 py-0.5 rounded-full bg-[#1a1c23] border border-[#2e3343] text-slate-400">
              {pagination.total} total
            </span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Browse, search, and manage cross-workspace agent conversations
          </p>
        </div>

        {hasActiveFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={clearAllFilters}
            className="text-xs text-slate-400 hover:text-white gap-1 self-start sm:self-auto"
          >
            <X className="h-3.5 w-3.5" />
            <span>Clear filters</span>
          </Button>
        )}
      </div>

      {/* Sticky Filter Toolbar */}
      <div className="sticky top-16 z-20 rounded-xl border border-[#2e3343] bg-[#16181e]/90 backdrop-blur-md p-4 shadow-lg space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          {/* Search Input */}
          <div className="md:col-span-5 relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              type="text"
              placeholder="Search by title, preview, or prompt..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
            {searchInput && (
              <button
                onClick={() => setSearchInput('')}
                className="absolute right-3 top-2.5 text-slate-500 hover:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Project Filter */}
          <div className="md:col-span-3">
            <select
              value={project}
              onChange={(e) => setFilter('project', e.target.value)}
              className="w-full h-9 rounded-lg border border-[#2e3343] bg-[#1a1c23] px-3 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            >
              <option value="">All Projects</option>
              {projectList.map((p) => (
                <option key={p.project_id || p.name} value={p.name}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Sort By & Order */}
          <div className="md:col-span-4 flex items-center gap-2">
            <select
              value={sort}
              onChange={(e) => setFilter('sort', e.target.value)}
              className="w-full h-9 rounded-lg border border-[#2e3343] bg-[#1a1c23] px-3 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            >
              <option value="last_modified_time">Last Active</option>
              <option value="step_count">Turn Count</option>
              <option value="last_user_input_time">User Input Time</option>
              <option value="title">Title</option>
            </select>

            <select
              value={order}
              onChange={(e) => setFilter('order', e.target.value)}
              className="w-24 h-9 rounded-lg border border-[#2e3343] bg-[#1a1c23] px-3 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            >
              <option value="desc">Desc</option>
              <option value="asc">Asc</option>
            </select>
          </div>
        </div>

        {/* Second Filter Row: Source pills, Status select, Nesting pills */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[#2e3343]/60 text-xs">
          {/* Source Pills */}
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 text-[11px] mr-1">Source:</span>
            {['', 'cli', 'ide'].map((s) => (
              <button
                key={s || 'all'}
                onClick={() => setFilter('source', s)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  source === s
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#1a1c23] text-slate-400 hover:text-white border border-[#2e3343]'
                }`}
              >
                {s === '' ? 'All' : s.toUpperCase()}
              </button>
            ))}
          </div>

          {/* Nesting Pills */}
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 text-[11px] mr-1">Hierarchy:</span>
            {[
              { id: '', label: 'All' },
              { id: 'root', label: 'Root Only' },
              { id: 'subagent', label: 'Subagents' }
            ].map((n) => (
              <button
                key={n.id || 'all'}
                onClick={() => setFilter('nesting', n.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  nesting === n.id
                    ? 'bg-purple-600 text-white'
                    : 'bg-[#1a1c23] text-slate-400 hover:text-white border border-[#2e3343]'
                }`}
              >
                {n.label}
              </button>
            ))}
          </div>

          {/* Status Select */}
          <div className="flex items-center gap-2">
            <span className="text-slate-500 text-[11px]">Status:</span>
            <select
              value={status}
              onChange={(e) => setFilter('status', e.target.value)}
              className="h-7 rounded-md border border-[#2e3343] bg-[#1a1c23] px-2 text-xs text-slate-300 focus:outline-none"
            >
              <option value="">All Statuses</option>
              <option value="CASCADE_RUN_STATUS_RUNNING">Running</option>
              <option value="CASCADE_RUN_STATUS_IDLE">Idle</option>
              <option value="killed">Killed / Aborted</option>
            </select>
          </div>
        </div>
      </div>

      {/* Conversations Card List */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-28 w-full rounded-xl" />
          ))}
        </div>
      ) : conversations.length === 0 ? (
        <Card className="p-12 text-center border-dashed border-[#2e3343] bg-transparent">
          <MessageSquare className="h-10 w-10 text-slate-600 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-slate-300">No conversations found</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            Try adjusting your search query, filters, or active workspace settings.
          </p>
          {hasActiveFilters && (
            <Button variant="outline" size="sm" onClick={clearAllFilters} className="mt-4 text-xs">
              Clear All Filters
            </Button>
          )}
        </Card>
      ) : (
        <div className="space-y-3">
          {conversations.map((conv) => {
            const isLocked = Boolean(conv.has_presence_lock || conv.is_locked);
            const isSubagent = conv.nesting_depth > 0 || Boolean(conv.parent_conversation_id);

            return (
              <div
                key={conv.conversation_id}
                className="group rounded-xl border border-[#2e3343] bg-[#1a1c23] hover:bg-[#20232c] hover:border-slate-600/70 p-4 transition-all duration-200 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                {/* Details Section */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1.5">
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

                    {isSubagent && (
                      <Badge variant="purple" className="text-[10px] gap-1">
                        <GitBranch className="h-3 w-3" />
                        <span>Subagent (Depth {conv.nesting_depth})</span>
                      </Badge>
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
                    className="font-semibold text-sm text-white group-hover:text-blue-400 transition-colors line-clamp-1"
                  >
                    {conv.title || 'Untitled conversation'}
                  </Link>

                  <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                    {conv.preview || 'No preview available'}
                  </p>

                  <div className="flex items-center gap-2 mt-2">
                    <span className="font-mono text-[10px] text-slate-500 truncate max-w-xs">
                      ID: {conv.conversation_id}
                    </span>
                  </div>
                </div>

                {/* Operations Toolbar */}
                <div className="flex items-center gap-1.5 shrink-0 self-start md:self-center flex-wrap">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={(e) => handleCopyId(conv.conversation_id, e)}
                    title="Copy ID"
                    className="h-8 px-2 text-xs text-slate-400 hover:text-white"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span className="hidden xl:inline ml-1">ID</span>
                  </Button>

                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={(e) => handleCopyResume(conv.conversation_id, e)}
                    title="Copy Resume Command"
                    className="h-8 px-2.5 text-xs text-slate-300 gap-1.5"
                  >
                    <Terminal className="h-3.5 w-3.5 text-blue-400" />
                    <span className="hidden sm:inline">Resume</span>
                  </Button>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={(e) => handleLaunch(conv.conversation_id, e)}
                    disabled={launchingId === conv.conversation_id}
                    title="Launch in Terminal"
                    className="h-8 px-2.5 text-xs gap-1.5 border-[#2e3343] hover:bg-[#2a2e3d] text-slate-300"
                  >
                    <Play className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="hidden sm:inline">Launch</span>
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
                    title="Delete Conversation"
                    className="h-8 w-8 text-slate-500 hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Footer */}
      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-between pt-4 border-t border-[#2e3343] text-xs text-slate-400">
          <div>
            Showing <span className="font-semibold text-white">{(page - 1) * pageSize + 1}</span> to{' '}
            <span className="font-semibold text-white">
              {Math.min(page * pageSize, pagination.total)}
            </span>{' '}
            of <span className="font-semibold text-white">{pagination.total}</span> sessions
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setFilter('page', String(page - 1))}
              className="h-8 gap-1 text-xs"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Previous</span>
            </Button>

            <span className="font-mono text-xs px-2">
              Page {page} of {pagination.totalPages}
            </span>

            <Button
              variant="outline"
              size="sm"
              disabled={page >= pagination.totalPages}
              onClick={() => setFilter('page', String(page + 1))}
              className="h-8 gap-1 text-xs"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <DeleteModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        conversation={deleteTarget}
        onSuccess={() => {
          setDeleteTarget(null);
          refetch();
        }}
      />
    </div>
  );
}
