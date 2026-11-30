import * as React from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  MoreHorizontal,
} from "lucide-react";
import { cn } from "../../lib/utils.js";
import { buttonVariants } from "./button.jsx";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "./select.jsx";

export function Pagination({ className, ...props }) {
  return (
    <nav
      role="navigation"
      aria-label="pagination"
      data-slot="pagination"
      className={cn("mx-auto flex w-full justify-center", className)}
      {...props}
    />
  );
}

export const PaginationContent = React.forwardRef(
  ({ className, ...props }, ref) => (
    <ul
      ref={ref}
      data-slot="pagination-content"
      className={cn("flex flex-row items-center gap-1", className)}
      {...props}
    />
  ),
);
PaginationContent.displayName = "PaginationContent";

export const PaginationItem = React.forwardRef(
  ({ className, ...props }, ref) => (
    <li
      ref={ref}
      data-slot="pagination-item"
      className={cn("list-none", className)}
      {...props}
    />
  ),
);
PaginationItem.displayName = "PaginationItem";

export function PaginationLink({
  className,
  isActive,
  size = "icon",
  type = "button",
  ...props
}) {
  return (
    <button
      type={type}
      aria-current={isActive ? "page" : undefined}
      data-slot="pagination-link"
      data-active={isActive}
      className={cn(
        buttonVariants({
          variant: isActive ? "outline" : "ghost",
          size,
        }),
        className,
      )}
      {...props}
    />
  );
}

export function PaginationFirst({ className, ...props }) {
  return (
    <PaginationLink
      aria-label="Go to first page"
      size="icon"
      className={cn("h-8 w-8", className)}
      {...props}
    >
      <ChevronsLeft className="h-3.5 w-3.5" />
      <span className="sr-only">First page</span>
    </PaginationLink>
  );
}

export function PaginationPrevious({ className, ...props }) {
  return (
    <PaginationLink
      aria-label="Go to previous page"
      size="icon"
      className={cn("h-8 w-8", className)}
      {...props}
    >
      <ChevronLeft className="h-3.5 w-3.5" />
      <span className="sr-only">Previous page</span>
    </PaginationLink>
  );
}

export function PaginationNext({ className, ...props }) {
  return (
    <PaginationLink
      aria-label="Go to next page"
      size="icon"
      className={cn("h-8 w-8", className)}
      {...props}
    >
      <ChevronRight className="h-3.5 w-3.5" />
      <span className="sr-only">Next page</span>
    </PaginationLink>
  );
}

export function PaginationLast({ className, ...props }) {
  return (
    <PaginationLink
      aria-label="Go to last page"
      size="icon"
      className={cn("h-8 w-8", className)}
      {...props}
    >
      <ChevronsRight className="h-3.5 w-3.5" />
      <span className="sr-only">Last page</span>
    </PaginationLink>
  );
}

export function PaginationEllipsis({ className, ...props }) {
  return (
    <span
      aria-hidden
      data-slot="pagination-ellipsis"
      className={cn(
        "flex h-8 w-7 items-center justify-center text-text-muted",
        className,
      )}
      {...props}
    >
      <MoreHorizontal className="h-3.5 w-3.5" />
      <span className="sr-only">More pages</span>
    </span>
  );
}

export function getPaginationRange(currentPage, totalPages, maxVisible = 5) {
  if (totalPages <= maxVisible) {
    return Array.from({ length: Math.max(0, totalPages) }, (_, i) => i + 1);
  }

  const sideCount = 1;
  const left = Math.max(currentPage - sideCount, 1);
  const right = Math.min(currentPage + sideCount, totalPages);
  const showLeftDots = left > 2;
  const showRightDots = right < totalPages - 1;

  if (!showLeftDots && showRightDots) {
    return [...Array.from({ length: 3 }, (_, i) => i + 1), "...", totalPages];
  }
  if (showLeftDots && !showRightDots) {
    return [
      1,
      "...",
      ...Array.from({ length: 3 }, (_, i) => totalPages - 2 + i),
    ];
  }
  return [
    1,
    "...",
    ...Array.from({ length: right - left + 1 }, (_, i) => left + i),
    "...",
    totalPages,
  ];
}

