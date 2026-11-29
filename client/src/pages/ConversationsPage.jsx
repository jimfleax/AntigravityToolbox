import * as React from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { fetchConversations } from '../api/conversations.js';
import { launchConversation } from '../api/operations.js';
import { PageLayout } from '../components/layout/PageLayout.jsx';
import { useToast } from '../components/ui/toast.jsx';
import { useSettings } from '../hooks/useSettings.js';
import { useDebouncedSearch } from '../hooks/useDebouncedSearch.js';
import { useClipboardAction } from '../hooks/useClipboardAction.js';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem
} from '../components/ui/select.jsx';
import { DeleteModal } from '../components/modals/DeleteModal.jsx';
import { Button } from '../components/ui/button.jsx';
import { PaginationControls } from '../components/ui/pagination.jsx';
import { ConversationCard } from '../components/conversations/ConversationCard.jsx';
import { ProjectsView } from '../components/conversations/ProjectsView.jsx';
import {
  MessageSquare,
  FolderGit2,
  GitBranch,
  RotateCcw
} from 'lucide-react';
import { cn } from '../lib/utils.js';

export function ConversationsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();
  const copyToClipboard = useClipboardAction();

  const [deleteTarget, setDeleteTarget] = React.useState(null);
  const [launchingId, setLaunchingId] = React.useState(null);
  const { settings } = useSettings();

  // View mode: defaults to settings preference, toggleable via URL 'view' param
  const defaultView = settings?.conversationsDefaultView || 'conversations';
  const viewParam = searchParams.get('view');
  const viewMode = viewParam === 'projects' || viewParam === 'conversations' ? viewParam : defaultView;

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

  const setFilter = React.useCallback(
    (key, value) => {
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
    },
    [searchParams, setSearchParams]
  );

  const [searchInput, setSearchInput] = useDebouncedSearch(
    search,
    300,
    (val) => setFilter('search', val)
  );

  const clearAllFilters = () => {
    setSearchInput('');
    const next = new URLSearchParams();
    if (viewMode === 'projects') {
      next.set('view', 'projects');
    }
    setSearchParams(next);
  };

  // Construct API params for conversations feed
  const queryParams = React.useMemo(() => {
    const params = {
      page,
      pageSize,
      sort,
      order,
      search: search.trim() || undefined,
      project: project || undefined,
      source: source || undefined,
      status: status || undefined,
      nesting: nesting || undefined
    };
    return params;
  }, [page, pageSize, sort, order, search, project, source, status, nesting]);

  const {
    data: convData,
    isLoading: convLoading,
    isFetching: convFetching,
    isPlaceholderData: convPlaceholder,
    refetch: refetchConversations
  } = useQuery({
    queryKey: ['conversations', queryParams],
    queryFn: () => fetchConversations(queryParams),
    placeholderData: keepPreviousData
  });

  const conversations = convData?.data || [];
  const pagination = convData?.pagination || { total: 0, page: 1, pageSize: 15, totalPages: 1 };

  const handleLaunchTerminal = async (id, e) => {
    if (e) e.stopPropagation();
    try {
      setLaunchingId(id);
      await launchConversation(id);
      showSuccess('Launched session in terminal', `Conversation: ${id.slice(0, 8)}...`);
    } catch (err) {
      showError('Failed to launch terminal', err.message);
    } finally {
      setLaunchingId(null);
    }
  };

  const handleCopyId = (id) => {
    copyToClipboard(id, 'Conversation ID copied');
  };

  const handleCopyResume = (id) => {
    const cmd = `antigravity --resume ${id}`;
    copyToClipboard(cmd, 'Resume command copied');
  };

  const hasActiveConversationFilters = Boolean(
    search || (project && project !== 'all') || (source && source !== 'all') ||
    (status && status !== 'all') || (nesting && nesting !== 'all') ||
    order === 'asc' || sort !== 'last_modified_time'
  );

  const conversationFilterChips = React.useMemo(() => {
    const chips = [];
    if (search) {
      chips.push({
        id: 'search',
        label: `Search: "${search}"`,
        onRemove: () => {
          setSearchInput('');
          setFilter('search', '');
        }
      });
    }
    if (project && project !== 'all') {
      chips.push({
        id: 'project',
        label: `Project: ${project}`,
        onRemove: () => setFilter('project', 'all')
      });
    }
    if (status && status !== 'all') {
      const labels = { running: 'Running', active: 'Active Locks', idle: 'Idle', completed: 'Completed', killed: 'Killed' };
      chips.push({
        id: 'status',
        label: `Status: ${labels[status] || status}`,
        onRemove: () => setFilter('status', 'all')
      });
    }
    if (source && source !== 'all') {
      chips.push({
        id: 'source',
        label: `Source: ${source === 'cli' ? 'Antigravity CLI' : 'Cursor IDE'}`,
        onRemove: () => setFilter('source', 'all')
      });
    }
    if (nesting && nesting !== 'all') {
      chips.push({
        id: 'nesting',
        label: `Structure: ${nesting === 'root' ? 'Root Only' : 'Subagents'}`,
        onRemove: () => setFilter('nesting', 'all')
      });
    }
    if (order === 'asc') {
      chips.push({
        id: 'order',
        label: 'Order: Ascending',
        onRemove: () => setFilter('order', 'desc')
      });
    }
    if (sort !== 'last_modified_time') {
      const sortLabels = { step_count: 'Turn Count', title: 'Title', last_user_input_time: 'User Input Time' };
      chips.push({
        id: 'sort',
        label: `Sorted: ${sortLabels[sort] || sort}`,
        onRemove: () => setFilter('sort', 'last_modified_time')
      });
    }
    return chips;
  }, [search, project, status, source, nesting, order, sort, setFilter, setSearchInput]);

  return (
    <PageLayout size="default">
      {/* Page Title & View Toggle */}
      <PageLayout.Header
        icon={viewMode === 'projects' ? FolderGit2 : MessageSquare}
        title={viewMode === 'projects' ? 'Projects Directory' : 'Conversations'}
        description="Catalog, filter, and inspect agent workflows across all discovered projects."
        actions={
          <PageLayout.ViewToggle
            value={viewMode}
            onChange={(newView) => {
              const next = new URLSearchParams(searchParams);
              next.set('view', newView);
              setSearchParams(next);
            }}
            layoutId="conversationsViewToggle"
            options={[
              { value: 'conversations', label: 'Conversations', icon: MessageSquare, title: 'Conversations feed' },
              { value: 'projects', label: 'Projects', icon: FolderGit2, title: 'Projects directory' }
            ]}
          />
        }
      />

      {/* Main Content Area */}
      {viewMode === 'conversations' ? (
        <>
          {/* CONVERSATIONS CONTROL PANEL */}
          <PageLayout.Toolbar>
            {/* Row 1: Search & Sort Controls */}
            <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
              <PageLayout.SearchInput
                placeholder="Search conversations by title or first prompt..."
                value={searchInput}
                onChange={setSearchInput}
                onClear={() => {
                  setSearchInput('');
                  setFilter('search', '');
                }}
              />

              <PageLayout.SortControls
                sort={sort}
                onSortChange={(val) => setFilter('sort', val)}
                sortOptions={[
                  { value: 'last_modified_time', label: 'Last Active' },
                  { value: 'step_count', label: 'Turn Count' },
                  { value: 'title', label: 'Title (A-Z)' },
                  { value: 'last_user_input_time', label: 'User Input Time' }
                ]}
                order={order}
                onOrderToggle={() => setFilter('order', order === 'desc' ? 'asc' : 'desc')}
              />
            </div>

            {/* Row 2: Status & Nesting Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border-subtle/60">
              <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="text-text-muted font-medium text-[11px]">Status:</span>
                  <div className="inline-flex p-0.5 rounded-lg bg-surface-hover border border-border-subtle/70">
                    {[
                      { id: 'all', label: 'All' },
                      { id: 'running', label: 'Running' },
                      { id: 'active', label: 'Active Locks' },
                      { id: 'idle', label: 'Idle' },
                      { id: 'completed', label: 'Completed' }
                    ].map((item) => {
                      const isActive = (status || 'all') === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setFilter('status', item.id)}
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

                <div className="flex items-center gap-1.5">
                  <span className="text-text-muted font-medium text-[11px]">Structure:</span>
                  <div className="inline-flex p-0.5 rounded-lg bg-surface-hover border border-border-subtle/70">
                    {[
                      { id: 'all', label: 'All' },
                      { id: 'root', label: 'Root Sessions' },
                      { id: 'subagents', label: 'Subagents', icon: GitBranch }
                    ].map((item) => {
                      const isActive = (nesting || 'all') === item.id;
                      const IconComp = item.icon;
                      return (
                        <button
                          key={item.id}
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

                <div className="flex items-center gap-1.5">
                  <span className="text-text-muted font-medium text-[11px]">Source:</span>
                  <Select value={source || 'all'} onValueChange={(val) => setFilter('source', val)}>
                    <SelectTrigger className="h-7 w-[130px] px-2 py-0 text-[11px]">
                      <SelectValue placeholder="All Sources" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all" className="text-xs">All Sources</SelectItem>
                      <SelectItem value="cli" className="text-xs">Antigravity CLI</SelectItem>
                      <SelectItem value="ide" className="text-xs">Cursor IDE</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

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

            <PageLayout.FilterChips chips={conversationFilterChips} onClearAll={clearAllFilters} />
          </PageLayout.Toolbar>

          {/* Conversations Feed */}
          {convLoading ? (
            <PageLayout.SkeletonGrid variant="rows" count={5} />
          ) : conversations.length === 0 ? (
            <PageLayout.EmptyState
              icon={MessageSquare}
              title="No Conversations Found"
              description={
                hasActiveConversationFilters
                  ? 'No conversations match the currently applied filters. Try adjusting or clearing search terms.'
                  : 'No Antigravity conversations cataloged in database.'
              }
              actionLabel={hasActiveConversationFilters ? 'Clear All Filters' : undefined}
              onAction={clearAllFilters}
            />
          ) : (
            <div className={cn('space-y-3 transition-opacity duration-150', convPlaceholder && convFetching && 'opacity-60 pointer-events-none')}>
              {conversations.map((conv) => (
                <ConversationCard
                  key={conv.conversation_id}
                  conversation={conv}
                  onClick={() => navigate(`/conversations/${conv.conversation_id}`)}
                  onCopyId={handleCopyId}
                  onCopyResume={handleCopyResume}
                  onLaunchTerminal={handleLaunchTerminal}
                  onBackup={(c) => {
                    const appDir = c.app_data_dir || (c.source === 'ide' ? 'antigravity' : 'antigravity-cli');
                    navigate(`/sync?preselect=${encodeURIComponent(`chat:${appDir}:${c.conversation_id}`)}`);
                  }}
                  onDelete={(c) => setDeleteTarget(c)}
                  launching={launchingId === conv.conversation_id}
                />
              ))}
            </div>
          )}

          {/* Conversations Pagination Controls */}
          {pagination.total > 0 && (
            <PaginationControls
              page={page}
              totalPages={pagination.totalPages}
              total={pagination.total}
              pageSize={pageSize}
              onPageChange={(p) => setFilter('page', String(p))}
              onPageSizeChange={(size) => setFilter('pageSize', String(size))}
            />
          )}
        </>
      ) : (
        /* PROJECTS VIEW (DECOMPOSED) */
        <ProjectsView
          onSelectProject={(proj) => {
            const next = new URLSearchParams();
            next.set('view', 'conversations');
            next.set('project', proj.name);
            setSearchParams(next);
          }}
        />
      )}

      {/* Delete Confirmation Modal */}
      <DeleteModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        conversation={deleteTarget}
        onSuccess={() => {
          setDeleteTarget(null);
          refetchConversations();
        }}
      />
    </PageLayout>
  );
}

export default ConversationsPage;
