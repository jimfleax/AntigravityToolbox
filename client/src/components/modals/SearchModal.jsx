import * as React from "react";
import { useNavigate } from "react-router-dom";
import { useInfiniteQuery, keepPreviousData } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogTitle } from "../ui/dialog.jsx";
import { Skeleton } from "../ui/skeleton.jsx";
import {
  Search,
  Loader2,
  MessageSquare,
  FolderGit2,
  GitBranch,
} from "lucide-react";
import { searchConversations } from "../../api/search.js";
import { formatRelativeTime } from "../../lib/formatters.js";
import { cn } from "../../lib/utils.js";
import { useSettings } from "../../hooks/useSettings.js";
import { useContextMenu } from "../ui/context-menu.jsx";
import { useToast } from "../ui/toast.jsx";
import { InfiniteScrollSentinel } from "../common/InfiniteScrollSentinel.jsx";
import { Copy, ExternalLink, Terminal } from "lucide-react";

const SEARCH_PAGE_SIZE = 15;

/**
 * Escapes arbitrary HTML content to prevent XSS, preserving only <mark> and </mark> tags from SQLite FTS5.
 */
function sanitizeFtsSnippet(rawSnippet) {
  if (!rawSnippet || typeof rawSnippet !== "string") return "";
  const parts = rawSnippet.split(/(<\/?mark>)/gi);
  return parts
    .map((part) => {
      if (part.toLowerCase() === "<mark>" || part.toLowerCase() === "</mark>") {
        return part.toLowerCase();
      }
      return part
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    })
    .join("");
}

const SearchHitRow = React.memo(function SearchHitRow({
  hit,
  onSelect,
  onSearchInConversations,
}) {
  const { openContextMenu } = useContextMenu();
  const { showSuccess } = useToast();
  const safeSnippetHtml = React.useMemo(
    () => sanitizeFtsSnippet(hit.snippet),
    [hit.snippet],
  );
  const timeText = React.useMemo(
    () =>
      hit.last_modified_time ? formatRelativeTime(hit.last_modified_time) : "",
    [hit.last_modified_time],
  );

  const handleContextMenu = (e) => {
    openContextMenu(
      e,
      [
        {
          id: "hit-open",
          label: "Open Conversation",
          icon: ExternalLink,
          variant: "accent",
          onSelect: () => onSelect(hit.conversation_id),
        },
        onSearchInConversations && {
          id: "hit-filter-convs",
          label: "View Query in Conversations Page",
          icon: Search,
          onSelect: () => onSearchInConversations(),
        },
        { type: "separator" },
        {
          id: "hit-copy-id",
          label: "Copy Conversation ID",
          icon: Copy,
          onSelect: async () => {
            try {
              await navigator.clipboard?.writeText?.(hit.conversation_id);
              showSuccess("Copied", hit.conversation_id);
            } catch {
              // Ignore clipboard errors
            }
          },
        },
        {
          id: "hit-copy-resume",
          label: "Copy CLI Resume Command",
          icon: Terminal,
          onSelect: async () => {
            const cmd = `agy --conversation ${hit.conversation_id}`;
            try {
              await navigator.clipboard?.writeText?.(cmd);
              showSuccess("Resume command copied", cmd);
            } catch {
              // Ignore clipboard errors
            }
          },
        },
      ],
      { label: "Search result menu" },
    );
  };

  return (
    <button
      type="button"
      onClick={() => onSelect(hit.conversation_id)}
      onContextMenu={handleContextMenu}
      className="w-full text-left p-3.5 hover:bg-surface-hover focus-visible:outline-none focus-visible:bg-surface-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-blue transition-colors cursor-pointer rounded-lg text-xs space-y-1.5 group block"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-text-main group-hover:text-accent-blue transition-colors truncate">
          <MessageSquare className="h-3.5 w-3.5 text-accent-blue shrink-0" />
          <span className="truncate">
            {hit.title || "Untitled Conversation"}
          </span>
        </div>

        <span className="text-[10px] font-mono text-text-muted shrink-0 font-medium">
          {timeText}
        </span>
      </div>

      {safeSnippetHtml ? (
        <div
          className="text-[11px] text-text-main line-clamp-2 leading-relaxed [&>mark]:bg-presence-warning-surface [&>mark]:text-presence-warning [&>mark]:px-1 [&>mark]:rounded font-mono"
          dangerouslySetInnerHTML={{ __html: safeSnippetHtml }}
        />
      ) : (
        hit.first_user_prompt && (
          <p className="text-[11px] text-text-muted line-clamp-1 italic">
            "{hit.first_user_prompt}"
          </p>
        )
      )}

      <div className="flex items-center gap-2 text-[10px] text-text-muted font-medium flex-wrap">
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-accent-blue-surface text-accent-blue border border-accent-blue-border font-semibold">
          <FolderGit2 className="h-3 w-3 shrink-0" />
          <span>{hit.project_name || "Global"}</span>
        </span>
        {(hit.parent_id || hit.nesting_depth > 0) && (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-accent-purple-surface text-accent-purple border border-accent-purple-border font-semibold">
            <GitBranch className="h-3 w-3" />
            <span>Subagent</span>
          </span>
        )}
        <span>•</span>
        <span className="font-mono">
          ID: {hit.conversation_id.slice(0, 8)}...
        </span>
        {hit.source && (
          <>
            <span>•</span>
            <span className="uppercase">{hit.source}</span>
          </>
        )}
      </div>
    </button>
  );
});

