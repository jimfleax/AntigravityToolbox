import { motion } from 'framer-motion';
import { cn } from '../../lib/utils.js';
import { Card } from '../ui/card.jsx';
import { Button } from '../ui/button.jsx';
import { Skeleton } from '../ui/skeleton.jsx';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem
} from '../ui/select.jsx';
import {
  Search,
  X,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide
} from 'lucide-react';

/**
 * PageLayout: Standardized compound layout container for all non-dashboard pages.
 * Enforces DRY principles, consistent typography, glassmorphism toolbars, and responsive rhythm.
 */
export function PageLayout({
  children,
  size = 'default',
  className,
  ...props
}) {
  const sizeClasses = {
    default: 'max-w-7xl mx-auto',
    narrow: 'max-w-4xl mx-auto',
    full: 'w-full'
  };

  return (
    <div
      className={cn(
        'space-y-6 pb-12 font-sans text-text-main',
        sizeClasses[size] || sizeClasses.default,
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

/**
 * PageLayout.Header: Unified title bar with optional icon, badge, description, and right-aligned actions/view toggle.
 */
function PageHeader({
  title,
  icon: Icon,
  iconColor = 'text-accent-blue',
  badge,
  description,
  actions,
  children,
  className,
  ...props
}) {
  return (
    <div
      className={cn(
        'flex flex-col sm:flex-row sm:items-center justify-between gap-4',
        className
      )}
      {...props}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2.5 flex-wrap">
          {Icon && <Icon className={cn('h-6 w-6 shrink-0', iconColor)} />}
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-text-main truncate">
            {title}
          </h1>
          {badge && <div className="shrink-0">{badge}</div>}
        </div>
        {description && (
          <p className="text-xs text-text-muted mt-1 leading-relaxed max-w-3xl">
            {description}
          </p>
        )}
      </div>

      {(actions || children) && (
        <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
          {actions || children}
        </div>
      )}
    </div>
  );
}

/**
 * PageLayout.ViewToggle: Standardized sliding-pill segmented view switcher.
 * Uses Framer Motion layoutId for smooth gliding physics.
 */
function PageViewToggle({
  options = [],
  value,
  onChange,
  layoutId = 'pageViewTogglePill',
  className,
  ...props
}) {
  return (
    <div
      className={cn(
        'relative inline-flex p-1 rounded-xl bg-surface-hover border border-border-subtle shadow-xs',
        className
      )}
      {...props}
    >
      {options.map((opt) => {
        const optValue = opt.value ?? opt.id;
        const isActive = value === optValue;
        const Icon = opt.icon;

        return (
          <button
            key={optValue}
            type="button"
            onClick={() => onChange(optValue)}
            title={opt.title || opt.label}
            className={cn(
              'relative flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer select-none',
              isActive
                ? 'text-accent-blue font-bold'
                : 'text-text-muted hover:text-text-main'
            )}
            aria-pressed={isActive}
          >
            {isActive && (
              <motion.div
                layoutId={layoutId}
                className="absolute inset-0 rounded-lg bg-card shadow-xs border border-border-subtle/50"
                transition={{ type: 'spring', stiffness: 400, damping: 30 }}
              />
            )}

            {Icon && <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" />}
            <span className="relative z-10">{opt.label}</span>

            {opt.count !== undefined && opt.count !== null && (
              <span
                className={cn(
                  'relative z-10 px-1.5 py-0.5 rounded-full text-[10px] font-mono leading-none transition-colors',
                  isActive
                    ? 'bg-accent-blue-surface text-accent-blue font-bold'
                    : 'bg-card/80 text-text-muted'
                )}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * PageLayout.FilterPills: Horizontally scrolling category / filter pill bar.
 */
function PageFilterPills({
  items = [],
  activeId,
  onChange,
  className,
  ...props
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none',
        className
      )}
      {...props}
    >
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = activeId === item.id;

        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            className={cn(
              'flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer border shadow-2xs select-none',
              isActive
                ? 'bg-accent-blue text-white border-accent-blue shadow-xs'
                : 'bg-card text-text-muted border-border-subtle hover:text-text-main hover:bg-surface-hover'
            )}
          >
            {Icon && (
              <Icon
                className={cn(
                  'h-3.5 w-3.5 shrink-0',
                  isActive ? 'text-white' : 'text-text-muted'
                )}
              />
            )}
            <span>{item.label}</span>
            {item.count !== undefined && item.count !== null && (
              <span
                className={cn(
                  'px-1.5 py-0.2 rounded-full text-[10px] font-mono',
                  isActive
                    ? 'bg-white/20 text-white font-bold'
                    : 'bg-surface-hover text-text-muted'
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * PageLayout.Toolbar: Sticky glassmorphic filter and action toolbar.
 */
function PageToolbar({
  children,
  sticky = true,
  className,
  ...props
}) {
  return (
    <div
      className={cn(
        'rounded-xl border border-border-subtle bg-card/95 backdrop-blur-md p-3.5 sm:p-4 shadow-sm space-y-3',
        sticky && 'sticky top-0 z-20',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

/**
 * PageLayout.SearchInput: Standardized search box with magnifying glass and quick-clear X button.
 */
function PageSearchInput({
  value = '',
  onChange,
  onClear,
  placeholder = 'Search...',
  className,
  ...props
}) {
  return (
    <div className={cn('relative flex-1', className)}>
      <Search className="absolute left-3 top-2.5 h-4 w-4 text-text-muted pointer-events-none" />
      <input
        type="text"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full pl-9 pr-8 h-9 text-xs bg-card border border-border-subtle text-text-main placeholder:text-text-muted rounded-lg shadow-xs focus:outline-none focus:border-accent-blue focus:ring-1 focus:ring-accent-blue/30 transition-all font-sans"
        {...props}
      />
      {value && (
        <button
          type="button"
          onClick={() => {
            if (onClear) onClear();
            else if (onChange) onChange('');
          }}
          className="absolute right-2.5 top-2.5 text-text-muted hover:text-text-main cursor-pointer p-0.5 rounded transition-colors"
          title="Clear search"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

/**
 * PageLayout.SortControls: Unified sort attribute dropdown and Asc/Desc order toggle button.
 */
function PageSortControls({
  sort,
  onSortChange,
  sortOptions = [],
  order = 'desc',
  onOrderToggle,
  className,
  ...props
}) {
  return (
    <div className={cn('flex items-center gap-1.5 shrink-0', className)} {...props}>
      {sortOptions.length > 0 && (
        <Select value={sort} onValueChange={onSortChange}>
          <SelectTrigger className="w-[140px] sm:w-[160px] h-9 text-xs bg-card border-border-subtle text-text-main rounded-lg shadow-xs cursor-pointer">
            <SelectValue placeholder="Sort by" />
          </SelectTrigger>
          <SelectContent align="end">
            {sortOptions.map((opt) => (
              <SelectItem key={opt.value} value={opt.value} className="text-xs">
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      {onOrderToggle && (
        <Button
          variant="outline"
          size="icon"
          onClick={onOrderToggle}
          title={`Order: ${order === 'asc' ? 'Ascending' : 'Descending'}`}
          className="h-9 w-9 bg-card border-border-subtle text-text-main hover:bg-surface-hover shrink-0 cursor-pointer shadow-xs"
        >
          {order === 'asc' ? (
            <ArrowUpNarrowWide className="h-4 w-4 text-accent-blue" />
          ) : (
            <ArrowDownWideNarrow className="h-4 w-4 text-accent-blue" />
          )}
        </Button>
      )}
    </div>
  );
}

/**
 * PageLayout.EmptyState: Reusable empty / no results container.
 */
function PageEmptyState({
  icon: Icon,
  title = 'No results found',
  description = 'Try adjusting your search criteria or clearing active filters.',
  actionLabel,
  onAction,
  className,
  ...props
}) {
  return (
    <Card
      className={cn(
        'p-12 text-center bg-card border border-border-subtle shadow-xs',
        className
      )}
      {...props}
    >
      {Icon && (
        <div className="w-12 h-12 rounded-2xl bg-surface-hover text-text-muted mx-auto mb-3 flex items-center justify-center border border-border-subtle">
          <Icon className="h-6 w-6" />
        </div>
      )}
      <h3 className="text-base font-semibold text-text-main">{title}</h3>
      {description && (
        <p className="text-xs text-text-muted mt-1 max-w-sm mx-auto leading-relaxed">
          {description}
        </p>
      )}
      {actionLabel && onAction && (
        <div className="mt-4">
          <Button
            variant="outline"
            size="sm"
            onClick={onAction}
            className="text-xs gap-1.5 shadow-xs cursor-pointer"
          >
            <span>{actionLabel}</span>
          </Button>
        </div>
      )}
    </Card>
  );
}

/**
 * PageLayout.SkeletonGrid: Configurable card or list skeleton loaders.
 */
function PageSkeletonGrid({
  count = 4,
  variant = 'cards',
  className,
  ...props
}) {
  const items = Array.from({ length: count }, (_, i) => i);

  if (variant === 'rows') {
    return (
      <div className={cn('space-y-3', className)} {...props}>
        {items.map((i) => (
          <Card key={i} className="p-4 space-y-3 bg-card border border-border-subtle">
            <Skeleton className="h-5 w-1/3" />
            <Skeleton className="h-4 w-2/3" />
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div
      className={cn(
        'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4',
        className
      )}
      {...props}
    >
      {items.map((i) => (
        <Card key={i} className="p-5 space-y-4 bg-card border border-border-subtle">
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 rounded-xl" />
            <div className="space-y-1.5 flex-1">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
          <Skeleton className="h-12 w-full rounded-lg" />
          <div className="pt-2 border-t border-border-subtle flex justify-between">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-4 w-1/4" />
          </div>
        </Card>
      ))}
    </div>
  );
}

/**
 * PageLayout.FilterChips: Standardized active filter pills with individual removal and reset.
 */
function PageFilterChips({ chips = [], onClearAll, className, ...props }) {
  if (!chips.length) return null;

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-1.5 pt-2 border-t border-border-subtle/60 text-xs',
        className
      )}
      {...props}
    >
      <span className="text-[11px] font-semibold text-text-muted uppercase tracking-wider mr-1">
        Active:
      </span>

      {chips.map(({ id, label, onRemove }) => (
        <span
          key={id}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-accent-blue-surface text-accent-blue border border-accent-blue-border text-[11px] font-medium"
        >
          <span>{label}</span>
          <button
            type="button"
            onClick={onRemove}
            className="hover:text-accent-blue-hover cursor-pointer p-0.5 rounded"
            aria-label={`Remove filter ${label}`}
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}

      {onClearAll && (
        <button
          type="button"
          onClick={onClearAll}
          className="text-[11px] text-accent-blue hover:underline ml-1 font-medium cursor-pointer"
        >
          Reset all
        </button>
      )}
    </div>
  );
}

// Assign compound properties
PageLayout.Header = PageHeader;
PageLayout.ViewToggle = PageViewToggle;
PageLayout.FilterPills = PageFilterPills;
PageLayout.FilterChips = PageFilterChips;
PageLayout.Toolbar = PageToolbar;
PageLayout.SearchInput = PageSearchInput;
PageLayout.SortControls = PageSortControls;
PageLayout.EmptyState = PageEmptyState;
PageLayout.SkeletonGrid = PageSkeletonGrid;

export default PageLayout;
