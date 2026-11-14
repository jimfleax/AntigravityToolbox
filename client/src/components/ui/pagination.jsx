import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  MoreHorizontal
} from 'lucide-react';
import { cn } from '../../lib/utils.js';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem
} from './select.jsx';

/**
 * Calculates a standard array of page numbers and ellipsis indicators.
 *
 * @param {number} currentPage - Currently active page (1-based)
 * @param {number} totalPages - Total available pages
 * @param {number} [maxVisible=7] - Maximum number of items in the page array
 * @returns {Array<number|string>} Array of page numbers and '...' strings
 */
export function getPaginationRange(currentPage, totalPages, maxVisible = 7) {
  if (totalPages <= maxVisible) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const sideCount = 1;
  const leftSiblingIndex = Math.max(currentPage - sideCount, 1);
  const rightSiblingIndex = Math.min(currentPage + sideCount, totalPages);

  const shouldShowLeftDots = leftSiblingIndex > 2;
  const shouldShowRightDots = rightSiblingIndex < totalPages - 1;

  if (!shouldShowLeftDots && shouldShowRightDots) {
    const leftItemCount = 3 + 2 * sideCount;
    const leftRange = Array.from({ length: leftItemCount }, (_, i) => i + 1);
    return [...leftRange, '...', totalPages];
  }

  if (shouldShowLeftDots && !shouldShowRightDots) {
    const rightItemCount = 3 + 2 * sideCount;
    const rightRange = Array.from(
      { length: rightItemCount },
      (_, i) => totalPages - rightItemCount + i + 1
    );
    return [1, '...', ...rightRange];
  }

  if (shouldShowLeftDots && shouldShowRightDots) {
    const middleRange = Array.from(
      { length: rightSiblingIndex - leftSiblingIndex + 1 },
      (_, i) => leftSiblingIndex + i
    );
    return [1, '...', ...middleRange, '...', totalPages];
  }

  return Array.from({ length: totalPages }, (_, i) => i + 1);
}

/**
 * Redesigned Sleek Pagination Controls matching Antigravity Google Material Design.
 */
