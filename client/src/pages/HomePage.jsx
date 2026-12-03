import * as React from "react";
import { useNavigate, Link, useOutletContext } from "react-router-dom";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { fetchStats, fetchConversations } from "../api/conversations.js";
import { formatDate, getDynamicGreeting } from "../lib/formatters.js";
import { Card } from "../components/ui/card.jsx";
import { Button } from "../components/ui/button.jsx";
import { Skeleton } from "../components/ui/skeleton.jsx";
import { ConversationListSkeleton } from "../components/common/Skeletons.jsx";
import { AsyncBoundary } from "../components/common/AsyncBoundary.jsx";
import { useToast } from "../components/ui/toast.jsx";
import { useContextMenu } from "../components/ui/context-menu.jsx";
import { ConversationCard } from "../components/conversations/ConversationCard.jsx";
import { launchConversation } from "../api/operations.js";
import { useSettings, resolvePollingInterval } from "../hooks/useSettings.js";
import { cn } from "../lib/utils.js";
import {
  MessageSquare,
  Radio,
  Layers,
  FolderGit2,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Calendar,
  GitBranch,
  Search,
  X,
  RefreshCw,
  Copy,
  ExternalLink,
} from "lucide-react";

const LazyDeleteModal = React.lazy(() =>
  import("../components/modals/DeleteModal.jsx").then((m) => ({
    default: m.DeleteModal,
  })),
);
const LazySearchModal = React.lazy(() =>
  import("../components/modals/SearchModal.jsx").then((m) => ({
    default: m.default ?? m.SearchModal,
  })),
);

const NESTING_FILTERS = [
  { id: "root", label: "Root Sessions" },
  { id: "all", label: "All" },
  { id: "subagents", label: "Subagents", icon: GitBranch },
];

const INITIAL_RECENT_LIMIT = 5;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function HomeKpiSkeleton() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {[1, 2, 3, 4].map((i) => (
        <Card
          key={i}
          className="p-4 sm:p-5 min-h-[105px] flex items-center justify-between gap-4 border border-border-subtle bg-card"
        >
          <div className="space-y-3 flex-1">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-9 w-20" />
          </div>
          <Skeleton className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl shrink-0" />
        </Card>
      ))}
    </div>
  );
}

function HomeRecentSkeleton() {
  return <ConversationListSkeleton count={4} />;
}

