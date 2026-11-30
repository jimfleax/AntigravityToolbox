import * as React from "react";
import { Loader2, ChevronDown } from "lucide-react";
import { Button } from "../ui/button.jsx";

/**
 * IntersectionObserver-driven sentinel for seamless infinite scroll pagination
 * with an accessible fallback button when manual loading or test triggers are used.
 */
export function InfiniteScrollSentinel({
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
  totalLoaded = 0,
  totalCount,
  itemLabel = "items",
  rootRef = null,
}) {
  const sentinelRef = React.useRef(null);

  React.useEffect(() => {
    if (!hasNextPage || isFetchingNextPage || !fetchNextPage) return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          fetchNextPage();
        }
      },
      {
        root: rootRef?.current || null,
        rootMargin: "250px",
      },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, rootRef]);

  if (!hasNextPage && totalLoaded === 0) {
    return null;
  }

  return (
    <div
      ref={sentinelRef}
      className="flex flex-col sm:flex-row items-center justify-between gap-3 py-4 px-2 text-xs text-text-muted"
      data-testid="infinite-scroll-sentinel"
    >
      <span className="font-mono text-[11px]">
        {totalCount !== undefined && totalCount !== null
          ? `Showing ${totalLoaded.toLocaleString()} of ${totalCount.toLocaleString()} ${itemLabel}`
          : `Loaded ${totalLoaded.toLocaleString()} ${itemLabel}`}
      </span>

      {hasNextPage ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => fetchNextPage?.()}
          disabled={isFetchingNextPage}
          className="h-8 text-xs gap-1.5 border-border-subtle bg-card hover:bg-surface-hover"
        >
          {isFetchingNextPage ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-accent-blue" />
              <span>Loading more {itemLabel}...</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              <span>Load More {itemLabel}</span>
            </>
          )}
        </Button>
      ) : (
        <span className="text-[11px] font-medium text-text-muted/80">
          All {totalLoaded.toLocaleString()} {itemLabel} loaded
        </span>
      )}
    </div>
  );
}

export default InfiniteScrollSentinel;