export function PaginationControls({
  page = 1,
  currentPage,
  totalPages = 1,
  total = 0,
  pageSize = 15,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [15, 25, 50, 100],
  itemLabel = "items",
  compact = false,
  className,
}) {
  const activePage = currentPage || page;
  const effectiveTotal =
    total > 0 ? total : totalPages > 0 ? totalPages * pageSize : 0;
  if (effectiveTotal <= 0 && totalPages <= 1) return null;

  const from = Math.min((activePage - 1) * pageSize + 1, effectiveTotal);
  const to = Math.min(activePage * pageSize, effectiveTotal);
  const pageRange = getPaginationRange(activePage, totalPages);

  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 select-none",
        compact ? "pt-1" : "pt-2 flex-col sm:flex-row",
        className,
      )}
    >
      {/* Summary & Page Size */}
      <div className="flex items-center gap-2 text-xs text-text-muted">
        <span className="font-semibold text-text-main font-mono">
          {from}–{to}
        </span>
        <span>of</span>
        <span className="font-semibold text-text-main font-mono">
          {effectiveTotal.toLocaleString()}
        </span>
        {!compact && <span>{itemLabel}</span>}

        {onPageSizeChange && pageSizeOptions?.length > 0 && (
          <div className="flex items-center gap-1.5 ml-1">
            <span className="text-border-subtle">•</span>
            {!compact && <span>Rows:</span>}
            <Select
              value={String(pageSize)}
              onValueChange={(val) => onPageSizeChange(Number(val))}
            >
              <SelectTrigger className="h-7 w-[58px] px-2 py-0 text-xs font-mono bg-card border-border-subtle shadow-xs rounded-lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {pageSizeOptions.map((opt) => (
                  <SelectItem
                    key={opt}
                    value={String(opt)}
                    className="text-xs font-mono"
                  >
                    {opt}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {/* Nav Controls */}
      <Pagination className="mx-0 w-auto shrink-0">
        <PaginationContent className="gap-1.5">
          <PaginationItem>
            <PaginationFirst
              className="border border-border-subtle bg-card text-text-muted hover:bg-surface-hover hover:text-text-main shadow-xs rounded-lg"
              disabled={activePage <= 1}
              onClick={() => onPageChange(1)}
            />
          </PaginationItem>
          <PaginationItem>
            <PaginationPrevious
              className="border border-border-subtle bg-card text-text-muted hover:bg-surface-hover hover:text-text-main shadow-xs rounded-lg"
              disabled={activePage <= 1}
              onClick={() => onPageChange(activePage - 1)}
            />
          </PaginationItem>

          {compact ? (
            <PaginationItem>
              <div className="h-8 px-2.5 rounded-lg flex items-center bg-card border border-border-subtle shadow-xs font-mono text-xs font-semibold text-text-main">
                {activePage} / {totalPages}
              </div>
            </PaginationItem>
          ) : (
            pageRange.map((p, idx) =>
              p === "..." ? (
                <PaginationItem key={`dots-${idx}`}>
                  <PaginationEllipsis />
                </PaginationItem>
              ) : (
                <PaginationItem key={p}>
                  <PaginationLink
                    isActive={p === activePage}
                    className={cn(
                      "h-8 min-w-[32px] px-2 text-xs font-mono rounded-lg shadow-xs",
                      p === activePage
                        ? "bg-accent-blue text-white border border-accent-blue hover:bg-accent-blue-hover hover:text-white"
                        : "border border-border-subtle bg-card text-text-main hover:bg-surface-hover",
                    )}
                    onClick={() => onPageChange(p)}
                  >
                    {p}
                  </PaginationLink>
                </PaginationItem>
              ),
            )
          )}

          <PaginationItem>
            <PaginationNext
              className="border border-border-subtle bg-card text-text-muted hover:bg-surface-hover hover:text-text-main shadow-xs rounded-lg"
              disabled={activePage >= totalPages}
              onClick={() => onPageChange(activePage + 1)}
            />
          </PaginationItem>
          <PaginationItem>
            <PaginationLast
              className="border border-border-subtle bg-card text-text-muted hover:bg-surface-hover hover:text-text-main shadow-xs rounded-lg"
              disabled={activePage >= totalPages}
              onClick={() => onPageChange(totalPages)}
            />
          </PaginationItem>
        </PaginationContent>
      </Pagination>
    </div>
  );
}

export default PaginationControls;
