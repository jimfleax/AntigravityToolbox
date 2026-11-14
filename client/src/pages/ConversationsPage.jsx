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
import { ProjectCard } from '../components/projects/ProjectCard.jsx';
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

  // View mode: 'conversations' is default; toggleable to 'projects'
  const viewMode = searchParams.get('view') === 'projects' ? 'projects' : 'conversations';

  // ----------------------------------------------------
  // CONVERSATIONS VIEW STATE & FILTERS
  // ----------------------------------------------------
  const page = Number(searchParams.get('page')) || 1;
  const pageSize = Number(searchParams.get('pageSize')) || 15;
  const search = searchParams.get('search') || '';
  const project = searchParams.get('project') || '';
  const source = searchParams.get('source') || '';
  const status = searchParams.get('status') || '';
  const nesting = searchParams.get('nesting') || '';
  const sort = searchParams.get('sort') || 'last_modified_time';
  const order = searchParams.get('order') || 'desc';

  const [searchInput, setSearchInput] = React.useState(search);

  React.useEffect(() => {
    setSearchInput(search);
  }, [search]);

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
    if (key !== 'page') {
      next.set('page', '1');
    }
    setSearchParams(next);
  };

  const clearAllFilters = () => {
    setSearchInput('');
    const next = new URLSearchParams();
    if (viewMode === 'projects') {
      next.set('view', 'projects');
    }
    setSearchParams(next);
  };

  // ----------------------------------------------------
  // PROJECTS VIEW STATE & FILTERS
  // ----------------------------------------------------
  const pPage = Number(searchParams.get('pPage')) || 1;
  const pPageSize = Number(searchParams.get('pPageSize')) || 12;
  const pSearch = searchParams.get('pSearch') || '';
  const pSort = searchParams.get('pSort') || 'conversations';
  const pOrder = searchParams.get('pOrder') || 'desc';
  const pActivity = searchParams.get('pActivity') || 'all';
  const pType = searchParams.get('pType') || 'all';

  const [projectSearchInput, setProjectSearchInput] = React.useState(pSearch);

  React.useEffect(() => {
    setProjectSearchInput(pSearch);
  }, [pSearch]);

  React.useEffect(() => {
    const handler = setTimeout(() => {
      if (projectSearchInput !== pSearch) {
        setProjectFilter('pSearch', projectSearchInput);
      }
    }, 300);
    return () => clearTimeout(handler);
  }, [projectSearchInput]);

  const setProjectFilter = (key, value) => {
    const next = new URLSearchParams(searchParams);
    if (value && value !== 'all') {
      next.set(key, value);
    } else {
      next.delete(key);
    }
    if (key !== 'pPage') {
      next.set('pPage', '1');
    }
    setSearchParams(next);
  };

  const clearAllProjectFilters = () => {
    setProjectSearchInput('');
    const next = new URLSearchParams(searchParams);
    next.set('view', 'projects');
    next.delete('pSearch');
    next.delete('pSort');
    next.delete('pOrder');
    next.delete('pActivity');
    next.delete('pType');
    next.delete('pPage');
    next.delete('pPageSize');
    setSearchParams(next);
  };

  // ----------------------------------------------------
  // VIEW TOGGLE & NAVIGATION
  // ----------------------------------------------------
  const handleViewToggle = (mode) => {
    const next = new URLSearchParams(searchParams);
    if (mode === 'projects') {
      next.set('view', 'projects');
    } else {
      next.delete('view');
    }
    setSearchParams(next);
  };

  const handleSelectProjectFromCard = (projectName) => {
    const next = new URLSearchParams(searchParams);
    next.delete('view'); // Switch back to conversations view
    next.set('project', projectName);
    next.set('page', '1');
    setSearchParams(next);
  };

  const handleCopyWorkspacePath = async (wsPath, e) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(wsPath);
      showSuccess('Path copied to clipboard', wsPath);
    } catch (err) {
      console.error(err);
    }
  };

  // ----------------------------------------------------
  // DATA FETCHING: PROJECTS & CONVERSATIONS
  // ----------------------------------------------------
  const { data: projectsData, isLoading: projectsLoading } = useQuery({
    queryKey: ['projects'],
    queryFn: fetchProjects
  });

  const projectList = projectsData?.projects || [];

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

  const { data: convData, isLoading: convsLoading, refetch } = useQuery({
    queryKey: ['conversations', queryParams],
    queryFn: () => fetchConversations(queryParams),
    refetchInterval: 5000,
    enabled: viewMode === 'conversations' || Boolean(project)
  });

  const conversations = convData?.data || [];
  const pagination = convData?.pagination || { total: 0, page: 1, pageSize: 15, totalPages: 1 };

  // ----------------------------------------------------
  // PROJECTS FILTERING & SORTING LOGIC
  // ----------------------------------------------------
  const filteredProjects = React.useMemo(() => {
    let list = [...projectList];

    // 1. Text Search (name or workspace_path)
    if (pSearch.trim()) {
      const q = pSearch.toLowerCase().trim();
      list = list.filter((p) => {
        const nameMatch = p.name && p.name.toLowerCase().includes(q);
        const pathMatch = p.workspace_path && p.workspace_path.toLowerCase().includes(q);
        return Boolean(nameMatch || pathMatch);
      });
    }

    // 2. Activity Range Filter
    if (pActivity === 'active7d') {
      const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      list = list.filter((p) => p.last_activity && new Date(p.last_activity).getTime() >= sevenDaysAgo);
    } else if (pActivity === 'active30d') {
      const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
      list = list.filter((p) => p.last_activity && new Date(p.last_activity).getTime() >= thirtyDaysAgo);
    } else if (pActivity === 'highVolume') {
      list = list.filter((p) => (p.conversation_count || 0) >= 10);
    }

    // 3. Structure & Composition Filter
    if (pType === 'subagents') {
      list = list.filter((p) => (p.subagent_count || 0) > 0);
    } else if (pType === 'roots') {
      list = list.filter((p) => (p.subagent_count || 0) === 0);
    } else if (pType === 'local') {
      list = list.filter((p) => Boolean(p.workspace_path));
    }

    // 4. Sorting
    list.sort((a, b) => {
      let cmp;
      if (pSort === 'name') {
        cmp = (a.name || '').localeCompare(b.name || '');
      } else if (pSort === 'last_activity') {
        const timeA = a.last_activity ? new Date(a.last_activity).getTime() : 0;
        const timeB = b.last_activity ? new Date(b.last_activity).getTime() : 0;
        cmp = timeA - timeB;
      } else if (pSort === 'root_count') {
        cmp = (a.root_count || 0) - (b.root_count || 0);
      } else if (pSort === 'subagent_count') {
        cmp = (a.subagent_count || 0) - (b.subagent_count || 0);
      } else {
        // default: 'conversations'
        cmp = (a.conversation_count || 0) - (b.conversation_count || 0);
      }
      return pOrder === 'asc' ? cmp : -cmp;
    });

    return list;
  }, [projectList, pSearch, pActivity, pType, pSort, pOrder]);

  const projectTotalPages = Math.max(1, Math.ceil(filteredProjects.length / pPageSize));
  const paginatedProjects = React.useMemo(() => {
    const start = (pPage - 1) * pPageSize;
    return filteredProjects.slice(start, start + pPageSize);
  }, [filteredProjects, pPage, pPageSize]);

  // ----------------------------------------------------
  // CONVERSATION ACTIONS
  // ----------------------------------------------------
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

  const hasActiveConversationFilters = Boolean(
    search ||
    project ||
    source ||
    status ||
    nesting ||
    order === 'asc' ||
    (sort && sort !== 'last_modified_time')
  );

  const hasActiveProjectFilters = Boolean(
    pSearch ||
    (pActivity && pActivity !== 'all') ||
    (pType && pType !== 'all') ||
    pOrder === 'asc' ||
    (pSort && pSort !== 'conversations')
  );

  return (
    <div className="space-y-6 pb-12">
      {/* Title & Stats with View Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-accent-blue flex items-center gap-2">
            <span>{viewMode === 'projects' ? 'Projects' : 'Conversations'}</span>
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            {viewMode === 'projects'
              ? 'Browse repository projects, workspace paths, and conversation activity'
              : 'Browse, search, and manage cross-workspace agent conversations'}
          </p>
        </div>

        {/* View Mode Switcher: Conversations vs Projects */}
        <div className="inline-flex p-1 rounded-xl bg-surface-hover border border-border-subtle shadow-xs self-start sm:self-auto">
          <button
            type="button"
            onClick={() => handleViewToggle('conversations')}
            className={cn(
              'flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer',
              viewMode === 'conversations'
                ? 'bg-card text-accent-blue shadow-xs font-bold'
                : 'text-text-muted hover:text-text-main hover:bg-card/50'
            )}
            aria-label="Switch to Conversations view"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Conversations</span>
            <span
              className={cn(
                'px-1.5 py-0.5 rounded-full text-[10px] font-mono leading-none',
                viewMode === 'conversations'
                  ? 'bg-accent-blue-surface text-accent-blue font-bold'
                  : 'bg-card/80 text-text-muted'
              )}
            >
              {pagination.total}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleViewToggle('projects')}
            className={cn(
              'flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer',
              viewMode === 'projects'
                ? 'bg-card text-accent-blue shadow-xs font-bold'
                : 'text-text-muted hover:text-text-main hover:bg-card/50'
            )}
            aria-label="Switch to Projects view"
          >
            <FolderGit2 className="h-3.5 w-3.5" />
            <span>Projects</span>
            <span
              className={cn(
                'px-1.5 py-0.5 rounded-full text-[10px] font-mono leading-none',
                viewMode === 'projects'
                  ? 'bg-accent-blue-surface text-accent-blue font-bold'
                  : 'bg-card/80 text-text-muted'
              )}
            >
              {projectList.length}
            </span>
          </button>
        </div>
      </div>

      {/* ---------------------------------------------------- */}
      {/* MODE-SPECIFIC CONTROL PANEL                          */}
      {/* ---------------------------------------------------- */}
      {viewMode === 'conversations' ? (
        /* CONVERSATIONS CONTROL PANEL */
        <div className="sticky top-0 z-20 rounded-xl border border-border-subtle bg-card/95 backdrop-blur-md p-3.5 sm:p-4 shadow-sm space-y-3">
          {/* Row 1: Search Bar, Project Filter, Unified Sort & Direction Arrow Toggle */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-text-muted" />
              <Input
                type="text"
                placeholder="Search by title, prompt, or turn contents..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="pl-9 pr-8 h-9 text-xs bg-card border-border-subtle text-text-main placeholder:text-text-muted rounded-lg shadow-xs focus:border-accent-blue"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setFilter('search', '');
                  }}
                  className="absolute right-2.5 top-2.5 text-text-muted hover:text-text-main cursor-pointer p-0.5"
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
                  <SelectTrigger className="h-9 text-xs bg-card border-border-subtle rounded-lg shadow-xs hover:border-border-subtle/80">
                    <div className="flex items-center gap-1.5 truncate">
                      <FolderGit2 className="h-3.5 w-3.5 text-text-muted shrink-0" />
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
              <div className="flex items-center rounded-lg border border-border-subtle bg-card shadow-xs divide-x divide-border-subtle h-9 shrink-0">
                <Select value={sort} onValueChange={(val) => setFilter('sort', val)}>
                  <SelectTrigger className="border-0 shadow-none h-full px-3 text-xs bg-transparent hover:bg-canvas rounded-none rounded-l-lg focus:ring-0 w-36 sm:w-40">
                    <span className="text-text-muted mr-1.5 hidden sm:inline">Sort:</span>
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
                      ? 'bg-accent-blue-surface text-accent-blue'
                      : 'text-text-muted hover:bg-surface-hover hover:text-accent-blue'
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
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border-subtle/60">
            <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs">
              {/* Status Segmented Control */}
              <div className="flex items-center gap-1.5">
                <span className="text-text-muted font-medium text-[11px]">Status:</span>
                <div className="inline-flex p-0.5 rounded-lg bg-surface-hover border border-border-subtle/70">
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
                            ? 'bg-card text-text-main shadow-xs font-semibold'
                            : 'text-text-muted hover:text-text-main hover:bg-card/60'
                        )}
                      >
                        {item.hasDot && (
                          <span className="h-1.5 w-1.5 rounded-full bg-presence-active inline-block" />
                        )}
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Source Segmented Control */}
              <div className="flex items-center gap-1.5">
                <span className="text-text-muted font-medium text-[11px]">Source:</span>
                <div className="inline-flex p-0.5 rounded-lg bg-surface-hover border border-border-subtle/70">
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
                            ? 'bg-card text-text-main shadow-xs font-semibold'
                            : 'text-text-muted hover:text-text-main hover:bg-card/60'
                        )}
                      >
                        {IconComp && <IconComp className="h-3 w-3 text-text-muted" />}
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Nesting / Type Segmented Control */}
              <div className="flex items-center gap-1.5">
                <span className="text-text-muted font-medium text-[11px]">Type:</span>
                <div className="inline-flex p-0.5 rounded-lg bg-surface-hover border border-border-subtle/70">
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
              </div>
            </div>

            {/* Reset All Filters Button */}
            {hasActiveConversationFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={clearAllFilters}
                className="h-7 px-2 text-[11px] text-text-muted hover:text-presence-destructive hover:bg-presence-destructive-surface gap-1 font-medium transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset all</span>
              </Button>
            )}
          </div>

          {/* Row 3: Active Filters Summary Chips */}
          {hasActiveConversationFilters && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border-subtle/60">
              <span className="text-[11px] text-text-muted font-medium mr-0.5">
                Active filters:
              </span>

              {search && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-accent-blue-surface text-accent-blue border border-accent-blue-border text-xs font-medium">
                  <span>Search: "{search}"</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setFilter('search', '');
                    }}
                    className="hover:text-accent-blue-hover cursor-pointer p-0.5"
                    title="Remove search filter"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {project && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-accent-blue-surface text-accent-blue border border-accent-blue-border text-xs font-medium">
                  <span>Project: {project}</span>
                  <button
                    type="button"
                    onClick={() => setFilter('project', '')}
                    className="hover:text-accent-blue-hover cursor-pointer p-0.5"
                    title="Remove project filter"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {status && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-accent-blue-surface text-accent-blue border border-accent-blue-border text-xs font-medium">
                  <span>Status: {status === 'active' ? 'Active' : 'Completed'}</span>
                  <button
                    type="button"
                    onClick={() => setFilter('status', '')}
                    className="hover:text-accent-blue-hover cursor-pointer p-0.5"
                    title="Remove status filter"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {source && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-accent-blue-surface text-accent-blue border border-accent-blue-border text-xs font-medium">
                  <span>Source: {source.toUpperCase()}</span>
                  <button
                    type="button"
                    onClick={() => setFilter('source', '')}
                    className="hover:text-accent-blue-hover cursor-pointer p-0.5"
                    title="Remove source filter"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {nesting && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-accent-blue-surface text-accent-blue border border-accent-blue-border text-xs font-medium">
                  <span>Type: {nesting === 'root' ? 'Root Only' : 'Subagents'}</span>
                  <button
                    type="button"
                    onClick={() => setFilter('nesting', '')}
                    className="hover:text-accent-blue-hover cursor-pointer p-0.5"
                    title="Remove type filter"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {order === 'asc' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-presence-warning-surface text-presence-warning border border-presence-warning-border text-xs font-medium">
                  <span>Order: Ascending</span>
                  <button
                    type="button"
                    onClick={() => setFilter('order', 'desc')}
                    className="hover:text-presence-warning cursor-pointer p-0.5"
                    title="Reset to default descending order"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {sort !== 'last_modified_time' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface-hover text-text-main border border-border-subtle text-xs font-medium">
                  <span>
                    Sorted:{' '}
                    {sort === 'step_count'
                      ? 'Turn Count'
                      : sort === 'title'
                        ? 'Title'
                        : 'User Input Time'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFilter('sort', 'last_modified_time')}
                    className="hover:text-text-main cursor-pointer p-0.5"
                    title="Reset to default sort (Last Active)"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
            </div>
          )}
        </div>
      ) : (
        /* PROJECTS CONTROL PANEL */
        <div className="sticky top-0 z-20 rounded-xl border border-border-subtle bg-card/95 backdrop-blur-md p-3.5 sm:p-4 shadow-sm space-y-3">
          {/* Row 1: Search Projects, Sort Field & Direction Arrow Toggle */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
            {/* Project Search Input */}
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-text-muted" />
              <Input
                type="text"
                placeholder="Search projects by name, directory path, or repository..."
                value={projectSearchInput}
                onChange={(e) => setProjectSearchInput(e.target.value)}
                className="pl-9 pr-8 h-9 text-xs bg-card border-border-subtle text-text-main placeholder:text-text-muted rounded-lg shadow-xs focus:border-accent-blue"
              />
              {projectSearchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setProjectSearchInput('');
                    setProjectFilter('pSearch', '');
                  }}
                  className="absolute right-2.5 top-2.5 text-text-muted hover:text-text-main cursor-pointer p-0.5"
                  title="Clear project search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Sleek Project Sort Field & Arrow Direction Toggle */}
            <div className="flex items-center rounded-lg border border-border-subtle bg-card shadow-xs divide-x divide-border-subtle h-9 shrink-0">
              <Select value={pSort} onValueChange={(val) => setProjectFilter('pSort', val)}>
                <SelectTrigger className="border-0 shadow-none h-full px-3 text-xs bg-transparent hover:bg-canvas rounded-none rounded-l-lg focus:ring-0 w-44 sm:w-48">
                  <span className="text-text-muted mr-1.5 hidden sm:inline">Sort:</span>
                  <SelectValue placeholder="Sort Projects" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="conversations">Total Conversations</SelectItem>
                  <SelectItem value="last_activity">Last Active Date</SelectItem>
                  <SelectItem value="name">Project Name (A-Z)</SelectItem>
                  <SelectItem value="root_count">Root Sessions</SelectItem>
                  <SelectItem value="subagent_count">Subagents Count</SelectItem>
                </SelectContent>
              </Select>

              <button
                type="button"
                onClick={() => setProjectFilter('pOrder', pOrder === 'desc' ? 'asc' : 'desc')}
                title={
                  pOrder === 'desc'
                    ? 'Sort: Descending (highest/newest first). Click for Ascending'
                    : 'Sort: Ascending (lowest/oldest first). Click for Descending'
                }
                className={cn(
                  'h-full px-2.5 flex items-center justify-center transition-colors cursor-pointer rounded-r-lg group',
                  pOrder === 'asc'
                    ? 'bg-accent-blue-surface text-accent-blue'
                    : 'text-text-muted hover:bg-surface-hover hover:text-accent-blue'
                )}
                aria-label={`Toggle project sort order, currently ${pOrder === 'desc' ? 'descending' : 'ascending'}`}
              >
                {pOrder === 'desc' ? (
                  <ArrowDownWideNarrow className="h-4 w-4 transition-transform group-hover:scale-110" />
                ) : (
                  <ArrowUpNarrowWide className="h-4 w-4 transition-transform group-hover:scale-110" />
                )}
              </button>
            </div>
          </div>

          {/* Row 2: Project Activity and Structure Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border-subtle/60">
            <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs">
              {/* Activity Segmented Control */}
              <div className="flex items-center gap-1.5">
                <span className="text-text-muted font-medium text-[11px]">Activity:</span>
                <div className="inline-flex p-0.5 rounded-lg bg-surface-hover border border-border-subtle/70">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'active7d', label: 'Past 7 Days' },
                    { id: 'active30d', label: 'Past 30 Days' },
                    { id: 'highVolume', label: '10+ Chats' }
                  ].map((item) => {
                    const isActive = (pActivity || 'all') === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setProjectFilter('pActivity', item.id)}
                        className={cn(
                          'px-2.5 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer flex items-center gap-1.5',
                          isActive
                            ? 'bg-card text-text-main shadow-xs font-semibold'
                            : 'text-text-muted hover:text-text-main hover:bg-card/60'
                        )}
                      >
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Structure / Type Segmented Control */}
              <div className="flex items-center gap-1.5">
                <span className="text-text-muted font-medium text-[11px]">Type:</span>
                <div className="inline-flex p-0.5 rounded-lg bg-surface-hover border border-border-subtle/70">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'local', label: 'Local Repos' },
                    { id: 'subagents', label: 'With Subagents', icon: GitBranch },
                    { id: 'roots', label: 'Root Only' }
                  ].map((item) => {
                    const isActive = (pType || 'all') === item.id;
                    const IconComp = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setProjectFilter('pType', item.id)}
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
              </div>
            </div>

            {/* Reset All Project Filters */}
            {hasActiveProjectFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={clearAllProjectFilters}
                className="h-7 px-2 text-[11px] text-text-muted hover:text-presence-destructive hover:bg-presence-destructive-surface gap-1 font-medium transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset all</span>
              </Button>
            )}
          </div>

          {/* Row 3: Active Project Filter Chips */}
          {hasActiveProjectFilters && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border-subtle/60">
              <span className="text-[11px] text-text-muted font-medium mr-0.5">
                Active filters:
              </span>

              {pSearch && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-accent-blue-surface text-accent-blue border border-accent-blue-border text-xs font-medium">
                  <span>Search: "{pSearch}"</span>
                  <button
                    type="button"
                    onClick={() => {
                      setProjectSearchInput('');
                      setProjectFilter('pSearch', '');
                    }}
                    className="hover:text-accent-blue-hover cursor-pointer p-0.5"
                    title="Remove project search filter"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {pActivity && pActivity !== 'all' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-accent-blue-surface text-accent-blue border border-accent-blue-border text-xs font-medium">
                  <span>
                    Activity:{' '}
                    {pActivity === 'active7d'
                      ? 'Past 7 Days'
                      : pActivity === 'active30d'
                        ? 'Past 30 Days'
                        : '10+ Chats'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setProjectFilter('pActivity', 'all')}
                    className="hover:text-accent-blue-hover cursor-pointer p-0.5"
                    title="Remove activity filter"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {pType && pType !== 'all' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-accent-blue-surface text-accent-blue border border-accent-blue-border text-xs font-medium">
                  <span>
                    Type:{' '}
                    {pType === 'local'
                      ? 'Local Repos'
                      : pType === 'subagents'
                        ? 'With Subagents'
                        : 'Root Only'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setProjectFilter('pType', 'all')}
                    className="hover:text-accent-blue-hover cursor-pointer p-0.5"
                    title="Remove type filter"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {pOrder === 'asc' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-presence-warning-surface text-presence-warning border border-presence-warning-border text-xs font-medium">
                  <span>Order: Ascending</span>
                  <button
                    type="button"
                    onClick={() => setProjectFilter('pOrder', 'desc')}
                    className="hover:text-presence-warning cursor-pointer p-0.5"
                    title="Reset to default descending order"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}

              {pSort !== 'conversations' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface-hover text-text-main border border-border-subtle text-xs font-medium">
                  <span>
                    Sorted:{' '}
                    {pSort === 'last_activity'
                      ? 'Last Active'
                      : pSort === 'name'
                        ? 'Project Name'
                        : pSort === 'root_count'
                          ? 'Root Sessions'
                          : 'Subagents'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setProjectFilter('pSort', 'conversations')}
                    className="hover:text-text-main cursor-pointer p-0.5"
                    title="Reset to default sort (Total Conversations)"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* VIEW CONTENT: CONVERSATIONS OR PROJECTS              */}
      {/* ---------------------------------------------------- */}
      {viewMode === 'conversations' ? (
        /* CONVERSATIONS LIST FEED */
        <>
          {convsLoading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <Card key={i} className="p-5 space-y-3 bg-card border border-border-subtle">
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
            <Card className="p-12 text-center bg-card border border-border-subtle">
              <MessageSquare className="h-10 w-10 text-text-muted mx-auto mb-3" />
              <h3 className="text-base font-semibold text-text-main">No Conversations Found</h3>
              <p className="text-xs text-text-muted mt-1 max-w-sm mx-auto">
                {hasActiveConversationFilters
                  ? 'No conversations match the currently applied filters. Try adjusting or clearing search terms.'
                  : 'No Antigravity conversations cataloged in database.'}
              </p>
              {hasActiveConversationFilters && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={clearAllFilters}
                  className="mt-4 text-xs font-medium gap-1.5"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-text-muted" />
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
                    className="p-5 hover:border-border-subtle/80 hover:shadow-md transition-all cursor-pointer group bg-card border border-border-subtle"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        {/* Header with Title and Relevant Status Badges */}
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <h2 className="text-base font-semibold text-text-main group-hover:text-accent-blue transition-colors truncate">
                            {conv.title || 'Untitled Session'}
                          </h2>

                          {isLocked && (
                            <span className="flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-md bg-presence-active-surface text-presence-active border border-presence-active-border">
                              <span className="h-1.5 w-1.5 rounded-full bg-presence-active inline-block"></span>
                              Active Lock
                            </span>
                          )}

                          {conv.parent_id && (
                            <span className="flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-accent-purple-surface text-accent-purple border border-accent-purple-border">
                              <GitBranch className="h-3 w-3" />
                              Subagent
                            </span>
                          )}
                        </div>

                        {/* First user prompt preview */}
                        {conv.first_user_prompt && (
                          <p className="text-xs text-text-main line-clamp-2 my-2 italic bg-canvas p-2.5 rounded-lg border border-border-subtle">
                            "{conv.first_user_prompt}"
                          </p>
                        )}

                        {/* Clean Metadata Row */}
                        <div className="flex items-center gap-2.5 text-xs text-text-muted mt-2 flex-wrap font-medium">
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#e8f0fe] text-[#1a73e8] border border-[#d2e3fc] text-xs font-semibold">
                            <FolderGit2 className="h-3.5 w-3.5 shrink-0" />
                            <span>{projectName}</span>
                          </span>
                          <span>•</span>
                          <span>
                            {stepCount} {stepCount === 1 ? 'turn' : 'turns'}
                          </span>
                          <span>•</span>
                          <span className="uppercase">{conv.source === 'ide' ? 'IDE' : 'CLI'}</span>
                          <span>•</span>
                          <span className="font-mono">
                            ID: {conv.conversation_id.slice(0, 8)}...
                          </span>
                          <span>•</span>
                          <span>{timeAgo}</span>
                          {hasSubagents && (
                            <>
                              <span>•</span>
                              <span className="text-accent-purple flex items-center gap-1 font-semibold">
                                <GitBranch className="h-3.5 w-3.5" />
                                {conv.subagent_count}{' '}
                                {conv.subagent_count === 1 ? 'subagent' : 'subagents'}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Actions Column */}
                      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-border-subtle">
                        <div className="flex items-center gap-1">
                          {/* Copy ID */}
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
                            title="Copy Resume Command"
                            className="h-8 w-8 text-text-muted hover:text-accent-blue"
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
                            className="h-8 w-8 text-text-muted hover:text-presence-active"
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
                            className="h-8 w-8 text-text-muted hover:text-presence-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>

                        <Button
                          variant="default"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/conversations/${conv.conversation_id}`);
                          }}
                          className="text-xs gap-1.5 h-8 px-3 font-medium shadow-xs"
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

          {/* Conversations Pagination Controls */}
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
        </>
      ) : (
        /* PROJECTS CARD GRID FEED */
        <>
          {projectsLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4.5">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <Card
                  key={i}
                  className="p-5 space-y-4 bg-card border border-border-subtle rounded-xl shadow-xs"
                >
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-10 w-10 rounded-xl" />
                    <div className="space-y-1.5 flex-1">
                      <Skeleton className="h-4 w-3/4" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                    <Skeleton className="h-6 w-12 rounded-full" />
                  </div>
                  <div className="flex justify-between items-center pt-2">
                    <Skeleton className="h-3 w-28" />
                    <Skeleton className="h-3 w-20" />
                  </div>
                  <Skeleton className="h-8.5 w-full rounded-lg" />
                </Card>
              ))}
            </div>
          ) : filteredProjects.length === 0 ? (
            <Card className="p-12 text-center bg-card border border-border-subtle rounded-xl shadow-xs">
              <FolderGit2 className="h-10 w-10 text-text-muted mx-auto mb-3" />
              <h3 className="text-base font-semibold text-text-main">No Projects Found</h3>
              <p className="text-xs text-text-muted mt-1 max-w-sm mx-auto">
                {hasActiveProjectFilters
                  ? 'No projects match your active search terms or filter criteria. Try adjusting your query.'
                  : 'No workspace projects cataloged in database.'}
              </p>
              {hasActiveProjectFilters && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={clearAllProjectFilters}
                  className="mt-4 text-xs font-medium gap-1.5"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-text-muted" />
                  <span>Clear All Project Filters</span>
                </Button>
              )}
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4.5">
              {paginatedProjects.map((proj) => (
                <ProjectCard
                  key={proj.name}
                  project={proj}
                  onSelectProject={handleSelectProjectFromCard}
                  onCopyPath={handleCopyWorkspacePath}
                />
              ))}
            </div>
          )}

          {/* Projects Pagination Controls */}
          {filteredProjects.length > 0 && (
            <PaginationControls
              page={pPage}
              totalPages={projectTotalPages}
              total={filteredProjects.length}
              pageSize={pPageSize}
              pageSizeOptions={[12, 24, 48]}
              itemLabel="projects"
              onPageChange={(p) => setProjectFilter('pPage', String(p))}
              onPageSizeChange={(size) => setProjectFilter('pPageSize', String(size))}
            />
          )}
        </>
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
