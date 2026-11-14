import * as React from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { fetchArtifacts } from '../api/artifacts.js';
import { fetchProjects } from '../api/projects.js';
import { fetchConversations } from '../api/conversations.js';
import { ArtifactCard } from '../components/artifacts/ArtifactCard.jsx';
import { SleekMarkdownReader } from '../components/artifacts/SleekMarkdownReader.jsx';
import { PaginationControls } from '../components/ui/pagination.jsx';
import { Input } from '../components/ui/input.jsx';
import { Button } from '../components/ui/button.jsx';
import { Skeleton } from '../components/ui/skeleton.jsx';
import { Dialog, DialogContent } from '../components/ui/dialog.jsx';
import { useToast } from '../components/ui/toast.jsx';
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
  Search,
  Layers,
  FolderGit2,
  MessageSquare,
  ClipboardList,
  Code2,
  Terminal,
  Image as ImageIcon,
  RotateCcw,
  X,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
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
  const [searchParams, setSearchParams] = useSearchParams();
  const { showSuccess } = useToast();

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

  const [searchInput, setSearchInput] = React.useState(search);
  const [selectedArtifact, setSelectedArtifact] = React.useState(null);
  const [modalArtifact, setModalArtifact] = React.useState(null);
  const [readerExpanded, setReaderExpanded] = React.useState(false);

  React.useEffect(() => {
    setSearchInput(search);
  }, [search]);

  // Debounced search input handler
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
    queryKey: ['conversationsFilter', project],
    queryFn: () =>
      fetchConversations({
        project: project || undefined,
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

  const { data: artifactsData, isLoading: artifactsLoading } = useQuery({
    queryKey: ['artifacts', queryParams],
    queryFn: () => fetchArtifacts(queryParams),
    refetchInterval: 5000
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

  return (
    <div className="space-y-6 pb-12">
      {/* ---------------- 1. Title & Header with View Switcher ---------------- */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text-main flex items-center gap-2.5">
            <Layers className="h-6 w-6 text-accent-blue" />
            <span>Artifacts</span>
          </h1>
          <p className="text-xs text-text-muted mt-1">
            Browse, filter, and inspect generated plans, code snippets, walkthroughs, and brain files across all workspaces
          </p>
        </div>

        {/* View Mode Toggle: Split View vs Grid View */}
        <div className="inline-flex p-1 rounded-xl bg-surface-hover border border-border-subtle shadow-xs self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setFilter('view', 'split')}
            className={cn(
              'flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer',
              viewMode === 'split'
                ? 'bg-card text-accent-blue shadow-xs font-bold'
                : 'text-text-muted hover:text-text-main hover:bg-card/50'
            )}
            title="Split reader view"
          >
            <Columns2 className="h-3.5 w-3.5" />
            <span>Split View</span>
          </button>

          <button
            type="button"
            onClick={() => setFilter('view', 'grid')}
            className={cn(
              'flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer',
              viewMode === 'grid'
                ? 'bg-card text-accent-blue shadow-xs font-bold'
                : 'text-text-muted hover:text-text-main hover:bg-card/50'
            )}
            title="Grid view"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>Grid</span>
          </button>
        </div>
      </div>

      {/* ---------------- 2. Quick Category Filter Pills ---------------- */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        {CATEGORY_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = category === tab.id;
          const count =
            tab.id === 'all'
              ? stats.total
              : stats.categories?.[tab.id] || 0;

          return (
            <button
              key={tab.id}
              onClick={() => setFilter('category', tab.id)}
              className={cn(
                'flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer border shadow-2xs',
                isActive
                  ? 'bg-accent-blue text-white border-accent-blue shadow-xs'
                  : 'bg-card text-text-muted border-border-subtle hover:text-text-main hover:bg-surface-hover'
              )}
            >
              <Icon className={cn('h-3.5 w-3.5', isActive ? 'text-white' : 'text-text-muted')} />
              <span>{tab.label}</span>
              <span
                className={cn(
                  'px-1.5 py-0.2 rounded-full text-[10px] font-mono',
                  isActive ? 'bg-white/20 text-white font-bold' : 'bg-surface-hover text-text-muted'
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* ---------------- 3. Controls & Filter Panel ---------------- */}
      <div className="sticky top-0 z-20 rounded-xl border border-border-subtle bg-card/95 backdrop-blur-md p-3.5 sm:p-4 shadow-sm space-y-3">
        {/* Row 1: Search, Project Filter, Conversation Filter, Sort & Direction */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-text-muted" />
            <Input
              type="text"
              placeholder="Search by file name, conversation, or summary..."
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

            {/* Sort Dropdown */}
            <div className="w-full sm:w-40">
              <Select value={sort} onValueChange={(val) => setFilter('sort', val)}>
                <SelectTrigger className="h-9 text-xs bg-card border-border-subtle text-text-main rounded-lg shadow-xs cursor-pointer">
                  <SelectValue placeholder="Sort by" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="modified_at">Last Modified</SelectItem>
                  <SelectItem value="size">File Size</SelectItem>
                  <SelectItem value="name">Name (A-Z)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Sort Order Toggle */}
            <Button
              variant="outline"
              size="icon"
              onClick={() => setFilter('order', order === 'desc' ? 'asc' : 'desc')}
              className="h-9 w-9 shrink-0 text-text-muted hover:text-text-main bg-card border-border-subtle rounded-lg shadow-xs cursor-pointer"
              title={`Sort order: ${order === 'desc' ? 'Descending' : 'Ascending'}`}
            >
              {order === 'desc' ? (
                <ArrowDownWideNarrow className="h-4 w-4" />
              ) : (
                <ArrowUpNarrowWide className="h-4 w-4" />
              )}
            </Button>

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
        {hasActiveFilters && (
          <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-border-subtle/50 text-xs">
            <span className="text-[11px] font-semibold text-text-muted uppercase tracking-wider mr-1">
              Active:
            </span>

            {search && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-surface-hover text-text-main border border-border-subtle">
                Search: &ldquo;{search}&rdquo;
                <button
                  onClick={() => {
                    setSearchInput('');
                    setFilter('search', '');
                  }}
                  className="hover:text-google-red cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}

            {project && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-surface-hover text-text-main border border-border-subtle">
                Project: {project}
                <button
                  onClick={() => setFilter('project', 'all')}
                  className="hover:text-google-red cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}

            {conversationId && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-surface-hover text-text-main border border-border-subtle">
                Conversation: {conversationId.slice(0, 8)}...
                <button
                  onClick={() => setFilter('conversationId', 'all')}
                  className="hover:text-google-red cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}

            {category !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-surface-hover text-text-main border border-border-subtle capitalize">
                Category: {category}
                <button
                  onClick={() => setFilter('category', 'all')}
                  className="hover:text-google-red cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}

            {sort !== 'modified_at' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-surface-hover text-text-main border border-border-subtle">
                Sort: {sort}
                <button
                  onClick={() => setFilter('sort', 'modified_at')}
                  className="hover:text-google-red cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}

            <button
              onClick={clearAllFilters}
              className="text-[11px] text-accent-blue hover:underline ml-1 cursor-pointer font-medium"
            >
              Clear all
            </button>
          </div>
        )}
      </div>

      {/* ---------------- 4. Main Body: Split View vs Grid View ---------------- */}
      {artifactsLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="p-5 bg-card rounded-2xl border border-border-subtle space-y-3">
              <Skeleton className="h-8 w-1/2 rounded-lg" />
              <Skeleton className="h-4 w-full rounded" />
              <Skeleton className="h-4 w-3/4 rounded" />
              <div className="pt-3 border-t border-border-subtle flex justify-between">
                <Skeleton className="h-4 w-24 rounded" />
                <Skeleton className="h-4 w-16 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : artifacts.length === 0 ? (
        /* Empty State */
        <div className="p-12 text-center bg-card rounded-2xl border border-border-subtle max-w-lg mx-auto shadow-2xs space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-surface-hover text-text-muted flex items-center justify-center mx-auto">
            <Layers className="h-6 w-6" />
          </div>
          <h3 className="font-bold text-base text-text-main">No artifacts found</h3>
          <p className="text-xs text-text-muted max-w-sm mx-auto leading-relaxed">
            {hasActiveFilters
              ? 'No artifacts match the current filters. Try adjusting your search query, project, or category.'
              : 'No artifacts or plans have been generated yet in your workspace brain directories.'}
          </p>
          {hasActiveFilters && (
            <Button
              variant="outline"
              size="sm"
              onClick={clearAllFilters}
              className="mt-2 text-xs gap-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Filters</span>
            </Button>
          )}
        </div>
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
            <div className="space-y-3 max-h-[calc(100vh-210px)] overflow-y-auto pr-1">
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
                  onFilterProject={(p) => setFilter('project', p)}
                  onFilterConversation={(c) => setFilter('conversationId', c)}
                />
              ))}
            </div>

            {/* Pagination Controls */}
            {pagination.totalPages > 1 && (
              <div className="pt-2">
                <PaginationControls
                  currentPage={page}
                  totalPages={pagination.totalPages}
                  onPageChange={(p) => setFilter('page', String(p))}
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {artifacts.map((art) => (
              <ArtifactCard
                key={`${art.conversation_id}-${art.relative_path || art.name}`}
                artifact={art}
                isSelected={false}
                onSelect={handleSelectArtifact}
                onCopyPath={handleCopyPath}
                onFilterProject={(p) => setFilter('project', p)}
                onFilterConversation={(c) => setFilter('conversationId', c)}
              />
            ))}
          </div>

          {/* Pagination Controls */}
          {pagination.totalPages > 1 && (
            <div className="flex justify-center pt-2">
              <PaginationControls
                currentPage={page}
                totalPages={pagination.totalPages}
                onPageChange={(p) => setFilter('page', String(p))}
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
    </div>
  );
}

export default ArtifactsPage;
