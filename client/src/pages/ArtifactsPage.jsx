import * as React from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useSuspenseInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { fetchArtifacts } from "../api/artifacts.js";
import { fetchProjects } from "../api/projects.js";
import { fetchConversations } from "../api/conversations.js";
import { ArtifactCard } from "../components/artifacts/ArtifactCard.jsx";
import { SleekMarkdownReader } from "../components/artifacts/SleekMarkdownReader.jsx";
import { AsyncBoundary } from "../components/common/AsyncBoundary.jsx";
import {
  EntityGridSkeleton,
  SplitReaderSkeleton,
} from "../components/common/Skeletons.jsx";
import { InfiniteScrollSentinel } from "../components/common/InfiniteScrollSentinel.jsx";
import { PageLayout } from "../components/layout/PageLayout.jsx";
import { Button } from "../components/ui/button.jsx";
import { Dialog, DialogContent } from "../components/ui/dialog.jsx";
import { useToast } from "../components/ui/toast.jsx";
import { useContextMenu } from "../components/ui/context-menu.jsx";
import { useSettings } from "../hooks/useSettings.js";
import { useDebouncedSearch } from "../hooks/useDebouncedSearch.js";
import { cn } from "../lib/utils.js";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "../components/ui/select.jsx";

import { MarkdownIcon } from "../components/ui/MarkdownIcon.jsx";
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
  Columns2,
  RefreshCw,
  Filter,
  ArrowUpDown,
} from "lucide-react";

const CATEGORY_TABS = [
  {
    id: "all",
    label: "All Artifacts",
    icon: Layers,
    activeClass: "bg-accent-blue text-white border-accent-blue shadow-xs",
    inactiveClass:
      "bg-accent-blue-surface/45 text-accent-blue border-accent-blue-border hover:bg-accent-blue-surface/85",
    iconClass: "text-accent-blue",
    countClass: "text-accent-blue border-accent-blue-border/60",
  },
  {
    id: "plan",
    label: "Plans & Specs",
    icon: ClipboardList,
    activeClass: "bg-accent-purple text-white border-accent-purple shadow-xs",
    inactiveClass:
      "bg-accent-purple-surface/50 text-accent-purple border-accent-purple-border hover:bg-accent-purple-surface/85",
    iconClass: "text-accent-purple",
    countClass: "text-accent-purple border-accent-purple-border/60",
  },
  {
    id: "document",
    label: "Markdown",
    icon: MarkdownIcon,
    activeClass: "bg-accent-blue text-white border-accent-blue shadow-xs",
    inactiveClass:
      "bg-accent-blue-surface/45 text-accent-blue border-accent-blue-border hover:bg-accent-blue-surface/85",
    iconClass: "text-accent-blue",
    countClass: "text-accent-blue border-accent-blue-border/60",
  },
  {
    id: "code",
    label: "Code",
    icon: Code2,
    activeClass:
      "bg-presence-active text-white border-presence-active shadow-xs",
    inactiveClass:
      "bg-presence-active-surface/55 text-presence-active border-presence-active-border hover:bg-presence-active-surface/90",
    iconClass: "text-presence-active",
    countClass: "text-presence-active border-presence-active-border/60",
  },
  {
    id: "scratch",
    label: "Scratch",
    icon: Terminal,
    activeClass:
      "bg-presence-warning text-white border-presence-warning shadow-xs",
    inactiveClass:
      "bg-presence-warning-surface/65 text-presence-warning border-presence-warning-border hover:bg-presence-warning-surface",
    iconClass: "text-presence-warning",
    countClass: "text-presence-warning border-presence-warning-border/60",
  },
  {
    id: "image",
    label: "Images",
    icon: ImageIcon,
    activeClass:
      "bg-presence-destructive text-white border-presence-destructive shadow-xs",
    inactiveClass:
      "bg-presence-destructive-surface/55 text-presence-destructive border-presence-destructive-border hover:bg-presence-destructive-surface/90",
    iconClass: "text-presence-destructive",
    countClass:
      "text-presence-destructive border-presence-destructive-border/60",
  },
];

