import * as React from "react";
import { useSearchParams } from "react-router-dom";
import { useSuspenseInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { fetchProjects } from "../../api/projects.js";
import { PageLayout } from "../layout/PageLayout.jsx";
import { ProjectCard } from "../projects/ProjectCard.jsx";
import { AsyncBoundary } from "../common/AsyncBoundary.jsx";
import { ProjectGridSkeleton } from "../common/Skeletons.jsx";
import { InfiniteScrollSentinel } from "../common/InfiniteScrollSentinel.jsx";
import { Button } from "../ui/button.jsx";
import { useToast } from "../ui/toast.jsx";
import { useContextMenu } from "../ui/context-menu.jsx";
import { useSettings } from "../../hooks/useSettings.js";
import { useDebouncedSearch } from "../../hooks/useDebouncedSearch.js";
import {
  FolderGit2,
  GitBranch,
  RotateCcw,
  RefreshCw,
  Filter,
  ArrowUpDown,
  MessageSquare,
} from "lucide-react";
import { cn } from "../../lib/utils.js";

const PROJECTS_BATCH_SIZE = 12;

function filterAndSortProjectsLocal(
  rawProjects,
  { search, activity, type, sort, order },
) {
  let result = [...rawProjects];

  if (search) {
    const q = search.toLowerCase();
    result = result.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.workspace_path && p.workspace_path.toLowerCase().includes(q)) ||
        (p.project_id && p.project_id.toLowerCase().includes(q)),
    );
  }

  if (activity === "active7d") {
    const cutoff = Date.now() - 7 * 86400 * 1000;
    result = result.filter(
      (p) => p.last_activity && Date.parse(p.last_activity) >= cutoff,
    );
  } else if (activity === "active30d") {
    const cutoff = Date.now() - 30 * 86400 * 1000;
    result = result.filter(
      (p) => p.last_activity && Date.parse(p.last_activity) >= cutoff,
    );
  } else if (activity === "highVolume") {
    result = result.filter((p) => (p.conversation_count || 0) >= 10);
  }

  if (type === "local") {
    result = result.filter((p) => p.is_local_dir);
  } else if (type === "subagents") {
    result = result.filter((p) => (p.subagent_count || 0) > 0);
  } else if (type === "roots") {
    result = result.filter(
      (p) => (p.root_count || 0) > 0 && (p.subagent_count || 0) === 0,
    );
  }

  result.sort((a, b) => {
    let cmp;
    if (sort === "last_activity") {
      cmp =
        (Date.parse(a.last_activity || "") || 0) -
        (Date.parse(b.last_activity || "") || 0);
    } else if (sort === "name") {
      cmp = a.name.localeCompare(b.name);
    } else if (sort === "root_count") {
      cmp = (a.root_count || 0) - (b.root_count || 0);
    } else if (sort === "subagent_count") {
      cmp = (a.subagent_count || 0) - (b.subagent_count || 0);
    } else {
      cmp = (a.conversation_count || 0) - (b.conversation_count || 0);
    }
    return order === "desc" ? -cmp : cmp;
  });

  return result;
}

