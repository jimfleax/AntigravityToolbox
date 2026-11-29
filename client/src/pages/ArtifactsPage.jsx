import * as React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { fetchArtifacts } from '../api/artifacts.js';
import { fetchProjects } from '../api/projects.js';
import { fetchConversations } from '../api/conversations.js';
import { ArtifactCard } from '../components/artifacts/ArtifactCard.jsx';
import { SleekMarkdownReader } from '../components/artifacts/SleekMarkdownReader.jsx';
import { PaginationControls } from '../components/ui/pagination.jsx';
import { PageLayout } from '../components/layout/PageLayout.jsx';
import { Button } from '../components/ui/button.jsx';
import { Dialog, DialogContent } from '../components/ui/dialog.jsx';
import { useToast } from '../components/ui/toast.jsx';
import { useSettings } from '../hooks/useSettings.js';
import { useDebouncedSearch } from '../hooks/useDebouncedSearch.js';
import { cn } from '../lib/utils.js';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem
} from '../components/ui/select.jsx';

import { MarkdownIcon } from '../components/ui/MarkdownIcon.jsx';
import {
  Layers,
  FolderGit2,
  MessageSquare,
  ClipboardList,
  Code2,
  Terminal,
  Image as ImageIcon,
  RotateCcw,
  LayoutGrid,
  Columns2
} from 'lucide-react';

const CATEGORY_TABS = [
  { id: 'all', label: 'All Artifacts', icon: Layers },
  { id: 'plan', label: 'Plans & Specs', icon: ClipboardList },
  { id: 'document', label: 'Markdown', icon: MarkdownIcon },
  { id: 'code', label: 'Code', icon: Code2 },
  { id: 'scratch', label: 'Scratch', icon: Terminal },
  { id: 'image', label: 'Images', icon: ImageIcon }
];