export function PaginationControls({
  page = 1,
  totalPages = 1,
  total = 0,
  pageSize = 15,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [15, 25, 50, 100],
  itemLabel = 'conversations',
  className
}) {
  if (total <= 0) return null;

  const from = Math.min((page - 1) * pageSize + 1, total);
  const to = Math.min(page * pageSize, total);
  const pageRange = getPaginationRange(page, totalPages);

  return (
    <div
      className={cn(
        'bg-card border border-border-subtle rounded-xl px-4 py-3 shadow-xs',
        'flex flex-col md:flex-row items-center justify-between gap-4 transition-all',
        className
      )}
    >
      {/* Left side: Showing count summary & rows per page selector */}
      <div className="flex flex-wrap items-center gap-3 text-xs text-text-muted w-full md:w-auto justify-between md:justify-start">
        <div className="flex items-center gap-1.5 font-medium">
          <span>Showing</span>
          <span className="font-semibold text-text-main font-mono">
            {from}–{to}
          </span>
          <span>of</span>
          <span className="font-semibold text-text-main font-mono">
            {total.toLocaleString()}
          </span>
          <span>{itemLabel}</span>
        </div>

        {onPageSizeChange && pageSizeOptions?.length > 0 && (
          <>
            <span className="hidden sm:inline-block text-border-subtle select-none">•</span>
            <div className="flex items-center gap-2 font-medium">
              <span className="text-text-muted">Rows:</span>
              <Select
                value={String(pageSize)}
                onValueChange={(val) => onPageSizeChange(Number(val))}
              >
                <SelectTrigger className="h-7 w-[68px] px-2 py-0 text-xs font-mono bg-card border-border-subtle hover:border-slate-300 focus:ring-accent-blue/30">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {pageSizeOptions.map((opt) => (
                    <SelectItem key={opt} value={String(opt)} className="text-xs font-mono">
                      {opt}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </>
        )}
      </div>

      {/* Right side: Sleek pagination buttons */}
      <nav
        role="navigation"
        aria-label="Pagination Navigation"
        className="flex items-center gap-1 sm:gap-1.5"
      >
        {/* Jump to first page */}
        <button
          type="button"
          title="First page"
          disabled={page <= 1}
          onClick={() => onPageChange(1)}
          className={cn(
            'h-8 w-8 rounded-lg flex items-center justify-center text-text-muted transition-all select-none',
            'border border-border-subtle bg-card hover:bg-surface-hover hover:text-text-main hover:border-slate-300',
            'disabled:opacity-35 disabled:pointer-events-none disabled:border-border-subtle/60 cursor-pointer',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue/40'
          )}
        >
          <ChevronsLeft className="h-4 w-4" />
        </button>

        {/* Previous page */}
        <button
          type="button"
          title="Previous page"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className={cn(
            'h-8 px-2.5 rounded-lg flex items-center gap-1 text-xs font-medium text-slate-700 transition-all select-none',
            'border border-border-subtle bg-card hover:bg-surface-hover hover:text-text-main hover:border-slate-300',
            'disabled:opacity-35 disabled:pointer-events-none disabled:border-border-subtle/60 cursor-pointer',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue/40'
          )}
        >
          <ChevronLeft className="h-4 w-4" />
          <span className="hidden sm:inline">Prev</span>
        </button>

        {/* Mobile current page indicator badge */}
        <span className="sm:hidden text-xs font-mono font-medium px-2.5 py-1 rounded-md bg-surface-hover text-text-main border border-border-subtle">
          {page} / {totalPages}
        </span>

        {/* Desktop Page Numbers */}
        <div className="hidden sm:flex items-center gap-1">
          {pageRange.map((p, idx) => {
            if (p === '...') {
              return (
                <span
                  key={`ellipsis-${idx}`}
                  className="h-8 min-w-[32px] flex items-center justify-center text-xs font-mono text-text-muted select-none"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </span>
              );
            }

            const isCurrent = p === page;
            return (
              <button
                key={p}
                type="button"
                onClick={() => onPageChange(p)}
                aria-current={isCurrent ? 'page' : undefined}
                className={cn(
                  'h-8 min-w-[32px] px-2.5 rounded-lg text-xs font-mono transition-all select-none cursor-pointer',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue/40',
                  isCurrent
                    ? 'bg-accent-blue text-white font-bold shadow-xs hover:bg-accent-blue-hover border border-accent-blue'
                    : 'text-slate-700 font-medium hover:text-text-main hover:bg-surface-hover border border-transparent hover:border-border-subtle'
                )}
              >
                {p}
              </button>
            );
          })}
        </div>

        {/* Next page */}
        <button
          type="button"
          title="Next page"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className={cn(
            'h-8 px-2.5 rounded-lg flex items-center gap-1 text-xs font-medium text-slate-700 transition-all select-none',
            'border border-border-subtle bg-card hover:bg-surface-hover hover:text-text-main hover:border-slate-300',
            'disabled:opacity-35 disabled:pointer-events-none disabled:border-border-subtle/60 cursor-pointer',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue/40'
          )}
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight className="h-4 w-4" />
        </button>

        {/* Jump to last page */}
        <button
          type="button"
          title="Last page"
          disabled={page >= totalPages}
          onClick={() => onPageChange(totalPages)}
          className={cn(
            'h-8 w-8 rounded-lg flex items-center justify-center text-text-muted transition-all select-none',
            'border border-border-subtle bg-card hover:bg-surface-hover hover:text-text-main hover:border-slate-300',
            'disabled:opacity-35 disabled:pointer-events-none disabled:border-border-subtle/60 cursor-pointer',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue/40'
          )}
        >
          <ChevronsRight className="h-4 w-4" />
        </button>
      </nav>
    </div>
  );
}