const NESTING_OPTIONS = [
  { id: "root", label: "Root Sessions" },
  { id: "all", label: "All" },
  { id: "subagents", label: "Subagents", icon: GitBranch },
];

export function SearchModal({ isOpen, onClose }) {
  const { settings } = useSettings();
  const defaultNesting =
    settings?.hideSubagentsByDefault === false ? "all" : "root";
  const [query, setQuery] = React.useState("");
  const [debouncedQuery, setDebouncedQuery] = React.useState("");
  const [nesting, setNesting] = React.useState(defaultNesting);
  const scrollContainerRef = React.useRef(null);
  const navigate = useNavigate();

  React.useEffect(() => {
    if (!isOpen) {
      setQuery("");
      setDebouncedQuery("");
      setNesting(defaultNesting);
    }
  }, [isOpen, defaultNesting]);

  React.useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setDebouncedQuery("");
      return undefined;
    }
    const handler = setTimeout(() => {
      setDebouncedQuery(trimmed);
    }, 250);
    return () => clearTimeout(handler);
  }, [query]);

  const {
    data,
    isLoading,
    isFetching,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useInfiniteQuery({
    queryKey: ["globalSearch", debouncedQuery, nesting],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      searchConversations(
        debouncedQuery,
        { page: pageParam, pageSize: SEARCH_PAGE_SIZE, nesting },
        { signal },
      ),
    getNextPageParam: (lastPage) => {
      const pag = lastPage?.pagination;
      if (!pag) return undefined;
      if (pag.hasMore) return (pag.page || 1) + 1;
      if (pag.page && pag.totalPages && pag.page < pag.totalPages)
        return pag.page + 1;
      return undefined;
    },
    enabled: Boolean(isOpen && debouncedQuery),
    placeholderData: keepPreviousData,
  });

  const results = React.useMemo(
    () => (data?.pages || []).flatMap((p) => p.data || []),
    [data],
  );
  const totalCount = data?.pages?.[0]?.pagination?.total ?? results.length;

  const handleSelect = React.useCallback(
    (convId) => {
      onClose();
      navigate(`/conversations/${convId}`);
    },
    [onClose, navigate],
  );

  const hasTypedQuery = Boolean(query.trim());
  const showSpinner = isLoading || (isFetching && !isFetchingNextPage);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl p-0 overflow-hidden bg-card border-accent-blue-border shadow-2xl">
        <DialogTitle className="sr-only">Search Conversations</DialogTitle>
        <div className="flex items-center border-b border-border-subtle pl-4 pr-11 py-3 gap-3 bg-surface-hover/50">
          <Search className="h-5 w-5 text-accent-blue shrink-0" />
          <input
            type="text"
            placeholder="Search all conversations, turns, and code (FTS5)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1 bg-transparent text-sm text-text-main placeholder:text-text-muted focus:outline-none"
            autoFocus
          />
          {showSpinner && (
            <Loader2 className="h-4 w-4 animate-spin text-accent-blue shrink-0" />
          )}
          <kbd className="hidden sm:inline-flex h-5 items-center gap-1 rounded border border-accent-blue-border bg-white px-1.5 font-mono text-[10px] font-medium text-accent-blue shadow-xs">
            ESC
          </kbd>
        </div>

        {/* Filter Controls Bar */}
        <div className="flex items-center justify-between px-4 py-2 bg-accent-blue-surface/25 border-b border-accent-blue-border/60 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-accent-blue font-semibold">
              Type:
            </span>
            <div className="inline-flex p-0.5 rounded-lg bg-accent-blue-surface/60 border border-accent-blue-border/80">
              {NESTING_OPTIONS.map((item) => {
                const isActive = nesting === item.id;
                const IconComp = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setNesting(item.id)}
                    className={cn(
                      "px-2 py-0.5 rounded-md text-[11px] font-medium transition-all cursor-pointer flex items-center gap-1",
                      isActive
                        ? "bg-accent-blue text-white shadow-xs font-semibold"
                        : "text-accent-blue/80 hover:text-accent-blue hover:bg-white/75",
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
          {results.length > 0 && (
            <span className="text-[11px] text-accent-blue font-mono font-medium">
              {results.length} of {totalCount}{" "}
              {totalCount === 1 ? "match" : "matches"}
            </span>
          )}
        </div>

        {/* Results Stream with Infinite Scroll */}
        <div
          ref={scrollContainerRef}
          className="max-h-[60vh] overflow-y-auto divide-y divide-border-subtle p-1"
        >
          {!hasTypedQuery ? (
            <div className="p-8 text-center text-xs text-text-muted font-medium">
              Type keywords or phrases to search indexed conversations across
              all workspaces.
            </div>
          ) : (isLoading && results.length === 0) || !debouncedQuery ? (
            <div
              className="divide-y divide-border-subtle/60"
              role="status"
              aria-label="Searching conversations"
            >
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Skeleton className="h-4 w-48 sm:w-64 rounded" />
                    <Skeleton className="h-4 w-16 rounded-full" />
                  </div>
                  <Skeleton className="h-3.5 w-full rounded" />
                  <Skeleton className="h-3 w-1/3 rounded" />
                </div>
              ))}
            </div>
          ) : results.length === 0 ? (
            <div className="p-8 text-center text-xs text-text-muted">
              No matching conversations or code snippets found for "{query}".
            </div>
          ) : (
            <>
              {results.map((hit) => (
                <SearchHitRow
                  key={hit.conversation_id}
                  hit={hit}
                  onSelect={handleSelect}
                  onSearchInConversations={
                    debouncedQuery
                      ? () => {
                          onClose();
                          navigate(
                            `/conversations?search=${encodeURIComponent(debouncedQuery)}`,
                          );
                        }
                      : undefined
                  }
                />
              ))}
              <InfiniteScrollSentinel
                hasNextPage={hasNextPage}
                isFetchingNextPage={isFetchingNextPage}
                fetchNextPage={fetchNextPage}
                totalLoaded={results.length}
                totalCount={totalCount}
                itemLabel="matches"
                rootRef={scrollContainerRef}
              />
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default SearchModal;