function HomeKpiGrid({ animationsEnabled, pollIntervalMs }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { openContextMenu } = useContextMenu();
  const { showSuccess } = useToast();
  const { data: stats } = useSuspenseQuery({
    queryKey: ["stats"],
    queryFn: fetchStats,
    refetchInterval: pollIntervalMs,
    refetchIntervalInBackground: false,
  });

  const totalSessions = stats?.total_conversations || 0;
  const activeLocks = stats?.active_presence_count || 0;
  const totalTurns = stats?.total_steps || 0;
  const totalProjects = stats?.top_projects?.length || 0;

  const kpiCards = React.useMemo(
    () => [
      {
        id: "sessions",
        title: "Total Sessions",
        value: totalSessions,
        icon: MessageSquare,
        to: "/conversations",
        ariaLabel: "View all sessions",
        focusRing: "focus-visible:ring-google-blue",
        brandColor: "#4285F4",
        isDarkForeground: false,
      },
      {
        id: "locks",
        title: "Active Sessions",
        value: activeLocks,
        icon: Radio,
        to: "/conversations?status=active",
        ariaLabel: "View active sessions and presence locks",
        focusRing: "focus-visible:ring-google-red",
        brandColor: "#EA4335",
        isDarkForeground: false,
      },
      {
        id: "turns",
        title: "Turn Steps",
        value: totalTurns,
        icon: Layers,
        to: "/conversations?sort=step_count&order=desc",
        ariaLabel: "View sessions ordered by turn count",
        focusRing: "focus-visible:ring-google-yellow",
        brandColor: "#d29d00",
        isDarkForeground: false,
      },
      {
        id: "workspaces",
        title: "Workspaces",
        value: totalProjects,
        icon: FolderGit2,
        to: "/conversations?view=projects",
        ariaLabel: "View workspace projects",
        focusRing: "focus-visible:ring-google-green",
        brandColor: "#34A853",
        isDarkForeground: false,
      },
    ],
    [totalSessions, activeLocks, totalTurns, totalProjects],
  );

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {kpiCards.map((card) => {
        const IconComponent = card.icon;
        const textMainClass = card.isDarkForeground
          ? "text-[#202124]"
          : "text-white";
        const textLabelClass = card.isDarkForeground
          ? "text-[#202124]/90"
          : "text-white/95";
        const iconBoxClass = card.isDarkForeground
          ? "border-black/15 bg-black/10 text-[#202124] group-hover:bg-black/15"
          : "border-white/25 bg-white/15 text-white group-hover:bg-white/25";

        return (
          <Link
            key={card.id}
            to={card.to}
            aria-label={card.ariaLabel}
            onContextMenu={(e) =>
              openContextMenu(
                e,
                [
                  {
                    id: `kpi-open-${card.id}`,
                    label: `Open ${card.title}`,
                    icon: ExternalLink,
                    variant: "accent",
                    onSelect: () => navigate(card.to),
                  },
                  {
                    id: `kpi-copy-${card.id}`,
                    label: `Copy Value (${card.value.toLocaleString()})`,
                    icon: Copy,
                    onSelect: async () => {
                      try {
                        await navigator.clipboard?.writeText?.(
                          String(card.value),
                        );
                        showSuccess("Copied", `${card.title}: ${card.value}`);
                      } catch {
                        // Ignore clipboard errors
                      }
                    },
                  },
                  { type: "separator" },
                  {
                    id: "kpi-refresh",
                    label: "Refresh Dashboard Stats",
                    icon: RefreshCw,
                    onSelect: () =>
                      queryClient.invalidateQueries({ queryKey: ["stats"] }),
                  },
                ],
                { label: `${card.title} menu` },
              )
            }
            style={{ backgroundColor: card.brandColor }}
            className={cn(
              "group relative rounded-xl border border-black/10 p-4 sm:p-5 flex items-center justify-between gap-4 min-h-[105px] shadow-xs hover:shadow-md transition-shadow duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
              animationsEnabled &&
                "transition-transform duration-200 hover:-translate-y-0.5 motion-reduce:hover:translate-y-0",
              card.focusRing,
            )}
          >
            <div className="flex flex-col justify-between h-full min-w-0 flex-1">
              <span
                className={cn(
                  "text-xs font-bold block truncate tracking-wide",
                  textLabelClass,
                )}
              >
                {card.title}
              </span>

              <div className="mt-3">
                <div
                  className={cn(
                    "text-3xl sm:text-4xl font-bold font-sans tracking-tight leading-none flex items-center gap-2.5",
                    textMainClass,
                  )}
                >
                  <span className="tabular-nums">
                    {card.value.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            <div
              className={cn(
                "w-11 h-11 sm:w-12 sm:h-12 rounded-xl border flex items-center justify-center shrink-0 transition-colors duration-200",
                iconBoxClass,
              )}
            >
              <IconComponent className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
          </Link>
        );
      })}
    </div>
  );
}

