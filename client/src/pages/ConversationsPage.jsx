import * as React from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { fetchConversations } from '../api/conversations.js';
import { fetchProjects } from '../api/projects.js';
import { launchConversation } from '../api/operations.js';
import { formatRelativeTime } from '../lib/formatters.js';
import { Card } from '../components/ui/card.jsx';
import { Button } from '../components/ui/button.jsx';
import { Input } from '../components/ui/input.jsx';
import { Skeleton } from '../components/ui/skeleton.jsx';
import { useToast } from '../components/ui/toast.jsx';
import { DeleteModal } from '../components/modals/DeleteModal.jsx';
import {
  Search,
  MessageSquare,
  Terminal,
  Trash2,
  Copy,
  Play,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  X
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

  const handleLaunchTerminal = async (id, e) => {
    e.stopPropagation();
    setLaunchingId(id);
    try {
      const res = await launchConversation(id);
      if (res.success) {
        showSuccess('Launched in terminal', res.command || `agy --conversation ${id}`);
      }
    } catch (err) {
      showError('Could not launch terminal', err.message);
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
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <span>Conversations</span>
            <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-full bg-[#f1f3f4] border border-[#dadce0] text-slate-700">
              {pagination.total} total
            </span>
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Browse, search, and manage cross-workspace agent conversations
          </p>
        </div>

        {hasActiveFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={clearAllFilters}
            className="text-xs text-slate-700 hover:text-slate-900 gap-1 self-start sm:self-auto font-medium"
          >
            <X className="h-3.5 w-3.5" />
            <span>Clear filters</span>
          </Button>
        )}
      </div>

      {/* Sticky Filter Toolbar */}
      <div className="sticky top-16 z-20 rounded-xl border border-[#dadce0] bg-white/95 backdrop-blur-md p-4 shadow-sm space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          {/* Search Input */}
          <div className="md:col-span-5 relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <Input
              type="text"
              placeholder="Search by title, preview, or prompt..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pl-9 h-9 text-xs bg-white border-[#dadce0] text-slate-900 placeholder:text-slate-500"
            />
            {searchInput && (
              <button
                onClick={() => setSearchInput('')}
                className="absolute right-3 top-2.5 text-slate-500 hover:text-slate-700 cursor-pointer"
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
              className="w-full h-9 rounded-lg border border-[#dadce0] bg-white px-3 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1a73e8]/30 focus:border-[#1a73e8]"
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
              className="w-full h-9 rounded-lg border border-[#dadce0] bg-white px-3 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1a73e8]/30 focus:border-[#1a73e8]"
            >
              <option value="last_modified_time">Last Active</option>
              <option value="step_count">Turn Count</option>
              <option value="last_user_input_time">User Input Time</option>
              <option value="title">Title</option>
            </select>

            <select
              value={order}
              onChange={(e) => setFilter('order', e.target.value)}
              className="w-24 h-9 rounded-lg border border-[#dadce0] bg-white px-3 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1a73e8]/30 focus:border-[#1a73e8]"
            >
              <option value="desc">Desc</option>
              <option value="asc">Asc</option>
            </select>
          </div>
        </div>

        {/* Second Filter Row: Source pills, Status select, Nesting pills */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[#dadce0]/70 text-xs">
          {/* Source Pills */}
          <div className="flex items-center gap-1.5">
            <span className="text-slate-600 font-medium text-[11px] mr-1">Source:</span>
            {['', 'cli', 'ide'].map((s) => (
              <button
                key={s || 'all'}
                onClick={() => setFilter('source', s)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  source === s
                    ? 'bg-[#1a73e8] text-white shadow-xs'
                    : 'bg-[#f1f3f4] text-slate-700 hover:bg-[#e8eaed] hover:text-slate-900 border border-[#dadce0]'
                }`}
              >
                {s === '' ? 'All' : s.toUpperCase()}
              </button>
            ))}
          </div>

          {/* Nesting Pills */}
          <div className="flex items-center gap-1.5">
            <span className="text-slate-600 font-medium text-[11px] mr-1">Nesting:</span>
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
                    ? 'bg-[#1a73e8] text-white shadow-xs'
                    : 'bg-[#f1f3f4] text-slate-700 hover:bg-[#e8eaed] hover:text-slate-900 border border-[#dadce0]'
                }`}
              >
                {n.label}
              </button>
            ))}
          </div>

          {/* Status Select */}
          <div className="flex items-center gap-2">
            <span className="text-slate-600 font-medium text-[11px]">Status:</span>
            <select
              value={status}
              onChange={(e) => setFilter('status', e.target.value)}
              className="h-7.5 rounded-md border border-[#dadce0] bg-white px-2 text-xs text-slate-800 focus:outline-none"
            >
              <option value="">All Statuses</option>
              <option value="active">Active Sessions</option>
              <option value="completed">Completed</option>
            </select>
          </div>
        </div>
      </div>

      {/* Conversations Feed */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <Card key={i} className="p-5 space-y-3 bg-white border border-[#dadce0]">
              <div className="flex justify-between items-center">
                <Skeleton className="h-5 w-1/3" />
                <Skeleton className="h-4 w-20" />
              </div>
              <Skeleton className="h-4 w-3/4" />
              <div className="flex gap-2">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-4 w-16" />
              </div>
            </Card>
          ))}
        </div>
      ) : conversations.length === 0 ? (
        <Card className="p-12 text-center bg-white border border-[#dadce0]">
          <MessageSquare className="h-10 w-10 text-slate-400 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-slate-800">No Conversations Found</h3>
          <p className="text-xs text-slate-600 mt-1 max-w-sm mx-auto">
            {hasActiveFilters
              ? 'No conversations match the currently applied filters. Try adjusting or clearing search terms.'
              : 'No Antigravity conversations cataloged in database.'}
          </p>
          {hasActiveFilters && (
            <Button variant="outline" size="sm" onClick={clearAllFilters} className="mt-4 text-xs font-medium">
              Clear All Filters
            </Button>
          )}
        </Card>
      ) : (
        <div className="space-y-3">
          {conversations.map((conv) => {
            const isLocked = Boolean(conv.has_presence_lock || conv.is_locked);
            const stepCount = conv.step_count || 0;
            const projectName = conv.project_name || 'Global';
            const timeAgo = formatRelativeTime(conv.last_modified_time);
            const hasSubagents = conv.subagent_count > 0;

            return (
              <Card
                key={conv.conversation_id}
                onClick={() => navigate(`/conversations/${conv.conversation_id}`)}
                className="p-5 hover:border-slate-300 hover:shadow-md transition-all cursor-pointer group bg-white border border-[#dadce0]"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    {/* Header Chips */}
                    <div className="flex items-center gap-2 flex-wrap mb-1.5">
                      <h2 className="text-base font-semibold text-slate-900 group-hover:text-[#1a73e8] transition-colors truncate">
                        {conv.title || 'Untitled Session'}
                      </h2>

                      {isLocked && (
                        <span className="flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#e6f4ea] text-[#137333] border border-[#ceead6]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#34a853] animate-ping inline-block"></span>
                          Active Lock
                        </span>
                      )}

                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#f1f3f4] text-slate-700 border border-[#dadce0]">
                        {projectName}
                      </span>

                      <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                        {stepCount} {stepCount === 1 ? 'turn' : 'turns'}
                      </span>

                      <span className="text-[10px] uppercase font-mono font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                        {conv.source === 'ide' ? 'IDE' : 'CLI'}
                      </span>

                      {conv.parent_id && (
                        <span className="flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200">
                          <GitBranch className="h-3 w-3" />
                          Subagent
                        </span>
                      )}
                    </div>

                    {/* First user prompt preview */}
                    {conv.first_user_prompt && (
                      <p className="text-xs text-slate-700 line-clamp-2 my-2 italic bg-[#f8f9fa] p-2.5 rounded-lg border border-[#dadce0]">
                        "{conv.first_user_prompt}"
                      </p>
                    )}

                    {/* Metadata & Subagent Indicator */}
                    <div className="flex items-center gap-4 text-xs text-slate-600 mt-2 flex-wrap font-mono font-medium">
                      <span>ID: {conv.conversation_id.slice(0, 8)}...</span>
                      <span>Modified: {timeAgo}</span>
                      {hasSubagents && (
                        <span className="text-purple-700 flex items-center gap-1 font-sans font-semibold">
                          <GitBranch className="h-3.5 w-3.5" />
                          {conv.subagent_count} {conv.subagent_count === 1 ? 'subagent' : 'subagents'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Actions Column */}
                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#dadce0]">
                    <div className="flex items-center gap-1">
                      {/* Copy ID */}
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
                        title="Copy Resume Command"
                        className="h-8 w-8 text-slate-500 hover:text-[#1a73e8]"
                      >
                        <Terminal className="h-3.5 w-3.5" />
                      </Button>

                      {/* Launch Terminal */}
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={(e) => handleLaunchTerminal(conv.conversation_id, e)}
                        title="Launch in Terminal"
                        disabled={launchingId === conv.conversation_id}
                        className="h-8 w-8 text-slate-500 hover:text-[#137333]"
                      >
                        <Play className="h-3.5 w-3.5" />
                      </Button>

                      {/* Delete */}
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteTarget(conv);
                        }}
                        title="Delete Session"
                        className="h-8 w-8 text-slate-500 hover:text-[#d93025]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>

                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/conversations/${conv.conversation_id}`);
                      }}
                      className="text-xs gap-1 h-8 px-3 font-medium"
                    >
                      <span>View Transcript</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Pagination Footer */}
      {pagination.totalPages > 1 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-[#dadce0]">
          <div className="text-xs text-slate-600 font-mono font-medium">
            Showing {(pagination.page - 1) * pagination.pageSize + 1}–
            {Math.min(pagination.page * pagination.pageSize, pagination.total)} of {pagination.total} conversations
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              disabled={pagination.page <= 1}
              onClick={() => setFilter('page', String(pagination.page - 1))}
              className="h-8 px-2.5 text-xs gap-1 font-medium"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Prev</span>
            </Button>

            <span className="text-xs font-mono font-medium px-3 py-1 bg-white rounded-md border border-[#dadce0] text-slate-800">
              Page {pagination.page} / {pagination.totalPages}
            </span>

            <Button
              variant="outline"
              size="sm"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setFilter('page', String(pagination.page + 1))}
              className="h-8 px-2.5 text-xs gap-1 font-medium"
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
          refetch();
        }}
      />
    </div>
  );
}
