import * as React from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useSuspenseInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchSkills,
  fetchSkillContent,
  openSkillInEditor,
  revealSkillInFolder,
} from "../api/skills.js";
import { SkillCard } from "../components/skills/SkillCard.jsx";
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
  Sparkles,
  RotateCcw,
  LayoutGrid,
  Columns2,
  RefreshCw,
  Filter,
  ArrowUpDown,
} from "lucide-react";

const SOURCE_TABS = [
  {
    id: "all",
    label: "All Skills",
    activeClass: "bg-accent-blue text-white border-accent-blue shadow-xs",
    inactiveClass:
      "bg-accent-blue-surface/45 text-accent-blue border-accent-blue-border hover:bg-accent-blue-surface/85",
    countClass: "text-accent-blue border-accent-blue-border/60",
  },
  {
    id: "user",
    label: "User Skills",
    activeClass: "bg-accent-purple text-white border-accent-purple shadow-xs",
    inactiveClass:
      "bg-accent-purple-surface/50 text-accent-purple border-accent-purple-border hover:bg-accent-purple-surface/85",
    countClass: "text-accent-purple border-accent-purple-border/60",
  },
  {
    id: "builtin",
    label: "Built-in Skills",
    activeClass:
      "bg-presence-active text-white border-presence-active shadow-xs",
    inactiveClass:
      "bg-presence-active-surface/55 text-presence-active border-presence-active-border hover:bg-presence-active-surface/90",
    countClass: "text-presence-active border-presence-active-border/60",
  },
];