function HomeRecentFeed({
  recentNesting,
  pollIntervalMs,
  showAllRecent,
  onToggleShowAll,
  onOpenConversation,
  onCopyId,
  onCopyResume,
  onLaunchTerminal,
  onBackup,
  onDelete,
  onCountChange,
}) {
  const { data: recentData } = useSuspenseQuery({
    queryKey: ["recentConversations", recentNesting],
    queryFn: () =>
      fetchConversations({
        nesting: recentNesting,
        pageSize: 25,
        sort: "last_modified_time",
        order: "desc",
      }),
    refetchInterval: pollIntervalMs,
    refetchIntervalInBackground: false,
  });

  const allConversations = React.useMemo(
    () => recentData?.data || [],
    [recentData],
  );

  React.useEffect(() => {
    onCountChange(allConversations.length);
  }, [allConversations.length, onCountChange]);

  const recentChats = React.useMemo(() => {
    const sevenDaysAgo = Date.now() - SEVEN_DAYS_MS;
    const withinSevenDays = allConversations.filter((c) => {
      if (!c.last_modified_time) return false;
      return new Date(c.last_modified_time).getTime() >= sevenDaysAgo;
    });
    if (withinSevenDays.length === 0 && allConversations.length > 0) {
      return allConversations.slice(0, 10);
    }
    return withinSevenDays;
  }, [allConversations]);

  const displayedChats = React.useMemo(
    () =>
      showAllRecent ? recentChats : recentChats.slice(0, INITIAL_RECENT_LIMIT),
    [showAllRecent, recentChats],
  );
  const remainingCount = Math.max(0, recentChats.length - INITIAL_RECENT_LIMIT);

  if (displayedChats.length === 0) {
    return (
      <Card accent="blue" className="p-8 text-center">
        <div className="w-12 h-12 rounded-2xl bg-accent-blue-surface text-accent-blue border border-accent-blue-border mx-auto mb-3 flex items-center justify-center">
          <MessageSquare className="h-6 w-6" />
        </div>
        <h3 className="text-sm font-semibold text-text-main">
          No Recent Conversations
        </h3>
        <p className="text-xs text-text-muted mt-1 max-w-sm mx-auto">
          No conversations have been recorded or modified in the last 7 days.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {displayedChats.map((conv) => (
        <ConversationCard
          key={conv.conversation_id}
          conversation={conv}
          onClick={onOpenConversation}
          onCopyId={onCopyId}
          onCopyResume={onCopyResume}
          onLaunchTerminal={onLaunchTerminal}
          onBackup={onBackup}
          onDelete={onDelete}
        />
      ))}

      {recentChats.length > INITIAL_RECENT_LIMIT && (
        <div className="pt-2 flex justify-center">
          <Button
            variant="secondary"
            onClick={onToggleShowAll}
            className="gap-2 text-xs font-semibold cursor-pointer"
          >
            {showAllRecent ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                <span>Show Less</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span>View {remainingCount} More Recent Chats</span>
              </>
            )}
          </Button>
        </div>
      )}
    </div>
  );
}