function ProjectsFeed({
  filterParams,
  hasActiveFilters,
  clearAllFilters,
  onSelectProject,
  onCopyWorkspacePath,
}) {
  const { data, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useSuspenseInfiniteQuery({
      queryKey: ["projects", filterParams],
      initialPageParam: 1,
      queryFn: ({ pageParam }) =>
        fetchProjects({
          page: pageParam,
          pageSize: filterParams.pageSize,
          search: filterParams.search || undefined,
          sort: filterParams.sort,
          order: filterParams.order,
          activity:
            filterParams.activity !== "all" ? filterParams.activity : undefined,
          type: filterParams.type !== "all" ? filterParams.type : undefined,
        }),
      getNextPageParam: (lastPage) => {
        const pag = lastPage?.pagination;
        if (!pag) return undefined;
        if (pag.hasMore) return (pag.page || 1) + 1;
        if (pag.page && pag.totalPages && pag.page < pag.totalPages)
          return pag.page + 1;
        return undefined;
      },
    });

  const projects = React.useMemo(() => {
    const pages = data?.pages || [];
    // If server returned paginated payload, flatten directly; if unpaginated mock, filter/sort locally
    if (pages[0]?.pagination) {
      return pages.flatMap((p) => p.projects || []);
    }
    return filterAndSortProjectsLocal(pages[0]?.projects || [], filterParams);
  }, [data, filterParams]);

  const totalCount = data?.pages?.[0]?.pagination?.total ?? projects.length;

  const handleSelectProjectObj = React.useCallback(
    (name) => onSelectProject?.({ name }),
    [onSelectProject],
  );

  if (projects.length === 0) {
    return (
      <PageLayout.EmptyState
        icon={FolderGit2}
        title="No Projects Found"
        description={
          hasActiveFilters
            ? "No projects match your active search terms or filter criteria. Try adjusting your query."
            : "No workspace projects cataloged in database."
        }
        actionLabel={hasActiveFilters ? "Clear All Project Filters" : undefined}
        onAction={clearAllFilters}
      />
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4.5">
        {projects.map((proj) => (
          <ProjectCard
            key={proj.name}
            project={proj}
            onSelectProject={handleSelectProjectObj}
            onCopyPath={onCopyWorkspacePath}
          />
        ))}
      </div>

      <InfiniteScrollSentinel
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        fetchNextPage={fetchNextPage}
        totalLoaded={projects.length}
        totalCount={totalCount}
        itemLabel="projects"
      />
    </>
  );
}

export function ProjectsView({ onSelectProject }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { showSuccess, showError } = useToast();
  const { openContextMenu } = useContextMenu();
  const { settings } = useSettings();

  const pPageSize =
    Number(searchParams.get("pPageSize")) ||
    settings?.pageSize ||
    PROJECTS_BATCH_SIZE;
  const pSearch = searchParams.get("pSearch") || "";
  const pSort = searchParams.get("pSort") || "conversations";
  const pOrder = searchParams.get("pOrder") || "desc";
  const pActivity = searchParams.get("pActivity") || "all";
  const pType = searchParams.get("pType") || "all";

  const setProjectFilter = React.useCallback(
    (key, value) => {
      const next = new URLSearchParams(searchParams);
      if (value && value !== "all") {
        next.set(key, value);
      } else {
        next.delete(key);
      }
      next.delete("pPage");
      setSearchParams(next);
    },
    [searchParams, setSearchParams],
  );

  const [projectSearchInput, setProjectSearchInput] = useDebouncedSearch(
    pSearch,
    300,
    (val) => setProjectFilter("pSearch", val),
  );

  const clearAllProjectFilters = React.useCallback(() => {
    setProjectSearchInput("");
    const next = new URLSearchParams(searchParams);
    next.set("view", "projects");
    next.delete("pSearch");
    next.delete("pActivity");
    next.delete("pType");
    next.delete("pSort");
    next.delete("pOrder");
    next.delete("pPage");
    setSearchParams(next);
  }, [setProjectSearchInput, searchParams, setSearchParams]);

  const filterParams = React.useMemo(
    () => ({
      pageSize: pPageSize,
      search: pSearch.trim(),
      sort: pSort,
      order: pOrder,
      activity: pActivity,
      type: pType,
    }),
    [pPageSize, pSearch, pSort, pOrder, pActivity, pType],
  );

  const hasActiveProjectFilters = Boolean(
    pSearch ||
    (pActivity && pActivity !== "all") ||
    (pType && pType !== "all") ||
    pOrder === "asc" ||
    pSort !== "conversations",
  );

  const handleCopyWorkspacePath = React.useCallback(
    async (pathStr) => {
      try {
        await navigator.clipboard.writeText(pathStr);
        showSuccess("Workspace path copied", pathStr);
      } catch {
        showError("Failed to copy", pathStr);
      }
    },
    [showSuccess, showError],
  );

  const activeChips = React.useMemo(() => {
    const chips = [];
    if (pSearch) {
      chips.push({
        id: "pSearch",
        label: `Search: "${pSearch}"`,
        onRemove: () => {
          setProjectSearchInput("");
          setProjectFilter("pSearch", "");
        },
      });
    }
    if (pActivity && pActivity !== "all") {
      const labels = {
        active7d: "Past 7 Days",
        active30d: "Past 30 Days",
        highVolume: "10+ Chats",
      };
      chips.push({
        id: "pActivity",
        label: `Activity: ${labels[pActivity] || pActivity}`,
        onRemove: () => setProjectFilter("pActivity", "all"),
      });
    }
    if (pType && pType !== "all") {
      const labels = {
        local: "Local Repos",
        subagents: "With Subagents",
        roots: "Root Only",
      };
      chips.push({
        id: "pType",
        label: `Type: ${labels[pType] || pType}`,
        onRemove: () => setProjectFilter("pType", "all"),
      });
    }
    if (pOrder === "asc") {
      chips.push({
        id: "pOrder",
        label: "Order: Ascending",
        onRemove: () => setProjectFilter("pOrder", "desc"),
      });
    }
    if (pSort !== "conversations") {
      const sortLabels = {
        last_activity: "Last Active",
        name: "Project Name",
        root_count: "Root Sessions",
        subagent_count: "Subagents",
      };
      chips.push({
        id: "pSort",
        label: `Sorted: ${sortLabels[pSort] || pSort}`,
        onRemove: () => setProjectFilter("pSort", "conversations"),
      });
    }
    return chips;
  }, [
    pSearch,
    pActivity,
    pType,
    pOrder,
    pSort,
    setProjectFilter,
    setProjectSearchInput,
  ]);

  const handleProjectsToolbarContextMenu = (e) => {
    openContextMenu(
      e,
      [
        {
          id: "proj-view-convs",
          label: "Switch to Conversations Feed",
          icon: MessageSquare,
          onSelect: () => {
            const next = new URLSearchParams(searchParams);
            next.set("view", "conversations");
            setSearchParams(next);
          },
        },
        {
          id: "proj-refresh",
          label: "Refresh Projects",
          icon: RefreshCw,
          onSelect: () =>
            queryClient.invalidateQueries({ queryKey: ["projects"] }),
        },
        { type: "separator" },
        {
          id: "proj-activity-sub",
          type: "submenu",
          label: "Filter by Activity",
          icon: Filter,
          items: [
            { id: "act-all", label: "All", value: "all" },
            { id: "act-7d", label: "Past 7 Days", value: "active7d" },
            { id: "act-30d", label: "Past 30 Days", value: "active30d" },
            { id: "act-high", label: "10+ Chats", value: "highVolume" },
          ].map((opt) => ({
            id: opt.id,
            label: opt.label,
            checked: (pActivity || "all") === opt.value,
            onSelect: () => setProjectFilter("pActivity", opt.value),
          })),
        },
        {
          id: "proj-type-sub",
          type: "submenu",
          label: "Filter by Type",
          icon: GitBranch,
          items: [
            { id: "type-all", label: "All", value: "all" },
            { id: "type-local", label: "Local Repos", value: "local" },
            { id: "type-sub", label: "With Subagents", value: "subagents" },
            { id: "type-roots", label: "Root Only", value: "roots" },
          ].map((opt) => ({
            id: opt.id,
            label: opt.label,
            checked: (pType || "all") === opt.value,
            onSelect: () => setProjectFilter("pType", opt.value),
          })),
        },
        {
          id: "proj-sort-sub",
          type: "submenu",
          label: "Sort Projects",
          icon: ArrowUpDown,
          items: [
            ...[
              { value: "conversations", label: "Total Conversations" },
              { value: "last_activity", label: "Last Active Date" },
              { value: "name", label: "Project Name (A-Z)" },
              { value: "root_count", label: "Root Sessions" },
              { value: "subagent_count", label: "Subagents Count" },
            ].map((opt) => ({
              id: `psort-${opt.value}`,
              label: opt.label,
              checked: pSort === opt.value,
              onSelect: () => setProjectFilter("pSort", opt.value),
            })),
            { type: "separator" },
            {
              id: "psort-order-toggle",
              label:
                pOrder === "desc"
                  ? "Order: Ascending"
                  : "Order: Descending",
              onSelect: () =>
                setProjectFilter("pOrder", pOrder === "desc" ? "asc" : "desc"),
            },
          ],
        },
        hasActiveProjectFilters && { type: "separator" },
        hasActiveProjectFilters && {
          id: "proj-reset",
          label: "Reset All Project Filters",
          icon: RotateCcw,
          variant: "destructive",
          onSelect: clearAllProjectFilters,
        },
      ],
      { label: "Projects filter menu" },
    );
  };

  return (
    <>
      <PageLayout.Toolbar onContextMenu={handleProjectsToolbarContextMenu}>
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
          <PageLayout.SearchInput
            placeholder="Search projects by name, directory path, or repository..."
            value={projectSearchInput}
            onChange={setProjectSearchInput}
            onClear={() => {
              setProjectSearchInput("");
              setProjectFilter("pSearch", "");
            }}
          />

          <PageLayout.SortControls
            sort={pSort}
            onSortChange={(val) => setProjectFilter("pSort", val)}
            sortOptions={[
              { value: "conversations", label: "Total Conversations" },
              { value: "last_activity", label: "Last Active Date" },
              { value: "name", label: "Project Name (A-Z)" },
              { value: "root_count", label: "Root Sessions" },
              { value: "subagent_count", label: "Subagents Count" },
            ]}
            order={pOrder}
            onOrderToggle={() =>
              setProjectFilter("pOrder", pOrder === "desc" ? "asc" : "desc")
            }
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-accent-blue-border/60">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-presence-active font-semibold text-[11px]">
                Activity:
              </span>
              <div className="inline-flex p-0.5 rounded-lg bg-presence-active-surface/60 border border-presence-active-border/80">
                {[
                  { id: "all", label: "All" },
                  { id: "active7d", label: "Past 7 Days" },
                  { id: "active30d", label: "Past 30 Days" },
                  { id: "highVolume", label: "10+ Chats" },
                ].map((item) => {
                  const isActive = (pActivity || "all") === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setProjectFilter("pActivity", item.id)}
                      className={cn(
                        "px-2.5 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer flex items-center gap-1.5",
                        isActive
                          ? "bg-presence-active text-white shadow-xs font-semibold"
                          : "text-presence-active/85 hover:text-presence-active hover:bg-white/75",
                      )}
                    >
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-accent-purple font-semibold text-[11px]">
                Type:
              </span>
              <div className="inline-flex p-0.5 rounded-lg bg-accent-purple-surface/55 border border-accent-purple-border/80">
                {[
                  { id: "all", label: "All" },
                  { id: "local", label: "Local Repos" },
                  { id: "subagents", label: "With Subagents", icon: GitBranch },
                  { id: "roots", label: "Root Only" },
                ].map((item) => {
                  const isActive = (pType || "all") === item.id;
                  const IconComp = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setProjectFilter("pType", item.id)}
                      className={cn(
                        "px-2.5 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer flex items-center gap-1.5",
                        isActive
                          ? "bg-accent-purple text-white shadow-xs font-semibold"
                          : "text-accent-purple/85 hover:text-accent-purple hover:bg-white/75",
                      )}
                    >
                      {IconComp && (
                        <IconComp
                          className={cn(
                            "h-3 w-3",
                            isActive ? "text-white" : "text-accent-purple",
                          )}
                        />
                      )}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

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

        <PageLayout.FilterChips
          chips={activeChips}
          onClearAll={clearAllProjectFilters}
        />
      </PageLayout.Toolbar>

      <AsyncBoundary
        fallback={<ProjectGridSkeleton count={6} />}
        errorTitle="Failed to load projects"
        resetKeys={[filterParams]}
      >
        <ProjectsFeed
          filterParams={filterParams}
          hasActiveFilters={hasActiveProjectFilters}
          clearAllFilters={clearAllProjectFilters}
          onSelectProject={onSelectProject}
          onCopyWorkspacePath={handleCopyWorkspacePath}
        />
      </AsyncBoundary>
    </>
  );
}

export default ProjectsView;