function ArtifactsBody({
  filterParams,
  viewMode,
  hasActiveFilters,
  clearAllFilters,
  selectedArtifact,
  onSelectedArtifactSync,
  onSelectArtifact,
  modalArtifact,
  onCloseModal,
  readerExpanded,
  onToggleExpand,
  onCopyPath,
  onBackupArtifact,
  onFilterProject,
  onFilterConversation,
  onStatsUpdate,
}) {
  const { data, hasNextPage, isFetchingNextPage, fetchNextPage, isFetching } =
    useSuspenseInfiniteQuery({
      queryKey: ["artifacts", filterParams],
      initialPageParam: 1,
      queryFn: ({ pageParam }) =>
        fetchArtifacts({ ...filterParams, page: pageParam }),
      getNextPageParam: (lastPage) => {
        const pag = lastPage?.pagination;
        if (!pag) return undefined;
        if (pag.hasMore) return pag.nextPage ?? (pag.page || 1) + 1;
        if (pag.page && pag.totalPages && pag.page < pag.totalPages)
          return pag.page + 1;
        return undefined;
      },
    });

  const artifacts = React.useMemo(
    () => (data?.pages || []).flatMap((p) => p.data || []),
    [data],
  );
  const firstPage = data?.pages?.[0];
  const totalCount = firstPage?.pagination?.total ?? artifacts.length;
  const firstPageStats = firstPage?.stats;

  React.useEffect(() => {
    if (firstPageStats) {
      onStatsUpdate(firstPageStats);
    }
  }, [firstPageStats, onStatsUpdate]);

  React.useEffect(() => {
    if (viewMode === "split" && artifacts.length > 0 && !selectedArtifact) {
      onSelectedArtifactSync(artifacts[0]);
    }
  }, [artifacts, viewMode, selectedArtifact, onSelectedArtifactSync]);

  if (artifacts.length === 0) {
    return (
      <PageLayout.EmptyState
        icon={Layers}
        title="No artifacts found"
        description={
          hasActiveFilters
            ? "No artifacts match the current filters. Try adjusting your search query, project, or category."
            : "No artifacts or plans have been generated yet in your workspace brain directories."
        }
        actionLabel={hasActiveFilters ? "Reset Filters" : undefined}
        onAction={clearAllFilters}
      />
    );
  }

  if (viewMode === "split") {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Natural Full-Page Flow Master List */}
        <div
          className={cn(
            "space-y-3 transition-all min-w-0",
            readerExpanded ? "hidden" : "lg:col-span-5",
          )}
        >
          <div
            className={cn(
              "space-y-3 transition-opacity duration-150",
              isFetching && !isFetchingNextPage && "opacity-70",
            )}
          >
            {artifacts.map((art) => (
              <ArtifactCard
                key={`${art.conversation_id}-${art.relative_path || art.name}`}
                artifact={art}
                isSelected={Boolean(
                  selectedArtifact &&
                  selectedArtifact.conversation_id === art.conversation_id &&
                  (selectedArtifact.relative_path === art.relative_path ||
                    selectedArtifact.name === art.name),
                )}
                onSelect={onSelectArtifact}
                onCopyPath={onCopyPath}
                onBackup={onBackupArtifact}
                onFilterProject={onFilterProject}
                _onFilterConversation={onFilterConversation}
              />
            ))}

            <InfiniteScrollSentinel
              hasNextPage={hasNextPage}
              isFetchingNextPage={isFetchingNextPage}
              fetchNextPage={fetchNextPage}
              totalLoaded={artifacts.length}
              totalCount={totalCount}
              itemLabel="artifacts"
            />
          </div>
        </div>

        {/* Right Column: Sticky Reader Pane */}
        <div
          className={cn(
            "transition-all",
            readerExpanded ? "lg:col-span-12" : "lg:col-span-7",
            "h-[calc(100vh-140px)] min-h-[420px] sticky top-28",
          )}
        >
          <SleekMarkdownReader
            artifact={selectedArtifact}
            isExpanded={readerExpanded}
            onToggleExpand={onToggleExpand}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div
        className={cn(
          "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 transition-opacity duration-150",
          isFetching && !isFetchingNextPage && "opacity-70",
        )}
      >
        {artifacts.map((art) => (
          <ArtifactCard
            key={`${art.conversation_id}-${art.relative_path || art.name}`}
            artifact={art}
            isSelected={false}
            onSelect={onSelectArtifact}
            onCopyPath={onCopyPath}
            onBackup={onBackupArtifact}
            onFilterProject={onFilterProject}
            _onFilterConversation={onFilterConversation}
          />
        ))}
      </div>

      <InfiniteScrollSentinel
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        fetchNextPage={fetchNextPage}
        totalLoaded={artifacts.length}
        totalCount={totalCount}
        itemLabel="artifacts"
      />

      {/* Modal Reader Dialog for Grid View */}
      <Dialog
        open={Boolean(modalArtifact)}
        onOpenChange={(open) => !open && onCloseModal()}
      >
        <DialogContent
          hideClose
          className="max-w-5xl h-[85vh] p-0 overflow-hidden bg-transparent border-0 shadow-none"
        >
          {modalArtifact && (
            <SleekMarkdownReader
              artifact={modalArtifact}
              onClose={onCloseModal}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function ArtifactsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showSuccess } = useToast();
  const { openContextMenu } = useContextMenu();
  const { settings } = useSettings();
  const defaultNesting =
    settings?.hideSubagentsByDefault === false ? "all" : "root";

  // State from URL Search Params & Settings Defaults
  const defaultView =
    settings?.artifactsDefaultView === "grid" ? "grid" : "split";
  const viewParam = searchParams.get("view");
  const pageSize =
    Number(searchParams.get("pageSize")) || settings?.pageSize || 15;
  const search = searchParams.get("search") || "";
  const project = searchParams.get("project") || "";
  const conversationId = searchParams.get("conversationId") || "";
  const category = searchParams.get("category") || "all";
  const sort = searchParams.get("sort") || "modified_at";
  const order = searchParams.get("order") || "desc";
  const viewMode =
    viewParam === "split" || viewParam === "grid" ? viewParam : defaultView;

  const [selectedArtifact, setSelectedArtifact] = React.useState(null);
  const [modalArtifact, setModalArtifact] = React.useState(null);
  const [readerExpanded, setReaderExpanded] = React.useState(false);
  const [stats, setStats] = React.useState({ total: 0, categories: {} });

  const setFilter = React.useCallback(
    (key, value) => {
      const next = new URLSearchParams(searchParams);
      if (value && value !== "all") {
        next.set(key, value);
      } else {
        next.delete(key);
      }
      next.delete("page");
      setSearchParams(next);
    },
    [searchParams, setSearchParams],
  );

  const [searchInput, setSearchInput] = useDebouncedSearch(
    search,
    300,
    (val) => {
      setFilter("search", val);
    },
  );

  const clearAllFilters = React.useCallback(() => {
    setSearchInput("");
    const next = new URLSearchParams();
    if (viewMode !== defaultView) {
      next.set("view", viewMode);
    }
    setSearchParams(next);
  }, [setSearchInput, setSearchParams, viewMode, defaultView]);

  // ---------------- Data Queries ----------------
  // 1. Projects for filter dropdown
  const { data: projectsData } = useQuery({
    queryKey: ["projects"],
    queryFn: () => fetchProjects(),
  });
  const projectList = projectsData?.projects || [];

  // 2. Conversations for conversation filter dropdown (optional)
  const { data: convsData } = useQuery({
    queryKey: ["conversationsFilter", project, defaultNesting],
    queryFn: () =>
      fetchConversations({
        project: project || undefined,
        nesting: defaultNesting,
        pageSize: 100,
      }),
    enabled: Boolean(project),
  });
  const conversationList = convsData?.data || [];

  // 3. Memoized artifacts catalog query params
  const filterParams = React.useMemo(
    () => ({
      pageSize,
      search: search.trim() || undefined,
      project: project || undefined,
      conversationId: conversationId || undefined,
      category: category !== "all" ? category : undefined,
      sort,
      order,
    }),
    [pageSize, search, project, conversationId, category, sort, order],
  );

  const handleSelectArtifact = React.useCallback(
    (art) => {
      if (viewMode === "split") {
        setSelectedArtifact(art);
      } else {
        setModalArtifact(art);
      }
    },
    [viewMode],
  );

  const handleCloseModal = React.useCallback(() => setModalArtifact(null), []);
  const handleToggleExpand = React.useCallback(
    () => setReaderExpanded((prev) => !prev),
    [],
  );

  const handleCopyPath = React.useCallback(
    async (filePath, e) => {
      if (e) e.stopPropagation();
      try {
        await navigator.clipboard.writeText(filePath);
        showSuccess("Path copied to clipboard", filePath);
      } catch (err) {
        console.error(err);
      }
    },
    [showSuccess],
  );

  const handleBackupArtifact = React.useCallback(
    (a) => {
      const appDir = a.app_data_dir || "antigravity-cli";
      const rel = a.relative_path || a.name;
      navigate(
        `/sync?preselect=${encodeURIComponent(`artifact:${appDir}:${a.conversation_id}:${rel}`)}`,
      );
    },
    [navigate],
  );

  const handleFilterProject = React.useCallback(
    (p) => setFilter("project", p),
    [setFilter],
  );
  const handleFilterConversation = React.useCallback(
    (c) => setFilter("conversationId", c),
    [setFilter],
  );

  const hasActiveFilters = Boolean(
    search ||
    project ||
    conversationId ||
    category !== "all" ||
    order === "asc" ||
    sort !== "modified_at",
  );

  const activeChips = React.useMemo(
    () =>
      [
        search && {
          id: "search",
          label: `Search: "${search}"`,
          onRemove: () => {
            setSearchInput("");
            setFilter("search", "");
          },
        },
        project && {
          id: "project",
          label: `Project: ${project}`,
          onRemove: () => setFilter("project", "all"),
        },
        conversationId && {
          id: "conversationId",
          label: `Conversation: ${conversationId.slice(0, 8)}...`,
          onRemove: () => setFilter("conversationId", "all"),
        },
        category !== "all" && {
          id: "category",
          label: `Category: ${category}`,
          onRemove: () => setFilter("category", "all"),
        },
        sort !== "modified_at" && {
          id: "sort",
          label: `Sort: ${sort}`,
          onRemove: () => setFilter("sort", "modified_at"),
        },
      ].filter(Boolean),
    [
      search,
      project,
      conversationId,
      category,
      sort,
      setFilter,
      setSearchInput,
    ],
  );

  const filterPillItems = React.useMemo(
    () =>
      CATEGORY_TABS.map((tab) => ({
        ...tab,
        count: tab.id === "all" ? stats.total : stats.categories?.[tab.id] || 0,
      })),
    [stats],
  );

  // Reset selected split-pane artifact when filters change so the first new result auto-selects
  React.useEffect(() => {
    setSelectedArtifact(null);
  }, [filterParams]);

  const handleToolbarContextMenu = (e) => {
    openContextMenu(
      e,
      [
        {
          id: "art-view-toggle",
          label:
            viewMode === "split"
              ? "Switch to Grid View"
              : "Switch to Split View",
          icon: viewMode === "split" ? LayoutGrid : Columns2,
          onSelect: () =>
            setFilter("view", viewMode === "split" ? "grid" : "split"),
        },
        {
          id: "art-refresh",
          label: "Refresh Artifacts",
          icon: RefreshCw,
          onSelect: () =>
            queryClient.invalidateQueries({ queryKey: ["artifacts"] }),
        },
        { type: "separator" },
        {
          id: "art-cat-sub",
          type: "submenu",
          label: "Filter by Category",
          icon: Filter,
          items: CATEGORY_TABS.map((tab) => ({
            id: `art-cat-${tab.id}`,
            label: tab.label,
            checked: category === tab.id,
            onSelect: () => setFilter("category", tab.id),
          })),
        },
        {
          id: "art-sort-sub",
          type: "submenu",
          label: "Sort Artifacts",
          icon: ArrowUpDown,
          items: [
            ...[
              { value: "modified_at", label: "Last Modified" },
              { value: "size", label: "File Size" },
              { value: "name", label: "Name (A-Z)" },
            ].map((opt) => ({
              id: `art-sort-${opt.value}`,
              label: opt.label,
              checked: sort === opt.value,
              onSelect: () => setFilter("sort", opt.value),
            })),
            { type: "separator" },
            {
              id: "art-order-toggle",
              label:
                order === "desc" ? "Order: Ascending" : "Order: Descending",
              onSelect: () =>
                setFilter("order", order === "desc" ? "asc" : "desc"),
            },
          ],
        },
        hasActiveFilters && { type: "separator" },
        hasActiveFilters && {
          id: "art-reset",
          label: "Reset All Filters",
          icon: RotateCcw,
          variant: "destructive",
          onSelect: clearAllFilters,
        },
      ],
      { label: "Artifacts filter menu" },
    );
  };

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
            onChange={(val) => setFilter("view", val)}
            layoutId="artifactsViewToggle"
            options={[
              {
                value: "split",
                label: "Split View",
                icon: Columns2,
                title: "Split reader view",
              },
              {
                value: "grid",
                label: "Grid",
                icon: LayoutGrid,
                title: "Grid view",
              },
            ]}
          />
        }
      />

      {/* ---------------- 2. Quick Category Filter Pills ---------------- */}
      <PageLayout.FilterPills
        items={filterPillItems}
        activeId={category}
        onChange={(id) => setFilter("category", id)}
        onContextMenu={handleToolbarContextMenu}
      />

      {/* ---------------- 3. Controls & Filter Panel ---------------- */}
      <PageLayout.Toolbar onContextMenu={handleToolbarContextMenu}>
        {/* Row 1: Search, Project Filter, Conversation Filter, Sort & Direction */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
          <PageLayout.SearchInput
            placeholder="Search by file name, conversation, or summary..."
            value={searchInput}
            onChange={setSearchInput}
            onClear={() => {
              setSearchInput("");
              setFilter("search", "");
            }}
          />

          <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
            {/* Project Filter */}
            <div className="w-full sm:w-44 md:w-48">
              <Select
                value={project}
                onValueChange={(val) => {
                  setFilter("project", val);
                  if (conversationId) setFilter("conversationId", "");
                }}
              >
                <SelectTrigger className="h-9 text-xs bg-accent-blue-surface/20 border-accent-blue-border/85 text-text-main rounded-lg shadow-xs cursor-pointer">
                  <div className="flex items-center gap-1.5 truncate">
                    <FolderGit2 className="h-3.5 w-3.5 text-accent-blue shrink-0" />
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
                  onValueChange={(val) => setFilter("conversationId", val)}
                >
                  <SelectTrigger className="h-9 text-xs bg-accent-purple-surface/20 border-accent-purple-border/85 text-text-main rounded-lg shadow-xs cursor-pointer">
                    <div className="flex items-center gap-1.5 truncate">
                      <MessageSquare className="h-3.5 w-3.5 text-accent-purple shrink-0" />
                      <SelectValue placeholder="All Conversations" />
                    </div>
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    <SelectItem value="all">All Conversations</SelectItem>
                    {conversationList.map((c) => (
                      <SelectItem
                        key={c.conversation_id}
                        value={c.conversation_id}
                      >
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
              onSortChange={(val) => setFilter("sort", val)}
              sortOptions={[
                { value: "modified_at", label: "Last Modified" },
                { value: "size", label: "File Size" },
                { value: "name", label: "Name (A-Z)" },
              ]}
              order={order}
              onOrderToggle={() =>
                setFilter("order", order === "desc" ? "asc" : "desc")
              }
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
        <PageLayout.FilterChips
          chips={activeChips}
          onClearAll={clearAllFilters}
        />
      </PageLayout.Toolbar>

      {/* ---------------- 4. Main Body: Split View vs Grid View ---------------- */}
      <AsyncBoundary
        resetKeys={[filterParams, viewMode]}
        errorTitle="Failed to load artifacts"
        fallback={
          viewMode === "split" ? (
            <SplitReaderSkeleton listCount={5} label="Loading artifacts" />
          ) : (
            <EntityGridSkeleton count={8} label="Loading artifacts" />
          )
        }
      >
        <ArtifactsBody
          filterParams={filterParams}
          viewMode={viewMode}
          hasActiveFilters={hasActiveFilters}
          clearAllFilters={clearAllFilters}
          selectedArtifact={selectedArtifact}
          onSelectedArtifactSync={setSelectedArtifact}
          onSelectArtifact={handleSelectArtifact}
          modalArtifact={modalArtifact}
          onCloseModal={handleCloseModal}
          readerExpanded={readerExpanded}
          onToggleExpand={handleToggleExpand}
          onCopyPath={handleCopyPath}
          onBackupArtifact={handleBackupArtifact}
          onFilterProject={handleFilterProject}
          onFilterConversation={handleFilterConversation}
          onStatsUpdate={setStats}
        />
      </AsyncBoundary>
    </PageLayout>
  );
}

export default ArtifactsPage;
