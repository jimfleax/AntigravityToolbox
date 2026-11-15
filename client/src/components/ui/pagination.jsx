import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  MoreHorizontal
} from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { Button } from './button.jsx';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem
} from './select.jsx';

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
    return [...Array.from({ length: 3 }, (_, i) => i + 1), '...', totalPages];
  }
  if (showLeftDots && !showRightDots) {
    return [1, '...', ...Array.from({ length: 3 }, (_, i) => totalPages - 2 + i)];
  }
  return [1, '...', ...Array.from({ length: right - left + 1 }, (_, i) => left + i), '...', totalPages];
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
  itemLabel = 'items',
  compact = false,
  className
}) {
  const activePage = currentPage || page;
  const effectiveTotal = total > 0 ? total : (totalPages > 0 ? totalPages * pageSize : 0);
  if (effectiveTotal <= 0 && totalPages <= 1) return null;

  const from = Math.min((activePage - 1) * pageSize + 1, effectiveTotal);
  const to = Math.min(activePage * pageSize, effectiveTotal);
  const pageRange = getPaginationRange(activePage, totalPages);

  return (
    <div
      className={cn(
        'bg-card border border-border-subtle rounded-xl shadow-xs transition-all flex items-center justify-between gap-3 select-none',
        compact ? 'px-3 py-2' : 'px-4 py-2.5 flex-col sm:flex-row',
        className
      )}
    >
      {/* Summary & Page Size */}
      <div className="flex items-center gap-2 text-xs text-text-muted">
        <span className="font-semibold text-text-main font-mono">{from}–{to}</span>
        <span>of</span>
        <span className="font-semibold text-text-main font-mono">{effectiveTotal.toLocaleString()}</span>
        {!compact && <span>{itemLabel}</span>}

        {onPageSizeChange && pageSizeOptions?.length > 0 && (
          <div className="flex items-center gap-1.5 ml-1">
            <span className="text-border-subtle">•</span>
            {!compact && <span>Rows:</span>}
            <Select value={String(pageSize)} onValueChange={(val) => onPageSizeChange(Number(val))}>
              <SelectTrigger className="h-7 w-[60px] px-2 py-0 text-xs font-mono">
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
        )}
      </div>

      {/* Nav Controls */}
      <nav role="navigation" aria-label="Pagination" className="flex items-center gap-1 shrink-0">
        <Button
          variant="outline"
          size="icon"
          className="h-8 w-8"
          disabled={activePage <= 1}
          onClick={() => onPageChange(1)}
          aria-label="First page"
        >
          <ChevronsLeft className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="h-8 w-8"
          disabled={activePage <= 1}
          onClick={() => onPageChange(activePage - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </Button>

        {compact ? (
          <div className="h-8 px-2.5 rounded-lg flex items-center bg-surface-hover border border-border-subtle font-mono text-xs font-semibold text-text-main">
            {activePage} / {totalPages}
          </div>
        ) : (
          <div className="flex items-center gap-1">
            {pageRange.map((p, idx) =>
              p === '...' ? (
                <span key={`dots-${idx}`} aria-hidden="true" className="h-8 w-7 flex items-center justify-center text-text-muted">
                  <MoreHorizontal className="h-3.5 w-3.5" />
                </span>
              ) : (
                <Button
                  key={p}
                  variant={p === activePage ? 'default' : 'ghost'}
                  size="icon"
                  className={cn(
                    'h-8 min-w-[32px] px-2 text-xs font-mono',
                    p !== activePage && 'text-text-main hover:bg-surface-hover'
                  )}
                  aria-current={p === activePage ? 'page' : undefined}
                  onClick={() => onPageChange(p)}
                >
                  {p}
                </Button>
              )
            )}
          </div>
        )}

        <Button
          variant="outline"
          size="icon"
          className="h-8 w-8"
          disabled={activePage >= totalPages}
          onClick={() => onPageChange(activePage + 1)}
          aria-label="Next page"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="h-8 w-8"
          disabled={activePage >= totalPages}
          onClick={() => onPageChange(totalPages)}
          aria-label="Last page"
        >
          <ChevronsRight className="h-3.5 w-3.5" />
        </Button>
      </nav>
    </div>
  );
}

export default PaginationControls;
