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
import { cn } from '../lib/utils.js';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem
} from '../components/ui/select.jsx';
import { DeleteModal } from '../components/modals/DeleteModal.jsx';
import { PaginationControls } from '../components/ui/pagination.jsx';
import {
  Search,
  MessageSquare,
  Terminal,
  Trash2,
  Copy,
  Play,
  ArrowRight,
  GitBranch,
  X,
  FolderGit2,
  Laptop,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  RotateCcw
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

  const hasActiveFilters = Boolean(
    search ||
    project ||
    source ||
    status ||
    nesting ||
    order === 'asc' ||
    (sort && sort !== 'last_modified_time')
  );

  return (
    <div className="space-y-6 pb-12">
      {/* Title & Stats */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <span>Conversations</span>
            <span className="text-sm font-normal text-slate-500">
              ({pagination.total} total)
            </span>
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Browse, search, and manage cross-workspace agent conversations
          </p>
        </div>
      </div>

      {/* Sticky Filter Toolbar */}
      <div className="sticky top-0 z-20 rounded-xl border border-[#dadce0] bg-white/95 backdrop-blur-md p-3.5 sm:p-4 shadow-sm space-y-3">
        {/* Row 1: Search Bar, Project Filter, Unified Sort & Direction Arrow Toggle */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              type="text"
              placeholder="Search by title, prompt, or turn contents..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pl-9 pr-8 h-9 text-xs bg-white border-[#dadce0] text-slate-900 placeholder:text-slate-400 rounded-lg shadow-xs focus:border-[#1a73e8]"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setFilter('search', '');
                }}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer p-0.5"
                title="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
            {/* Project Filter */}
            <div className="w-full sm:w-44 md:w-48 lg:w-52">
              <Select
                value={project}
                onValueChange={(val) => setFilter('project', val)}
              >
                <SelectTrigger className="h-9 text-xs bg-white border-[#dadce0] rounded-lg shadow-xs hover:border-slate-300">
                  <div className="flex items-center gap-1.5 truncate">
                    <FolderGit2 className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                    <SelectValue placeholder="All Projects" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">All Projects</SelectItem>
                  {projectList.map((p) => (
                    <SelectItem key={p.project_id || p.name} value={p.name}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Sleek Sort Field & Arrow Direction Toggle */}
            <div className="flex items-center rounded-lg border border-[#dadce0] bg-white shadow-xs divide-x divide-[#dadce0] h-9 shrink-0">
              <Select value={sort} onValueChange={(val) => setFilter('sort', val)}>
                <SelectTrigger className="border-0 shadow-none h-full px-3 text-xs bg-transparent hover:bg-[#f8f9fa] rounded-none rounded-l-lg focus:ring-0 w-36 sm:w-40">
                  <span className="text-slate-500 mr-1.5 hidden sm:inline">Sort:</span>
                  <SelectValue placeholder="Sort By" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="last_modified_time">Last Active</SelectItem>
                  <SelectItem value="step_count">Turn Count</SelectItem>
                  <SelectItem value="last_user_input_time">User Input Time</SelectItem>
                  <SelectItem value="title">Title</SelectItem>
                </SelectContent>
              </Select>

              <button
                type="button"
                onClick={() => setFilter('order', order === 'desc' ? 'asc' : 'desc')}
                title={
                  order === 'desc'
                    ? 'Sort: Descending (newest/highest first). Click for Ascending'
                    : 'Sort: Ascending (oldest/lowest first). Click for Descending'
                }
                className={cn(
                  'h-full px-2.5 flex items-center justify-center transition-colors cursor-pointer rounded-r-lg group',
                  order === 'asc'
                    ? 'bg-[#e8f0fe] text-[#1a73e8]'
                    : 'text-slate-600 hover:bg-[#f1f3f4] hover:text-[#1a73e8]'
                )}
                aria-label={`Toggle sort order, currently ${order === 'desc' ? 'descending' : 'ascending'}`}
              >
                {order === 'desc' ? (
                  <ArrowDownWideNarrow className="h-4 w-4 transition-transform group-hover:scale-110" />
                ) : (
                  <ArrowUpNarrowWide className="h-4 w-4 transition-transform group-hover:scale-110" />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Row 2: Status, Source, Type Segmented Groups */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#dadce0]/60">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs">
            {/* Status Segmented Control */}
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 font-medium text-[11px]">Status:</span>
              <div className="inline-flex p-0.5 rounded-lg bg-[#f1f3f4] border border-[#dadce0]/70">
                {[
                  { id: '', label: 'All' },
                  { id: 'active', label: 'Active', hasDot: true },
                  { id: 'completed', label: 'Completed' }
                ].map((item) => {
                  const isActive = status === item.id;
                  return (
                    <button
                      key={item.id || 'all'}
                      type="button"
                      onClick={() => setFilter('status', item.id)}
                      className={cn(
                        'px-2.5 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer flex items-center gap-1.5',
                        isActive
                          ? 'bg-white text-slate-900 shadow-xs font-semibold'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                      )}
                    >
                      {item.hasDot && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#34a853] inline-block" />
                      )}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Source Segmented Control */}
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 font-medium text-[11px]">Source:</span>
              <div className="inline-flex p-0.5 rounded-lg bg-[#f1f3f4] border border-[#dadce0]/70">
                {[
                  { id: '', label: 'All' },
                  { id: 'cli', label: 'CLI', icon: Terminal },
                  { id: 'ide', label: 'IDE', icon: Laptop }
                ].map((item) => {
                  const isActive = source === item.id;
                  const IconComp = item.icon;
                  return (
                    <button
                      key={item.id || 'all'}
                      type="button"
                      onClick={() => setFilter('source', item.id)}
                      className={cn(
                        'px-2.5 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer flex items-center gap-1.5',
                        isActive
                          ? 'bg-white text-slate-900 shadow-xs font-semibold'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                      )}
                    >
                      {IconComp && <IconComp className="h-3 w-3 text-slate-500" />}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Nesting / Type Segmented Control */}
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 font-medium text-[11px]">Type:</span>
              <div className="inline-flex p-0.5 rounded-lg bg-[#f1f3f4] border border-[#dadce0]/70">
                {[
                  { id: '', label: 'All' },
                  { id: 'root', label: 'Root Sessions' },
                  { id: 'subagent', label: 'Subagents', icon: GitBranch }
                ].map((item) => {
                  const isActive = nesting === item.id;
                  const IconComp = item.icon;
                  return (
                    <button
                      key={item.id || 'all'}
                      type="button"
                      onClick={() => setFilter('nesting', item.id)}
                      className={cn(
                        'px-2.5 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer flex items-center gap-1.5',
                        isActive
                          ? 'bg-white text-slate-900 shadow-xs font-semibold'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                      )}
                    >
                      {IconComp && <IconComp className="h-3 w-3 text-purple-600" />}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Reset All Filters Button */}
          {hasActiveFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={clearAllFilters}
              className="h-7 px-2 text-[11px] text-slate-600 hover:text-[#d93025] hover:bg-red-50 gap-1 font-medium transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset all</span>
            </Button>
          )}
        </div>

        {/* Row 3: Active Filters Summary Chips */}
        {hasActiveFilters && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#dadce0]/60">
            <span className="text-[11px] text-slate-500 font-medium mr-0.5">Active filters:</span>

            {search && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#e8f0fe] text-[#1a73e8] border border-[#d2e3fc] text-xs font-medium">
                <span>Search: "{search}"</span>
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setFilter('search', '');
                  }}
                  className="hover:text-[#1557b0] cursor-pointer p-0.5"
                  title="Remove search filter"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}

            {project && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#e8f0fe] text-[#1a73e8] border border-[#d2e3fc] text-xs font-medium">
                <span>Project: {project}</span>
                <button
                  type="button"
                  onClick={() => setFilter('project', '')}
                  className="hover:text-[#1557b0] cursor-pointer p-0.5"
                  title="Remove project filter"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}

            {status && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#e8f0fe] text-[#1a73e8] border border-[#d2e3fc] text-xs font-medium">
                <span>Status: {status === 'active' ? 'Active' : 'Completed'}</span>
                <button
                  type="button"
                  onClick={() => setFilter('status', '')}
                  className="hover:text-[#1557b0] cursor-pointer p-0.5"
                  title="Remove status filter"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}

            {source && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#e8f0fe] text-[#1a73e8] border border-[#d2e3fc] text-xs font-medium">
                <span>Source: {source.toUpperCase()}</span>
                <button
                  type="button"
                  onClick={() => setFilter('source', '')}
                  className="hover:text-[#1557b0] cursor-pointer p-0.5"
                  title="Remove source filter"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}

            {nesting && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#e8f0fe] text-[#1a73e8] border border-[#d2e3fc] text-xs font-medium">
                <span>Type: {nesting === 'root' ? 'Root Only' : 'Subagents'}</span>
                <button
                  type="button"
                  onClick={() => setFilter('nesting', '')}
                  className="hover:text-[#1557b0] cursor-pointer p-0.5"
                  title="Remove type filter"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}

            {order === 'asc' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-xs font-medium">
                <span>Order: Ascending</span>
                <button
                  type="button"
                  onClick={() => setFilter('order', 'desc')}
                  className="hover:text-amber-900 cursor-pointer p-0.5"
                  title="Reset to default descending order"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}

            {sort !== 'last_modified_time' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium">
                <span>
                  Sorted: {sort === 'step_count' ? 'Turn Count' : sort === 'title' ? 'Title' : 'User Input Time'}
                </span>
                <button
                  type="button"
                  onClick={() => setFilter('sort', 'last_modified_time')}
                  className="hover:text-slate-900 cursor-pointer p-0.5"
                  title="Reset to default sort (Last Active)"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}
          </div>
        )}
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
            <Button
              variant="outline"
              size="sm"
              onClick={clearAllFilters}
              className="mt-4 text-xs font-medium gap-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5 text-slate-500" />
              <span>Clear All Filters</span>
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
                    {/* Header with Title and Relevant Status Badges */}
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <h2 className="text-base font-semibold text-slate-900 group-hover:text-[#1a73e8] transition-colors truncate">
                        {conv.title || 'Untitled Session'}
                      </h2>

                      {isLocked && (
                        <span className="flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-md bg-[#e6f4ea] text-[#137333] border border-[#ceead6]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#34a853] inline-block"></span>
                          Active Lock
                        </span>
                      )}

                      {conv.parent_id && (
                        <span className="flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200">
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

                    {/* Clean Metadata Row */}
                    <div className="flex items-center gap-3 text-xs text-slate-500 mt-2 flex-wrap font-medium">
                      <span className="text-slate-700 font-medium">{projectName}</span>
                      <span>•</span>
                      <span>{stepCount} {stepCount === 1 ? 'turn' : 'turns'}</span>
                      <span>•</span>
                      <span className="uppercase">{conv.source === 'ide' ? 'IDE' : 'CLI'}</span>
                      <span>•</span>
                      <span className="font-mono">ID: {conv.conversation_id.slice(0, 8)}...</span>
                      <span>•</span>
                      <span>{timeAgo}</span>
                      {hasSubagents && (
                        <>
                          <span>•</span>
                          <span className="text-purple-700 flex items-center gap-1 font-semibold">
                            <GitBranch className="h-3.5 w-3.5" />
                            {conv.subagent_count} {conv.subagent_count === 1 ? 'subagent' : 'subagents'}
                          </span>
                        </>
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

      {/* Sleek Redesigned Pagination Controls */}
      {pagination.total > 0 && (
        <PaginationControls
          page={pagination.page}
          totalPages={pagination.totalPages}
          total={pagination.total}
          pageSize={pagination.pageSize}
          onPageChange={(p) => setFilter('page', String(p))}
          onPageSizeChange={(size) => setFilter('pageSize', String(size))}
        />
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
