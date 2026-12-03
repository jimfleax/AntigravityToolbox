import * as React from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import {
  useSuspenseInfiniteQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { fetchConversations } from "../api/conversations.js";
import { launchConversation } from "../api/operations.js";
import { PageLayout } from "../components/layout/PageLayout.jsx";
import { AsyncBoundary } from "../components/common/AsyncBoundary.jsx";
import { ConversationListSkeleton } from "../components/common/Skeletons.jsx";
import { InfiniteScrollSentinel } from "../components/common/InfiniteScrollSentinel.jsx";
import { useToast } from "../components/ui/toast.jsx";
import { useContextMenu } from "../components/ui/context-menu.jsx";
import { useSettings, resolvePollingInterval } from "../hooks/useSettings.js";
import { useDebouncedSearch } from "../hooks/useDebouncedSearch.js";
import { useClipboardAction } from "../hooks/useClipboardAction.js";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "../components/ui/select.jsx";
import { DeleteModal } from "../components/modals/DeleteModal.jsx";
import { Button } from "../components/ui/button.jsx";
import { ConversationCard } from "../components/conversations/ConversationCard.jsx";
import { ProjectsView } from "../components/conversations/ProjectsView.jsx";
import {
  MessageSquare,
  FolderGit2,
  GitBranch,
  RotateCcw,
  RefreshCw,
  ArrowUpDown,
  Filter,
} from "lucide-react";
import { cn } from "../lib/utils.js";

function ConversationsFeed({
  filterParams,
  pollIntervalMs,
  hasActiveFilters,
  clearAllFilters,
  onOpenConversation,
  onCopyId,
  onCopyResume,
  onLaunchTerminal,
  onFilterProject,
  onBackupConversation,
  onDeleteConversation,
  launchingId,
}) {
  const { data, hasNextPage, isFetchingNextPage, fetchNextPage, isFetching } =
    useSuspenseInfiniteQuery({
      queryKey: ["conversations", filterParams],
      initialPageParam: 1,
      queryFn: ({ pageParam }) =>
        fetchConversations({ ...filterParams, page: pageParam }),
      getNextPageParam: (lastPage) => {
        const pag = lastPage?.pagination;
        if (!pag) return undefined;
        if (pag.hasMore) return (pag.page || 1) + 1;
        if (pag.page && pag.totalPages && pag.page < pag.totalPages)
          return pag.page + 1;
        return undefined;
      },
      refetchInterval: pollIntervalMs,
      refetchIntervalInBackground: false,
    });

  const conversations = React.useMemo(
    () => (data?.pages || []).flatMap((p) => p.data || []),
    [data],
  );
  const totalCount =
    data?.pages?.[0]?.pagination?.total ?? conversations.length;

  if (conversations.length === 0) {
    return (
      <PageLayout.EmptyState
        icon={MessageSquare}
        title="No Conversations Found"
        description={
          hasActiveFilters
            ? "No conversations match the currently applied filters. Try adjusting or clearing search terms."
            : "No Antigravity conversations cataloged in database."
        }
        actionLabel={hasActiveFilters ? "Clear All Filters" : undefined}
        onAction={clearAllFilters}
      />
    );
  }

  return (
    <>
      <div
        className={cn(
          "space-y-3 transition-opacity duration-150",
          isFetching && !isFetchingNextPage && "opacity-70",
        )}
      >
        {conversations.map((conv) => (
          <ConversationCard
            key={conv.conversation_id}
            conversation={conv}
            onClick={onOpenConversation}
            onCopyId={onCopyId}
            onCopyResume={onCopyResume}
            onLaunchTerminal={onLaunchTerminal}
            onFilterProject={onFilterProject}
            onBackup={onBackupConversation}
            onDelete={onDeleteConversation}
            launching={launchingId === conv.conversation_id}
          />
        ))}
      </div>

      <InfiniteScrollSentinel
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        fetchNextPage={fetchNextPage}
        totalLoaded={conversations.length}
        totalCount={totalCount}
        itemLabel="conversations"
      />
    </>
  );
}

export function ConversationsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showSuccess, showError } = useToast();
  const { openContextMenu } = useContextMenu();
  const copyToClipboard = useClipboardAction();

  const [deleteTarget, setDeleteTarget] = React.useState(null);
  const [launchingId, setLaunchingId] = React.useState(null);
  const { settings } = useSettings();

  // View mode: defaults to settings preference, toggleable via URL 'view' param
  const defaultView = settings?.conversationsDefaultView || "conversations";
  const viewParam = searchParams.get("view");
  const viewMode =
    viewParam === "projects" || viewParam === "conversations"
      ? viewParam
      : defaultView;

  // ----------------------------------------------------
  // CONVERSATIONS VIEW STATE & FILTERS
  // ----------------------------------------------------
  const defaultNesting =
    settings?.hideSubagentsByDefault === false ? "all" : "root";
  const pollIntervalMs = resolvePollingInterval(settings);
  const pageSize =
    Number(searchParams.get("pageSize")) || settings?.pageSize || 15;
  const search = searchParams.get("search") || "";
  const project = searchParams.get("project") || "";
  const source = searchParams.get("source") || "";
  const status = searchParams.get("status") || "";
  const nesting = searchParams.get("nesting") || defaultNesting;
  const sort = searchParams.get("sort") || "last_modified_time";
  const order = searchParams.get("order") || "desc";

  const setFilter = React.useCallback(
    (key, value) => {
      const next = new URLSearchParams(searchParams);
      if (key === "nesting") {
        if (value && value !== defaultNesting) {
          next.set(key, value);
        } else {
          next.delete(key);
        }
      } else if (value && value !== "all") {
        next.set(key, value);
      } else {
        next.delete(key);
      }
      next.delete("page");
      setSearchParams(next);
    },
    [searchParams, setSearchParams, defaultNesting],
  );

  const [searchInput, setSearchInput] = useDebouncedSearch(search, 300, (val) =>
    setFilter("search", val),
  );

  const clearAllFilters = React.useCallback(() => {
    setSearchInput("");
    const next = new URLSearchParams();
    if (viewMode === "projects") {
      next.set("view", "projects");
    }
    setSearchParams(next);
  }, [setSearchInput, viewMode, setSearchParams]);

  // Construct API params for conversations infinite feed
  const filterParams = React.useMemo(
    () => ({
      pageSize,
      sort,
      order,
      search: search.trim() || undefined,
      project: project || undefined,
      source: source || undefined,
      status: status || undefined,
      nesting: nesting || undefined,
    }),
    [pageSize, sort, order, search, project, source, status, nesting],
  );

  const handleOpenConversation = React.useCallback(
    (conv) => navigate(`/conversations/${conv.conversation_id}`),
    [navigate],
  );

  const handleBackupConversation = React.useCallback(
    (conv) => {
      const appDir =
        conv.app_data_dir ||
        (conv.source === "ide" ? "antigravity" : "antigravity-cli");
      navigate(
        `/sync?preselect=${encodeURIComponent(`chat:${appDir}:${conv.conversation_id}`)}`,
      );
    },
    [navigate],
  );

  const handleDeleteConversation = React.useCallback(
    (conv) => setDeleteTarget(conv),
    [],
  );

  const handleLaunchTerminal = React.useCallback(
    async (id, e) => {
      if (e) e.stopPropagation();
      try {
        setLaunchingId(id);
        await launchConversation(id);
        showSuccess(
          "Launched session in terminal",
          `Conversation: ${id.slice(0, 8)}...`,
        );
      } catch (err) {
        showError("Failed to launch terminal", err.message);
      } finally {
        setLaunchingId(null);
      }
    },
    [showSuccess, showError],
  );

  const handleCopyId = React.useCallback(
    (id) => copyToClipboard(id, "Conversation ID copied"),
    [copyToClipboard],
  );

  const handleCopyResume = React.useCallback(
    (id) =>
      copyToClipboard(`agy --conversation ${id}`, "Resume command copied"),
    [copyToClipboard],
  );

  const handleFilterProject = React.useCallback(
    (projName) => setFilter("project", projName),
    [setFilter],
  );

  const handleToolbarContextMenu = (e) => {
    openContextMenu(
      e,
      [
        {
          id: "convs-view-projects",
          label: "Switch to Projects Directory",
          icon: FolderGit2,
          onSelect: () => {
            const next = new URLSearchParams(searchParams);
            next.set("view", "projects");
            setSearchParams(next);
          },
        },
        {
          id: "convs-refresh",
          label: "Refresh Conversations",
          icon: RefreshCw,
          onSelect: () =>
            queryClient.invalidateQueries({ queryKey: ["conversations"] }),
        },
        { type: "separator" },
        {
          id: "convs-status-sub",
          type: "submenu",
          label: "Filter by Status",
          icon: Filter,
          items: [
            { id: "st-all", label: "All", value: "all" },
            { id: "st-running", label: "Running", value: "running" },
            { id: "st-active", label: "Active", value: "active" },
            { id: "st-idle", label: "Idle", value: "idle" },
            { id: "st-completed", label: "Completed", value: "completed" },
          ].map((opt) => ({
            id: opt.id,
            label: opt.label,
            checked: (status || "all") === opt.value,
            onSelect: () => setFilter("status", opt.value),
          })),
        },
        {
          id: "convs-structure-sub",
          type: "submenu",
          label: "Filter by Structure",
          icon: GitBranch,
          items: [
            { id: "str-all", label: "All", value: "all" },
            { id: "str-root", label: "Root Sessions", value: "root" },
            { id: "str-sub", label: "Subagents", value: "subagents" },
          ].map((opt) => ({
            id: opt.id,
            label: opt.label,
            checked: (nesting || "all") === opt.value,
            onSelect: () => setFilter("nesting", opt.value),
          })),
        },
        {
          id: "convs-source-sub",
          type: "submenu",
          label: "Filter by Source",
          icon: MessageSquare,
          items: [
            { id: "src-all", label: "All Sources", value: "all" },
            { id: "src-cli", label: "Antigravity CLI", value: "cli" },
            { id: "src-ide", label: "Antigravity IDE", value: "ide" },
          ].map((opt) => ({
            id: opt.id,
            label: opt.label,
            checked: (source || "all") === opt.value,
            onSelect: () => setFilter("source", opt.value),
          })),
        },
        {
          id: "convs-sort-sub",
          type: "submenu",
          label: "Sort Conversations",
          icon: ArrowUpDown,
          items: [
            ...[
              { value: "last_modified_time", label: "Last Active" },
              { value: "step_count", label: "Turn Count" },
              { value: "title", label: "Title (A-Z)" },
              { value: "last_user_input_time", label: "User Input Time" },
            ].map((opt) => ({
              id: `sort-${opt.value}`,
              label: opt.label,
              checked: sort === opt.value,
              onSelect: () => setFilter("sort", opt.value),
            })),
            { type: "separator" },
            {
              id: "sort-order-toggle",
              label:
                order === "desc"
                  ? "Order: Ascending"
                  : "Order: Descending",
              onSelect: () =>
                setFilter("order", order === "desc" ? "asc" : "desc"),
            },
          ],
        },
        hasActiveConversationFilters && { type: "separator" },
        hasActiveConversationFilters && {
          id: "convs-reset",
          label: "Reset All Filters",
          icon: RotateCcw,
          variant: "destructive",
          onSelect: clearAllFilters,
        },
      ],
      { label: "Conversations filter menu" },
    );
  };

  const hasActiveConversationFilters = Boolean(
    search ||
    (project && project !== "all") ||
    (source && source !== "all") ||
    (status && status !== "all") ||
    nesting !== defaultNesting ||
    order === "asc" ||
    sort !== "last_modified_time",
  );

  const conversationFilterChips = React.useMemo(() => {
    const chips = [];
    if (search) {
      chips.push({
        id: "search",
        label: `Search: "${search}"`,
        onRemove: () => {
          setSearchInput("");
          setFilter("search", "");
        },
      });
    }
    if (project && project !== "all") {
      chips.push({
        id: "project",
        label: `Project: ${project}`,
        onRemove: () => setFilter("project", "all"),
      });
    }
    if (status && status !== "all") {
      const labels = {
        running: "Running",
        active: "Active Locks",
        idle: "Idle",
        completed: "Completed",
        killed: "Killed",
      };
      chips.push({
        id: "status",
        label: `Status: ${labels[status] || status}`,
        onRemove: () => setFilter("status", "all"),
      });
    }
    if (source && source !== "all") {
      chips.push({
        id: "source",
        label: `Source: ${source === "cli" ? "Antigravity CLI" : "Antigravity IDE"}`,
        onRemove: () => setFilter("source", "all"),
      });
    }
    if (nesting !== defaultNesting) {
      const labels = {
        all: "All (incl. Subagents)",
        root: "Root Only",
        subagents: "Subagents",
      };
      chips.push({
        id: "nesting",
        label: `Structure: ${labels[nesting] || nesting}`,
        onRemove: () => setFilter("nesting", defaultNesting),
      });
    }
    if (order === "asc") {
      chips.push({
        id: "order",
        label: "Order: Ascending",
        onRemove: () => setFilter("order", "desc"),
      });
    }
    if (sort !== "last_modified_time") {
      const sortLabels = {
        step_count: "Turn Count",
        title: "Title",
        last_user_input_time: "User Input Time",
      };
      chips.push({
        id: "sort",
        label: `Sorted: ${sortLabels[sort] || sort}`,
        onRemove: () => setFilter("sort", "last_modified_time"),
      });
    }
    return chips;
  }, [
    search,
    project,
    status,
    source,
    nesting,
    order,
    sort,
    setFilter,
    setSearchInput,
    defaultNesting,
  ]);

  return (
    <PageLayout size="default">
      {/* Page Title & View Toggle */}
      <PageLayout.Header
        icon={viewMode === "projects" ? FolderGit2 : MessageSquare}
        title={viewMode === "projects" ? "Projects Directory" : "Conversations"}
        description="Catalog, filter, and inspect agent workflows across all discovered projects."
        actions={
          <PageLayout.ViewToggle
            value={viewMode}
            onChange={(newView) => {
              const next = new URLSearchParams(searchParams);
              next.set("view", newView);
              setSearchParams(next);
            }}
            layoutId="conversationsViewToggle"
            options={[
              {
                value: "conversations",
                label: "Conversations",
                icon: MessageSquare,
                title: "Conversations feed",
              },
              {
                value: "projects",
                label: "Projects",
                icon: FolderGit2,
                title: "Projects directory",
              },
            ]}
          />
        }
      />

      {/* Main Content Area */}
      {viewMode === "conversations" ? (
        <>
          {/* CONVERSATIONS CONTROL PANEL */}
          <PageLayout.Toolbar onContextMenu={handleToolbarContextMenu}>
            {/* Row 1: Search & Sort Controls */}
            <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
              <PageLayout.SearchInput
                placeholder="Search conversations by title or first prompt..."
                value={searchInput}
                onChange={setSearchInput}
                onClear={() => {
                  setSearchInput("");
                  setFilter("search", "");
                }}
              />

              <PageLayout.SortControls
                sort={sort}
                onSortChange={(val) => setFilter("sort", val)}
                sortOptions={[
                  { value: "last_modified_time", label: "Last Active" },
                  { value: "step_count", label: "Turn Count" },
                  { value: "title", label: "Title (A-Z)" },
                  { value: "last_user_input_time", label: "User Input Time" },
                ]}
                order={order}
                onOrderToggle={() =>
                  setFilter("order", order === "desc" ? "asc" : "desc")
                }
              />
            </div>

            {/* Row 2: Status & Nesting Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-accent-blue-border/60">
              <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="text-accent-blue font-semibold text-[11px]">
                    Status:
                  </span>
                  <div className="inline-flex p-0.5 rounded-lg bg-accent-blue-surface/60 border border-accent-blue-border/80">
                    {[
                      { id: "all", label: "All" },
                      { id: "running", label: "Running" },
                      { id: "active", label: "Active" },
                      { id: "idle", label: "Idle" },
                      { id: "completed", label: "Completed" },
                    ].map((item) => {
                      const isActive = (status || "all") === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setFilter("status", item.id)}
                          className={cn(
                            "px-2.5 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer flex items-center gap-1.5",
                            isActive
                              ? "bg-accent-blue text-white shadow-xs font-semibold"
                              : "text-accent-blue/80 hover:text-accent-blue hover:bg-white/75",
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
                    Structure:
                  </span>
                  <div className="inline-flex p-0.5 rounded-lg bg-accent-purple-surface/55 border border-accent-purple-border/80">
                    {[
                      { id: "all", label: "All" },
                      { id: "root", label: "Root Sessions" },
                      { id: "subagents", label: "Subagents", icon: GitBranch },
                    ].map((item) => {
                      const isActive = (nesting || "all") === item.id;
                      const IconComp = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setFilter("nesting", item.id)}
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

                <div className="flex items-center gap-1.5">
                  <span className="text-accent-blue font-semibold text-[11px]">
                    Source:
                  </span>
                  <Select
                    value={source || "all"}
                    onValueChange={(val) => setFilter("source", val)}
                  >
                    <SelectTrigger className="h-7 w-[130px] px-2 py-0 text-[11px]">
                      <SelectValue placeholder="All Sources" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all" className="text-xs">
                        All Sources
                      </SelectItem>
                      <SelectItem value="cli" className="text-xs">
                        Antigravity CLI
                      </SelectItem>
                      <SelectItem value="ide" className="text-xs">
                        Antigravity IDE
                      </SelectItem>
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

            <PageLayout.FilterChips
              chips={conversationFilterChips}
              onClearAll={clearAllFilters}
            />
          </PageLayout.Toolbar>

          {/* Conversations Feed (Suspense + Infinite Scroll) */}
          <AsyncBoundary
            fallback={<ConversationListSkeleton count={5} />}
            errorTitle="Failed to load conversations"
            resetKeys={[filterParams]}
          >
            <ConversationsFeed
              filterParams={filterParams}
              pollIntervalMs={pollIntervalMs}
              hasActiveFilters={hasActiveConversationFilters}
              clearAllFilters={clearAllFilters}
              onOpenConversation={handleOpenConversation}
              onCopyId={handleCopyId}
              onCopyResume={handleCopyResume}
              onLaunchTerminal={handleLaunchTerminal}
              onFilterProject={handleFilterProject}
              onBackupConversation={handleBackupConversation}
              onDeleteConversation={handleDeleteConversation}
              launchingId={launchingId}
            />
          </AsyncBoundary>
        </>
      ) : (
        /* PROJECTS VIEW (DECOMPOSED) */
        <ProjectsView
          onSelectProject={(proj) => {
            const next = new URLSearchParams();
            next.set("view", "conversations");
            next.set("project", proj.name);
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
          queryClient.invalidateQueries({ queryKey: ["conversations"] });
        }}
      />
    </PageLayout>
  );
}

export default ConversationsPage;