export function HomePage() {
  const navigate = useNavigate();
  const outletContext = useOutletContext() || {};
  const queryClient = useQueryClient();
  const { showSuccess, showError } = useToast();
  const { openContextMenu } = useContextMenu();
  const { settings } = useSettings();
  const defaultNesting =
    settings?.hideSubagentsByDefault === false ? "all" : "root";
  const [heroSearch, setHeroSearch] = React.useState("");
  const [localSearchOpen, setLocalSearchOpen] = React.useState(false);
  const [showAllRecent, setShowAllRecent] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState(null);
  const [recentNesting, setRecentNesting] = React.useState(defaultNesting);
  const [recentLoadedCount, setRecentLoadedCount] = React.useState(0);

  React.useEffect(() => {
    setRecentNesting(defaultNesting);
  }, [defaultNesting]);

  const todayFormatted = React.useMemo(() => formatDate(new Date()), []);
  const greeting = `${getDynamicGreeting()}!`;

  const handleCopyId = React.useCallback(
    async (id, e) => {
      e?.stopPropagation?.();
      try {
        await navigator.clipboard.writeText(id);
        showSuccess("Copied to clipboard", `ID ${id.slice(0, 8)}... copied`);
      } catch (err) {
        console.error(err);
      }
    },
    [showSuccess],
  );

  const handleCopyResume = React.useCallback(
    async (id, e) => {
      e?.stopPropagation?.();
      const cmd = `agy --conversation ${id}`;
      try {
        await navigator.clipboard.writeText(cmd);
        showSuccess("Resume command copied", cmd);
      } catch (err) {
        console.error(err);
      }
    },
    [showSuccess],
  );

  const handleLaunchTerminal = React.useCallback(
    async (id, e) => {
      e?.stopPropagation?.();
      try {
        await launchConversation(id);
        showSuccess(
          "Launched session in terminal",
          `Conversation: ${id.slice(0, 8)}...`,
        );
      } catch (err) {
        showError("Failed to launch terminal", err.message);
      }
    },
    [showSuccess, showError],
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

  const handleHeroSubmit = React.useCallback(
    (e) => {
      e.preventDefault();
      const trimmed = heroSearch.trim();
      if (trimmed) {
        navigate(`/conversations?search=${encodeURIComponent(trimmed)}`);
      }
    },
    [heroSearch, navigate],
  );

  const handleOpenSearchModal = React.useCallback(() => {
    if (outletContext.onOpenSearch) {
      outletContext.onOpenSearch();
    } else {
      setLocalSearchOpen(true);
    }
  }, [outletContext]);

  const handleOpenConversation = React.useCallback(
    (conv) => {
      navigate(`/conversations/${conv.conversation_id}`);
    },
    [navigate],
  );

  const handleToggleShowAll = React.useCallback(() => {
    setShowAllRecent((prev) => !prev);
  }, []);

  const handleCloseDelete = React.useCallback(() => setDeleteTarget(null), []);
  const handleDeleteSuccess = React.useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["recentConversations"] });
    queryClient.invalidateQueries({ queryKey: ["stats"] });
  }, [queryClient]);

  const animationsEnabled = settings?.animationsEnabled !== false;
  const pollIntervalMs = resolvePollingInterval(settings);

  return (
    <div className="space-y-6 pb-12">
      {/* Compact Utilitarian Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-1">
        <div className="min-w-0">
          <div
            onContextMenu={(e) =>
              openContextMenu(
                e,
                [
                  { type: "label", label: "Recent Activity Scope" },
                  ...NESTING_FILTERS.map((item) => ({
                    id: `home-nesting-${item.id}`,
                    label: item.label,
                    checked: recentNesting === item.id,
                    onSelect: () => setRecentNesting(item.id),
                  })),
                  { type: "separator" },
                  {
                    id: "home-recent-refresh",
                    label: "Refresh Recent Activity",
                    icon: RefreshCw,
                    onSelect: () =>
                      queryClient.invalidateQueries({
                        queryKey: ["recentConversations"],
                      }),
                  },
                ],
                { label: "Recent activity filter menu" },
              )
            }
            className="flex items-center gap-3 flex-wrap"
          >
            <h1 className="text-2xl font-bold tracking-tight text-text-main">
              {greeting}
            </h1>
            <span className="inline-flex items-center gap-1.5 text-xs text-text-muted font-medium">
              <Calendar className="h-3.5 w-3.5 text-accent-blue shrink-0" />
              <span>{todayFormatted}</span>
            </span>
          </div>
        </div>

        <Button
          onClick={() => navigate("/conversations")}
          variant="secondary"
          className="self-start sm:self-auto gap-2 text-xs font-semibold shrink-0 cursor-pointer"
        >
          <MessageSquare className="h-4 w-4 text-accent-blue" />
          <span>Browse All Sessions</span>
        </Button>
      </div>

      {/* 4 Mission Control KPI Cards */}
      <AsyncBoundary
        errorTitle="Failed to load dashboard stats"
        fallback={<HomeKpiSkeleton />}
      >
        <HomeKpiGrid
          animationsEnabled={animationsEnabled}
          pollIntervalMs={pollIntervalMs}
        />
      </AsyncBoundary>

      {/* Clean Search Bar with Cmd+K Hint */}
      <form
        onSubmit={handleHeroSubmit}
        onContextMenu={(e) =>
          openContextMenu(
            e,
            [
              heroSearch.trim() && {
                id: "home-search-submit",
                label: `Search "${heroSearch.trim()}" in Conversations`,
                icon: Search,
                variant: "accent",
                onSelect: () =>
                  navigate(
                    `/conversations?search=${encodeURIComponent(heroSearch.trim())}`,
                  ),
              },
              {
                id: "home-open-global-search",
                label: "Open Global Full-Text Search",
                icon: Search,
                shortcut: "⌘K",
                onSelect: handleOpenSearchModal,
              },
              heroSearch && {
                id: "home-clear-search",
                label: "Clear Search",
                icon: X,
                onSelect: () => setHeroSearch(""),
              },
            ],
            { label: "Home search menu" },
          )
        }
        className="w-full"
      >
        <div className="relative flex items-center rounded-xl bg-card border border-border-subtle shadow-xs hover:border-google-blue/60 focus-within:border-google-blue focus-within:ring-2 focus-within:ring-google-blue/25 transition-colors px-3.5 h-11">
          <Search
            className="h-4 w-4 text-accent-blue shrink-0 mr-2.5"
            aria-hidden="true"
          />
          <input
            type="text"
            value={heroSearch}
            onChange={(e) => setHeroSearch(e.target.value)}
            placeholder="Search conversations, prompts, or tool calls..."
            aria-label="Search conversations, prompts, or tool calls"
            className="flex-1 bg-transparent text-sm text-text-main placeholder:text-text-muted focus:outline-none"
          />
          {heroSearch && (
            <button
              type="button"
              onClick={() => setHeroSearch("")}
              aria-label="Clear search"
              className="p-1 mr-1 rounded text-text-muted hover:text-text-main cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenSearchModal}
            title="Open full-text search modal (Cmd+K)"
            aria-label="Open global search modal"
            className="hidden sm:inline-flex items-center gap-1 rounded-md border border-border-subtle bg-surface-hover/70 px-2 py-1 font-mono text-[11px] font-medium text-text-muted hover:text-accent-blue hover:border-accent-blue-border transition-colors cursor-pointer shrink-0"
          >
            <span>⌘K</span>
          </button>
        </div>
      </form>

      {/* Recent Activity Section (7-Day Limit, Collapsed to 5 with View More) */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-text-main">
              Recent Activity
            </h2>
            <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded-full bg-accent-blue-surface/70 text-accent-blue border border-accent-blue-border/80">
              Past 7 days
            </span>
          </div>

          <div
            onContextMenu={(e) =>
              openContextMenu(
                e,
                [
                  { type: "label", label: "Recent Activity Scope" },
                  ...NESTING_FILTERS.map((item) => ({
                    id: `home-nesting-${item.id}`,
                    label: item.label,
                    checked: recentNesting === item.id,
                    onSelect: () => setRecentNesting(item.id),
                  })),
                  { type: "separator" },
                  {
                    id: "home-recent-refresh",
                    label: "Refresh Recent Activity",
                    icon: RefreshCw,
                    onSelect: () =>
                      queryClient.invalidateQueries({
                        queryKey: ["recentConversations"],
                      }),
                  },
                ],
                { label: "Recent activity filter menu" },
              )
            }
            className="flex items-center gap-3 flex-wrap"
          >
            <div className="inline-flex p-0.5 rounded-lg bg-accent-blue-surface/65 border border-accent-blue-border/85 text-xs">
              {NESTING_FILTERS.map((item) => {
                const isActive = recentNesting === item.id;
                const IconComp = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setRecentNesting(item.id)}
                    className={cn(
                      "px-2.5 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer flex items-center gap-1.5",
                      isActive
                        ? "bg-accent-blue text-white shadow-xs font-semibold"
                        : "text-accent-blue/80 hover:text-accent-blue hover:bg-white/70",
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

            <Link
              to={
                recentNesting === "root"
                  ? "/conversations"
                  : `/conversations?nesting=${recentNesting}`
              }
              className="text-xs text-accent-blue hover:text-accent-blue-hover hover:underline flex items-center gap-1 font-medium shrink-0"
            >
              <span>View All ({recentLoadedCount})</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <AsyncBoundary
          resetKeys={[recentNesting]}
          errorTitle="Failed to load recent conversations"
          fallback={<HomeRecentSkeleton />}
        >
          <HomeRecentFeed
            recentNesting={recentNesting}
            pollIntervalMs={pollIntervalMs}
            showAllRecent={showAllRecent}
            onToggleShowAll={handleToggleShowAll}
            onOpenConversation={handleOpenConversation}
            onCopyId={handleCopyId}
            onCopyResume={handleCopyResume}
            onLaunchTerminal={handleLaunchTerminal}
            onBackup={handleBackupConversation}
            onDelete={setDeleteTarget}
            onCountChange={setRecentLoadedCount}
          />
        </AsyncBoundary>
      </div>

      {/* Lazy-mounted Delete Confirmation Modal */}
      {deleteTarget && (
        <React.Suspense fallback={null}>
          <LazyDeleteModal
            isOpen={Boolean(deleteTarget)}
            onClose={handleCloseDelete}
            conversation={deleteTarget}
            onSuccess={handleDeleteSuccess}
          />
        </React.Suspense>
      )}

      {/* Fallback Search Modal when HomePage is rendered outside AppLayout */}
      {localSearchOpen && (
        <React.Suspense fallback={null}>
          <LazySearchModal
            isOpen={localSearchOpen}
            onClose={() => setLocalSearchOpen(false)}
          />
        </React.Suspense>
      )}
    </div>
  );
}

export default HomePage;