export function ArtifactsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showSuccess } = useToast();
  const { settings } = useSettings();
  const defaultNesting = settings?.hideSubagentsByDefault === false ? 'all' : 'root';

  // State from URL Search Params
  const page = Number(searchParams.get('page')) || 1;
  const pageSize = Number(searchParams.get('pageSize')) || 24;
  const search = searchParams.get('search') || '';
  const project = searchParams.get('project') || '';
  const conversationId = searchParams.get('conversationId') || '';
  const category = searchParams.get('category') || 'all';
  const sort = searchParams.get('sort') || 'modified_at';
  const order = searchParams.get('order') || 'desc';
  const viewMode = searchParams.get('view') || 'split'; // 'split' or 'grid'

  const [selectedArtifact, setSelectedArtifact] = React.useState(null);
  const [modalArtifact, setModalArtifact] = React.useState(null);
  const [readerExpanded, setReaderExpanded] = React.useState(false);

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

  const [searchInput, setSearchInput] = useDebouncedSearch(search, 300, (val) => {
    setFilter('search', val);
  });

  const clearAllFilters = () => {
    setSearchInput('');
    const next = new URLSearchParams();
    if (viewMode !== 'split') {
      next.set('view', viewMode);
    }
    setSearchParams(next);
  };

  // ---------------- Data Queries ----------------
  // 1. Projects for filter dropdown
  const { data: projectsData } = useQuery({
    queryKey: ['projects'],
    queryFn: fetchProjects
  });
  const projectList = projectsData?.projects || [];

  // 2. Conversations for conversation filter dropdown (optional)
  const { data: convsData } = useQuery({
    queryKey: ['conversationsFilter', project, defaultNesting],
    queryFn: () =>
      fetchConversations({
        project: project || undefined,
        nesting: defaultNesting,
        pageSize: 100
      }),
    enabled: Boolean(project)
  });
  const conversationList = convsData?.data || [];

  // 3. Artifacts catalog query
  const queryParams = {
    page,
    pageSize,
    search: search.trim() || undefined,
    project: project || undefined,
    conversationId: conversationId || undefined,
    category: category !== 'all' ? category : undefined,
    sort,
    order
  };

  const {
    data: artifactsData,
    isLoading: artifactsLoading,
    isFetching: artifactsFetching,
    isPlaceholderData: artifactsPlaceholder
  } = useQuery({
    queryKey: ['artifacts', queryParams],
    queryFn: () => fetchArtifacts(queryParams),
    placeholderData: keepPreviousData
  });

  const artifacts = artifactsData?.data || [];
  const pagination = artifactsData?.pagination || { total: 0, page: 1, pageSize: 24, totalPages: 1 };
  const stats = artifactsData?.stats || { total: 0, categories: {} };

  // Set initial selected artifact in split view
  React.useEffect(() => {
    if (viewMode === 'split' && artifacts.length > 0 && !selectedArtifact) {
      setSelectedArtifact(artifacts[0]);
    }
  }, [artifacts, viewMode, selectedArtifact]);

  const handleSelectArtifact = (art) => {
    if (viewMode === 'split') {
      setSelectedArtifact(art);
    } else {
      setModalArtifact(art);
    }
  };

  const handleCopyPath = async (filePath, e) => {
    if (e) e.stopPropagation();
    try {
      await navigator.clipboard.writeText(filePath);
      showSuccess('Path copied to clipboard', filePath);
    } catch (err) {
      console.error(err);
    }
  };

  const hasActiveFilters = Boolean(
    search ||
    project ||
    conversationId ||
    category !== 'all' ||
    order === 'asc' ||
    sort !== 'modified_at'
  );

  const activeChips = [
    search && {
      id: 'search',
      label: `Search: "${search}"`,
      onRemove: () => {
        setSearchInput('');
        setFilter('search', '');
      }
    },
    project && {
      id: 'project',
      label: `Project: ${project}`,
      onRemove: () => setFilter('project', 'all')
    },
    conversationId && {
      id: 'conversationId',
      label: `Conversation: ${conversationId.slice(0, 8)}...`,
      onRemove: () => setFilter('conversationId', 'all')
    },
    category !== 'all' && {
      id: 'category',
      label: `Category: ${category}`,
      onRemove: () => setFilter('category', 'all')
    },
    sort !== 'modified_at' && {
      id: 'sort',
      label: `Sort: ${sort}`,
      onRemove: () => setFilter('sort', 'modified_at')
    }
  ].filter(Boolean);

  return (
    <PageLayout size="default">
      {/* ---------------- 1. Title & Header with View Switcher ---------------- */}
      <PageLayout.Header
        title="Artifacts"
        icon={Layers}
        description="Browse, filter, and inspect generated plans, code snippets, walkthroughs, and brain files across all workspaces"
        actions={
          <PageLayout.ViewToggle
            value={viewMode}
            onChange={(val) => setFilter('view', val)}
            layoutId="artifactsViewToggle"
            options={[
              { value: 'split', label: 'Split View', icon: Columns2, title: 'Split reader view' },
              { value: 'grid', label: 'Grid', icon: LayoutGrid, title: 'Grid view' }
            ]}
          />
        }
      />

      {/* ---------------- 2. Quick Category Filter Pills ---------------- */}
      <PageLayout.FilterPills
        items={CATEGORY_TABS.map((tab) => ({
          id: tab.id,
          label: tab.label,
          icon: tab.icon,
          count: tab.id === 'all' ? stats.total : stats.categories?.[tab.id] || 0
        }))}
        activeId={category}
        onChange={(id) => setFilter('category', id)}
      />

      {/* ---------------- 3. Controls & Filter Panel ---------------- */}
      <PageLayout.Toolbar>
        {/* Row 1: Search, Project Filter, Conversation Filter, Sort & Direction */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
          <PageLayout.SearchInput
            placeholder="Search by file name, conversation, or summary..."
            value={searchInput}
            onChange={setSearchInput}
            onClear={() => {
              setSearchInput('');
              setFilter('search', '');
            }}
          />

          <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
            {/* Project Filter */}
            <div className="w-full sm:w-44 md:w-48">
              <Select
                value={project}
                onValueChange={(val) => {
                  setFilter('project', val);
                  if (conversationId) setFilter('conversationId', '');
                }}
              >
                <SelectTrigger className="h-9 text-xs bg-card border-border-subtle text-text-main rounded-lg shadow-xs cursor-pointer">
                  <div className="flex items-center gap-1.5 truncate">
                    <FolderGit2 className="h-3.5 w-3.5 text-text-muted shrink-0" />
                    <SelectValue placeholder="All Projects" />
                  </div>
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  <SelectItem value="all">All Projects</SelectItem>
                  {projectList.map((p) => (
                    <SelectItem key={p.name} value={p.name}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Conversation Filter (Active when a project is chosen) */}
            {conversationList.length > 0 && (
              <div className="w-full sm:w-48 md:w-52">
                <Select
                  value={conversationId}
                  onValueChange={(val) => setFilter('conversationId', val)}
                >
                  <SelectTrigger className="h-9 text-xs bg-card border-border-subtle text-text-main rounded-lg shadow-xs cursor-pointer">
                    <div className="flex items-center gap-1.5 truncate">
                      <MessageSquare className="h-3.5 w-3.5 text-text-muted shrink-0" />
                      <SelectValue placeholder="All Conversations" />
                    </div>
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    <SelectItem value="all">All Conversations</SelectItem>
                    {conversationList.map((c) => (
                      <SelectItem key={c.conversation_id} value={c.conversation_id}>
                        {c.title || c.conversation_id.slice(0, 8)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Sort Dropdown & Order Toggle */}
            <PageLayout.SortControls
              sort={sort}
              onSortChange={(val) => setFilter('sort', val)}
              sortOptions={[
                { value: 'modified_at', label: 'Last Modified' },
                { value: 'size', label: 'File Size' },
                { value: 'name', label: 'Name (A-Z)' }
              ]}
              order={order}
              onOrderToggle={() => setFilter('order', order === 'desc' ? 'asc' : 'desc')}
            />

            {/* Clear All Filters Button */}
            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={clearAllFilters}
                className="h-9 px-2.5 text-xs text-text-muted hover:text-text-main gap-1 shrink-0 cursor-pointer"
                title="Clear all filters"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Reset</span>
              </Button>
            )}
          </div>
        </div>

        {/* Row 2: Active Filter Chips */}
        <PageLayout.FilterChips chips={activeChips} onClearAll={clearAllFilters} />
      </PageLayout.Toolbar>

      {/* ---------------- 4. Main Body: Split View vs Grid View ---------------- */}
      {artifactsLoading ? (
        <PageLayout.SkeletonGrid count={6} />
      ) : artifacts.length === 0 ? (
        <PageLayout.EmptyState
          icon={Layers}
          title="No artifacts found"
          description={
            hasActiveFilters
              ? 'No artifacts match the current filters. Try adjusting your search query, project, or category.'
              : 'No artifacts or plans have been generated yet in your workspace brain directories.'
          }
          actionLabel={hasActiveFilters ? 'Reset Filters' : undefined}
          onAction={clearAllFilters}
        />
      ) : viewMode === 'split' ? (
        /* ---------------- SPLIT VIEW (Master-Detail) ---------------- */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Artifacts Cards List */}
          <div
            className={cn(
              'space-y-3 transition-all',
              readerExpanded ? 'hidden' : 'lg:col-span-5'
            )}
          >
            <div className={cn('space-y-3 max-h-[calc(100vh-210px)] overflow-y-auto pr-1 transition-opacity duration-150', artifactsPlaceholder && artifactsFetching && 'opacity-60 pointer-events-none')}>
              {artifacts.map((art) => (
                <ArtifactCard
                  key={`${art.conversation_id}-${art.relative_path || art.name}`}
                  artifact={art}
                  isSelected={
                    selectedArtifact &&
                    selectedArtifact.conversation_id === art.conversation_id &&
                    (selectedArtifact.relative_path === art.relative_path ||
                      selectedArtifact.name === art.name)
                  }
                  onSelect={handleSelectArtifact}
                  onCopyPath={handleCopyPath}
                  onBackup={(a) => {
                    const appDir = a.app_data_dir || 'antigravity-cli';
                    const rel = a.relative_path || a.name;
                    navigate(`/sync?preselect=${encodeURIComponent(`artifact:${appDir}:${a.conversation_id}:${rel}`)}`);
                  }}
                  onFilterProject={(p) => setFilter('project', p)}
                  onFilterConversation={(c) => setFilter('conversationId', c)}
                />
              ))}
            </div>

            {/* Pagination Controls */}
            {pagination.total > 0 && (
              <div className="pt-3">
                <PaginationControls
                  compact
                  page={page}
                  totalPages={pagination.totalPages}
                  total={pagination.total}
                  pageSize={pageSize}
                  itemLabel="artifacts"
                  pageSizeOptions={[12, 24, 48, 96]}
                  onPageChange={(p) => setFilter('page', String(p))}
                  onPageSizeChange={(size) => setFilter('pageSize', String(size))}
                />
              </div>
            )}
          </div>

          {/* Right Column: Sleek Sticky Reader Pane */}
          <div
            className={cn(
              'transition-all',
              readerExpanded ? 'lg:col-span-12' : 'lg:col-span-7',
              'h-[calc(100vh-210px)] sticky top-24'
            )}
          >
            <SleekMarkdownReader
              artifact={selectedArtifact}
              isExpanded={readerExpanded}
              onToggleExpand={() => setReaderExpanded(!readerExpanded)}
            />
          </div>
        </div>
      ) : (
        /* ---------------- GRID VIEW ---------------- */
        <div className="space-y-6">
          <div className={cn('grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 transition-opacity duration-150', artifactsPlaceholder && artifactsFetching && 'opacity-60 pointer-events-none')}>
            {artifacts.map((art) => (
              <ArtifactCard
                key={`${art.conversation_id}-${art.relative_path || art.name}`}
                artifact={art}
                isSelected={false}
                onSelect={handleSelectArtifact}
                onCopyPath={handleCopyPath}
                onBackup={(a) => {
                  const appDir = a.app_data_dir || 'antigravity-cli';
                  const rel = a.relative_path || a.name;
                  navigate(`/sync?preselect=${encodeURIComponent(`artifact:${appDir}:${a.conversation_id}:${rel}`)}`);
                }}
                onFilterProject={(p) => setFilter('project', p)}
                onFilterConversation={(c) => setFilter('conversationId', c)}
              />
            ))}
          </div>

          {/* Pagination Controls */}
          {pagination.total > 0 && (
            <div className="pt-3">
              <PaginationControls
                page={page}
                totalPages={pagination.totalPages}
                total={pagination.total}
                pageSize={pageSize}
                itemLabel="artifacts"
                pageSizeOptions={[12, 24, 48, 96]}
                onPageChange={(p) => setFilter('page', String(p))}
                onPageSizeChange={(size) => setFilter('pageSize', String(size))}
              />
            </div>
          )}

          {/* Modal Reader Dialog for Grid View */}
          <Dialog
            open={Boolean(modalArtifact)}
            onOpenChange={(open) => !open && setModalArtifact(null)}
          >
            <DialogContent
              hideClose
              className="max-w-5xl h-[85vh] p-0 overflow-hidden bg-transparent border-0 shadow-none"
            >
              {modalArtifact && (
                <SleekMarkdownReader
                  artifact={modalArtifact}
                  onClose={() => setModalArtifact(null)}
                />
              )}
            </DialogContent>
          </Dialog>
        </div>
      )}
    </PageLayout>
  );
}

export default ArtifactsPage;
