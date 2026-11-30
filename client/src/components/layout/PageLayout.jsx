import * as React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "../../lib/utils.js";
import { useMainScrollRef } from "./AppLayout.jsx";
import { useSettings } from "../../hooks/useSettings.js";
import { Card } from "../ui/card.jsx";
import { Button } from "../ui/button.jsx";
import { Skeleton } from "../ui/skeleton.jsx";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "../ui/select.jsx";
import {
  Search,
  X,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
} from "lucide-react";

/**
 * PageLayout: Standardized compound layout container for all non-dashboard pages.
 * Enforces DRY principles, consistent typography, glassmorphism toolbars, and responsive rhythm.
 */
export function PageLayout({
  children,
  size = "default",
  className,
  ...props
}) {
  const sizeClasses = {
    default: "max-w-7xl mx-auto",
    narrow: "max-w-4xl mx-auto",
    full: "w-full",
  };

  return (
    <div
      className={cn(
        "min-w-0 space-y-6 pb-12 font-sans text-text-main",
        sizeClasses[size] || sizeClasses.default,
        className,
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
  iconColor = "text-accent-blue",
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
        "flex flex-col sm:flex-row sm:items-center justify-between gap-4",
        className,
      )}
      {...props}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2.5 flex-wrap">
          {Icon && <Icon className={cn("h-6 w-6 shrink-0", iconColor)} />}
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
  layoutId = "pageViewTogglePill",
  className,
  ...props
}) {
  const { settings } = useSettings();
  const prefersReducedMotion = useReducedMotion();
  const disableAnimation =
    prefersReducedMotion || settings?.animationsEnabled === false;

  return (
    <div
      className={cn(
        "relative inline-flex p-1 rounded-xl bg-accent-blue-surface/65 border border-accent-blue-border/90 shadow-xs",
        className,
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
              "relative flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer select-none",
              isActive
                ? "text-white font-bold"
                : "text-accent-blue/80 hover:text-accent-blue",
            )}
            aria-pressed={isActive}
          >
            {isActive &&
              (disableAnimation ? (
                <div className="absolute inset-0 rounded-lg bg-accent-blue shadow-xs" />
              ) : (
                <motion.div
                  layoutId={layoutId}
                  className="absolute inset-0 rounded-lg bg-accent-blue shadow-xs"
                  transition={{ type: "spring", stiffness: 400, damping: 30 }}
                />
              ))}

            {Icon && <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" />}
            <span className="relative z-10">{opt.label}</span>

            {opt.count !== undefined && opt.count !== null && (
              <span
                className={cn(
                  "relative z-10 px-1.5 py-0.5 rounded-full text-[10px] font-mono leading-none transition-colors",
                  isActive
                    ? "bg-white/25 text-white font-bold"
                    : opt.countClass ||
                        "bg-white/85 text-accent-blue border border-accent-blue-border/60",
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
        "flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none",
        className,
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
              "flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer border shadow-2xs select-none",
              isActive
                ? item.activeClass ||
                    "bg-accent-blue text-white border-accent-blue shadow-xs"
                : item.inactiveClass ||
                    "bg-accent-blue-surface/35 text-accent-blue/90 border-accent-blue-border/80 hover:bg-accent-blue-surface/75 hover:text-accent-blue",
            )}
          >
            {Icon && (
              <Icon
                className={cn(
                  "h-3.5 w-3.5 shrink-0",
                  isActive
                    ? "text-white"
                    : item.iconClass || "text-accent-blue",
                )}
              />
            )}
            <span>{item.label}</span>
            {item.count !== undefined && item.count !== null && (
              <span
                className={cn(
                  "px-1.5 py-0.2 rounded-full text-[10px] font-mono",
                  isActive
                    ? "bg-white/20 text-white font-bold"
                    : cn(
                        "bg-white/90 border",
                        item.countClass ||
                          (item.inactiveClass
                            ? "text-current border-current/25"
                            : "text-accent-blue border-accent-blue-border/50"),
                      ),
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
 * Floats slightly below the top edge when scrolled so list items remain visible behind and above it.
 */
function PageToolbar({ children, sticky = true, className, ...props }) {
  const mainScrollRef = useMainScrollRef();
  const toolbarRef = React.useRef(null);
  const [isFloating, setIsFloating] = React.useState(false);

  React.useEffect(() => {
    if (!sticky) {
      setIsFloating(false);
      return;
    }

    const scrollEl = mainScrollRef?.current;
    if (!scrollEl) return;

    const updateFloating = () => {
      const el = toolbarRef.current;
      if (!el) return;
      if (scrollEl.scrollTop <= 2) {
        setIsFloating(false);
        return;
      }
      const containerTop = scrollEl.getBoundingClientRect().top;
      const toolbarTop = el.getBoundingClientRect().top;
      // Toolbar sticks at top-4/top-5 (16px-20px); treat <= 28px from container top as floating
      const stuck = toolbarTop - containerTop <= 28;
      setIsFloating((prev) => (prev === stuck ? prev : stuck));
    };

    updateFloating();
    scrollEl.addEventListener("scroll", updateFloating, { passive: true });
    window.addEventListener("resize", updateFloating, { passive: true });
    return () => {
      scrollEl.removeEventListener("scroll", updateFloating);
      window.removeEventListener("resize", updateFloating);
    };
  }, [sticky, mainScrollRef]);

  return (
    <div
      ref={toolbarRef}
      data-floating={sticky && isFloating ? "true" : "false"}
      className={cn(
        "rounded-xl border bg-card p-3.5 sm:p-4 space-y-3 transition-[box-shadow,border-color] duration-200 motion-reduce:transition-none",
        sticky && isFloating
          ? "border-accent-blue-border shadow-[0_12px_32px_-8px_rgba(26,115,232,0.18),0_4px_12px_-4px_rgba(15,23,42,0.08)]"
          : "border-border-subtle shadow-xs",
        sticky && "sticky top-4 sm:top-5 z-30",
        className,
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
  value = "",
  onChange,
  onClear,
  placeholder = "Search...",
  className,
  ...props
}) {
  return (
    <div className={cn("relative flex-1", className)}>
      <Search className="absolute left-3 top-2.5 h-4 w-4 text-accent-blue pointer-events-none" />
      <input
        type="text"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full pl-9 pr-8 h-9 text-xs bg-accent-blue-surface/25 border border-accent-blue-border/85 text-text-main placeholder:text-text-muted rounded-lg shadow-xs focus:outline-none focus:bg-white focus:border-google-blue focus:ring-2 focus:ring-google-blue/25 transition-all font-sans"
        {...props}
      />
      {value && (
        <button
          type="button"
          onClick={() => {
            if (onClear) onClear();
            else if (onChange) onChange("");
          }}
          className="absolute right-2.5 top-2.5 text-text-muted hover:text-text-main cursor-pointer p-0.5 rounded transition-colors"
          title="Clear search"
          aria-label="Clear search"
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
  order = "desc",
  onOrderToggle,
  className,
  ...props
}) {
  return (
    <div
      className={cn("flex items-center gap-1.5 shrink-0", className)}
      {...props}
    >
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
          title={`Order: ${order === "asc" ? "Ascending" : "Descending"}`}
          className="h-9 w-9 bg-card border-border-subtle text-text-main hover:bg-surface-hover shrink-0 cursor-pointer shadow-xs"
        >
          {order === "asc" ? (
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
  title = "No results found",
  description = "Try adjusting your search criteria or clearing active filters.",
  actionLabel,
  onAction,
  className,
  ...props
}) {
  return (
    <Card
      accent="blue"
      className={cn("p-12 text-center shadow-xs", className)}
      {...props}
    >
      {Icon && (
        <div className="w-12 h-12 rounded-2xl bg-accent-blue-surface text-accent-blue mx-auto mb-3 flex items-center justify-center border border-accent-blue-border shadow-2xs">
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
  variant = "cards",
  className,
  ...props
}) {
  const items = Array.from({ length: count }, (_, i) => i);

  if (variant === "rows") {
    return (
      <div className={cn("space-y-3", className)} {...props}>
        {items.map((i) => (
          <Card
            key={i}
            className="p-4 space-y-3 bg-card border border-border-subtle"
          >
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
        "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4",
        className,
      )}
      {...props}
    >
      {items.map((i) => (
        <Card
          key={i}
          className="p-5 space-y-4 bg-card border border-border-subtle"
        >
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
        "flex flex-wrap items-center gap-1.5 pt-2 border-t border-border-subtle/60 text-xs",
        className,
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