function SkillsBody({
  filterParams,
  viewMode,
  hasActiveFilters,
  clearAllFilters,
  selectedSkill,
  onSelectedSkillSync,
  onSelectSkill,
  modalSkill,
  onCloseModal,
  mergedReaderSkill,
  readerExpanded,
  onToggleExpand,
  onOpenEditor,
  onRevealFolder,
  onCopyTrigger,
  onCopyPath,
  onBackupSkill,
  onStatsUpdate,
}) {
  const { data, hasNextPage, isFetchingNextPage, fetchNextPage, isFetching } =
    useSuspenseInfiniteQuery({
      queryKey: ["skills", filterParams],
      initialPageParam: 1,
      queryFn: ({ pageParam }) =>
        fetchSkills({ ...filterParams, page: pageParam }),
      getNextPageParam: (lastPage) => {
        const pag = lastPage?.pagination;
        if (!pag) return undefined;
        if (pag.hasMore) return pag.nextPage ?? (pag.page || 1) + 1;
        if (pag.page && pag.totalPages && pag.page < pag.totalPages)
          return pag.page + 1;
        return undefined;
      },
    });

  const skills = React.useMemo(
    () => (data?.pages || []).flatMap((p) => p.data || []),
    [data],
  );
  const firstPage = data?.pages?.[0];
  const totalCount = firstPage?.pagination?.total ?? skills.length;
  const firstPageStats = firstPage?.stats;

  React.useEffect(() => {
    if (firstPageStats) {
      onStatsUpdate(firstPageStats);
    }
  }, [firstPageStats, onStatsUpdate]);

  React.useEffect(() => {
    if (viewMode === "split" && skills.length > 0 && !selectedSkill) {
      onSelectedSkillSync(skills[0]);
    }
  }, [skills, viewMode, selectedSkill, onSelectedSkillSync]);

  if (skills.length === 0) {
    return (
      <PageLayout.EmptyState
        icon={Sparkles}
        title="No skills found"
        description={
          hasActiveFilters
            ? "No skills match the current filter or search criteria. Try adjusting your query or resetting filters."
            : "No skills found in your global or built-in directories."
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
            {skills.map((sk) => (
              <SkillCard
                key={sk.path}
                skill={sk}
                isSelected={Boolean(
                  selectedSkill && selectedSkill.path === sk.path,
                )}
                onSelect={onSelectSkill}
                onOpenEditor={onOpenEditor}
                onRevealFolder={onRevealFolder}
                onCopyTrigger={onCopyTrigger}
                onCopyPath={onCopyPath}
                onBackup={onBackupSkill}
              />
            ))}

            <InfiniteScrollSentinel
              hasNextPage={hasNextPage}
              isFetchingNextPage={isFetchingNextPage}
              fetchNextPage={fetchNextPage}
              totalLoaded={skills.length}
              totalCount={totalCount}
              itemLabel="skills"
            />
          </div>
        </div>

        {/* Right Column: Sticky SleekMarkdownReader */}
        <div
          className={cn(
            "transition-all",
            readerExpanded ? "lg:col-span-12" : "lg:col-span-7",
            "h-[calc(100vh-140px)] min-h-[420px] sticky top-28",
          )}
        >
          <SleekMarkdownReader
            artifact={mergedReaderSkill}
            isExpanded={readerExpanded}
            onToggleExpand={onToggleExpand}
            onOpenEditor={onOpenEditor}
            onRevealFolder={onRevealFolder}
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
        {skills.map((sk) => (
          <SkillCard
            key={sk.path}
            skill={sk}
            isSelected={false}
            onSelect={onSelectSkill}
            onOpenEditor={onOpenEditor}
            onRevealFolder={onRevealFolder}
            onCopyTrigger={onCopyTrigger}
            onCopyPath={onCopyPath}
            onBackup={onBackupSkill}
          />
        ))}
      </div>

      <InfiniteScrollSentinel
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        fetchNextPage={fetchNextPage}
        totalLoaded={skills.length}
        totalCount={totalCount}
        itemLabel="skills"
      />

      {/* Modal Reader Dialog for Grid View */}
      <Dialog
        open={Boolean(modalSkill)}
        onOpenChange={(open) => !open && onCloseModal()}
      >
        <DialogContent
          hideClose
          className="max-w-5xl h-[85vh] p-0 overflow-hidden bg-transparent border-0 shadow-none"
        >
          {mergedReaderSkill && (
            <SleekMarkdownReader
              artifact={mergedReaderSkill}
              onClose={onCloseModal}
              onOpenEditor={onOpenEditor}
              onRevealFolder={onRevealFolder}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function SkillsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showSuccess, showError } = useToast();
  const { openContextMenu } = useContextMenu();
  const { settings } = useSettings();

  // State from URL Search Params
  const pageSize =
    Number(searchParams.get("pageSize")) || settings?.pageSize || 15;
  const search = searchParams.get("search") || "";
  const source = searchParams.get("source") || "all";
  const sort = searchParams.get("sort") || "name";
  const order = searchParams.get("order") || "asc";
  const viewMode = searchParams.get("view") || "grid"; // Default 'grid' per requirement

  const [selectedSkill, setSelectedSkill] = React.useState(null);
  const [modalSkill, setModalSkill] = React.useState(null);
  const [readerExpanded, setReaderExpanded] = React.useState(false);
  const [stats, setStats] = React.useState({
    total: 0,
    userCount: 0,
    builtinCount: 0,
  });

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
    if (viewMode !== "grid") {
      next.set("view", viewMode);
    }
    setSearchParams(next);
  }, [setSearchInput, setSearchParams, viewMode]);

  // ---------------- Data Queries ----------------
  const filterParams = React.useMemo(
    () => ({
      pageSize,
      search: search.trim() || undefined,
      source: source !== "all" ? source : undefined,
      sort,
      order,
    }),
    [pageSize, search, source, sort, order],
  );

  React.useEffect(() => {
    setSelectedSkill(null);
  }, [filterParams]);

  const activeSkillForReader =
    viewMode === "split" ? selectedSkill : modalSkill;

  // Fetch full skill content when a skill is active in split view or modal
  const { data: activeContentData } = useQuery({
    queryKey: ["activeSkillContent", activeSkillForReader?.path],
    queryFn: () => fetchSkillContent(activeSkillForReader.path),
    enabled: Boolean(activeSkillForReader?.path),
  });

  const mergedReaderSkill = React.useMemo(
    () =>
      activeSkillForReader
        ? { ...activeSkillForReader, ...(activeContentData || {}) }
        : null,
    [activeSkillForReader, activeContentData],
  );

  const handleSelectSkill = React.useCallback(
    (sk) => {
      if (viewMode === "split") {
        setSelectedSkill(sk);
      } else {
        setModalSkill(sk);
      }
    },
    [viewMode],
  );

  const handleCloseModal = React.useCallback(() => setModalSkill(null), []);
  const handleToggleExpand = React.useCallback(
    () => setReaderExpanded((prev) => !prev),
    [],
  );

  // Actions
  const handleOpenEditor = React.useCallback(
    async (sk) => {
      try {
        const res = await openSkillInEditor(sk.path);
        showSuccess(
          "Editor launched",
          res.message || `Opening ${sk.name} in code editor`,
        );
      } catch (err) {
        showError(
          "Failed to open editor",
          err.message || "Error executing editor launch",
        );
      }
    },
    [showSuccess, showError],
  );

  const handleRevealFolder = React.useCallback(
    async (sk) => {
      try {
        const res = await revealSkillInFolder(sk.path);
        showSuccess(
          "Folder revealed",
          res.message || `Opened folder containing ${sk.name}`,
        );
      } catch (err) {
        showError(
          "Failed to reveal folder",
          err.message || "Error opening file manager",
        );
      }
    },
    [showSuccess, showError],
  );

  const handleCopyTrigger = React.useCallback(
    (trigger) => {
      showSuccess("Slash command copied", trigger);
    },
    [showSuccess],
  );

  const handleCopyPath = React.useCallback(
    (path) => {
      showSuccess("Skill path copied to clipboard", path);
    },
    [showSuccess],
  );

  const hasActiveFilters = Boolean(
    search || source !== "all" || order !== "asc" || sort !== "name",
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
        source !== "all" && {
          id: "source",
          label: `Source: ${source}`,
          onRemove: () => setFilter("source", "all"),
        },
        (sort !== "name" || order !== "asc") && {
          id: "sort",
          label: `Sort: ${sort} (${order})`,
          onRemove: () => {
            setFilter("sort", "name");
            setFilter("order", "asc");
          },
        },
      ].filter(Boolean),
    [search, source, sort, order, setFilter, setSearchInput],
  );

  const handleBackupSkill = React.useCallback(
    (s) => {
      const sourceRoot =
        s.sourceRoot ||
        (s.source === "config"
          ? "config-skills"
          : s.source === "agents"
            ? "agents-skills"
            : s.source === "ide"
              ? "ide-skills"
              : "skills");
      const slug = s.slug || s.name;
      navigate(
        `/sync?preselect=${encodeURIComponent(`skill:${sourceRoot}:${slug}`)}`,
      );
    },
    [navigate],
  );

  const filterPillItems = React.useMemo(
    () =>
      SOURCE_TABS.map((tab) => ({
        ...tab,
        count:
          tab.id === "all"
            ? stats.total
            : tab.id === "user"
              ? stats.userCount
              : stats.builtinCount,
      })),
    [stats],
  );

  const handleToolbarContextMenu = (e) => {
    openContextMenu(
      e,
      [
        {
          id: "skills-view-toggle",
          label:
            viewMode === "split"
              ? "Switch to Grid View"
              : "Switch to Split View",
          icon: viewMode === "split" ? LayoutGrid : Columns2,
          onSelect: () =>
            setFilter("view", viewMode === "split" ? "grid" : "split"),
        },
        {
          id: "skills-refresh",
          label: "Refresh Skills",
          icon: RefreshCw,
          onSelect: () =>
            queryClient.invalidateQueries({ queryKey: ["skills"] }),
        },
        { type: "separator" },
        {
          id: "skills-source-sub",
          type: "submenu",
          label: "Filter by Source",
          icon: Filter,
          items: SOURCE_TABS.map((tab) => ({
            id: `skills-src-${tab.id}`,
            label: tab.label,
            checked: source === tab.id,
            onSelect: () => setFilter("source", tab.id),
          })),
        },
        {
          id: "skills-sort-sub",
          type: "submenu",
          label: "Sort Skills",
          icon: ArrowUpDown,
          items: [
            ...[
              { value: "name", label: "Name (A-Z)" },
              { value: "modified_at", label: "Last Modified" },
              { value: "size", label: "File Size" },
            ].map((opt) => ({
              id: `skills-sort-${opt.value}`,
              label: opt.label,
              checked: sort === opt.value,
              onSelect: () => setFilter("sort", opt.value),
            })),
            { type: "separator" },
            {
              id: "skills-order-toggle",
              label:
                order === "desc" ? "Order: Ascending" : "Order: Descending",
              onSelect: () =>
                setFilter("order", order === "desc" ? "asc" : "desc"),
            },
          ],
        },
        hasActiveFilters && { type: "separator" },
        hasActiveFilters && {
          id: "skills-reset",
          label: "Reset All Filters",
          icon: RotateCcw,
          variant: "destructive",
          onSelect: clearAllFilters,
        },
      ],
      { label: "Skills filter menu" },
    );
  };

  return (
    <PageLayout size="default">
      {/* ---------------- 1. Header with View Switcher ---------------- */}
      <PageLayout.Header
        title="Skills"
        icon={Sparkles}
        iconColor="text-accent-blue"
        description="Explore, inspect, and operate with all global and built-in agent skills."
        actions={
          <PageLayout.ViewToggle
            value={viewMode}
            onChange={(val) => setFilter("view", val)}
            layoutId="skillsViewToggle"
            options={[
              {
                value: "grid",
                label: "Grid View",
                icon: LayoutGrid,
                title: "Grid view",
              },
              {
                value: "split",
                label: "Split View",
                icon: Columns2,
                title: "Split reader view",
              },
            ]}
          />
        }
      />

      {/* ---------------- 2. Source Category Filter Pills ---------------- */}
      <PageLayout.FilterPills
        items={filterPillItems}
        activeId={source}
        onChange={(id) => setFilter("source", id)}
        onContextMenu={handleToolbarContextMenu}
      />

      {/* ---------------- 3. Controls & Filter Panel ---------------- */}
      <PageLayout.Toolbar onContextMenu={handleToolbarContextMenu}>
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
          <PageLayout.SearchInput
            placeholder="Search skills by name or description..."
            value={searchInput}
            onChange={setSearchInput}
            onClear={() => {
              setSearchInput("");
              setFilter("search", "");
            }}
          />

          <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
            {/* Sort Dropdown & Order Toggle */}
            <PageLayout.SortControls
              sort={sort}
              onSortChange={(val) => setFilter("sort", val)}
              sortOptions={[
                { value: "name", label: "Name (A-Z)" },
                { value: "modified_at", label: "Last Modified" },
                { value: "size", label: "File Size" },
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

        {/* Active Filter Chips */}
        <PageLayout.FilterChips
          chips={activeChips}
          onClearAll={clearAllFilters}
        />
      </PageLayout.Toolbar>

      {/* ---------------- 4. Main Body: Grid View vs Split View ---------------- */}
      <AsyncBoundary
        resetKeys={[filterParams, viewMode]}
        errorTitle="Failed to load skills"
        fallback={
          viewMode === "split" ? (
            <SplitReaderSkeleton listCount={5} label="Loading skills" />
          ) : (
            <EntityGridSkeleton count={8} label="Loading skills" />
          )
        }
      >
        <SkillsBody
          filterParams={filterParams}
          viewMode={viewMode}
          hasActiveFilters={hasActiveFilters}
          clearAllFilters={clearAllFilters}
          selectedSkill={selectedSkill}
          onSelectedSkillSync={setSelectedSkill}
          onSelectSkill={handleSelectSkill}
          modalSkill={modalSkill}
          onCloseModal={handleCloseModal}
          mergedReaderSkill={mergedReaderSkill}
          readerExpanded={readerExpanded}
          onToggleExpand={handleToggleExpand}
          onOpenEditor={handleOpenEditor}
          onRevealFolder={handleRevealFolder}
          onCopyTrigger={handleCopyTrigger}
          onCopyPath={handleCopyPath}
          onBackupSkill={handleBackupSkill}
          onStatsUpdate={setStats}
        />
      </AsyncBoundary>
    </PageLayout>
  );
}

export default SkillsPage;
