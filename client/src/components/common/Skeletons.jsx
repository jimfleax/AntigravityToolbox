import { Card } from "../ui/card.jsx";
import { Skeleton } from "../ui/skeleton.jsx";
import { cn } from "../../lib/utils.js";

/**
 * Accurate responsive skeleton matching ConversationCard layout.
 */
export function ConversationCardSkeleton({ className }) {
  return (
    <Card
      accent="none"
      className={cn("p-5 border border-border-subtle bg-card", className)}
      aria-hidden="true"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-2.5">
          {/* Title + optional badges */}
          <div className="flex items-center gap-2 flex-wrap">
            <Skeleton className="h-5 w-48 sm:w-72 rounded-md" />
            <Skeleton className="h-5 w-20 rounded-md" />
          </div>

          {/* Prompt preview box */}
          <div className="p-2.5 rounded-lg border border-border-subtle/60 space-y-1.5">
            <Skeleton className="h-3.5 w-full rounded" />
            <Skeleton className="h-3.5 w-4/5 rounded" />
          </div>

          {/* Metadata row */}
          <div className="flex items-center gap-2.5 flex-wrap pt-0.5">
            <Skeleton className="h-5 w-24 rounded-md" />
            <Skeleton className="h-3.5 w-14 rounded" />
            <Skeleton className="h-4 w-10 rounded" />
            <Skeleton className="h-3.5 w-24 rounded" />
            <Skeleton className="h-3.5 w-16 rounded" />
          </div>
        </div>

        {/* Actions column */}
        <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-border-subtle/60">
          <div className="flex items-center gap-1">
            <Skeleton className="h-8 w-8 rounded-md" />
            <Skeleton className="h-8 w-8 rounded-md" />
            <Skeleton className="h-8 w-8 rounded-md" />
          </div>
          <Skeleton className="h-4 w-4 rounded" />
        </div>
      </div>
    </Card>
  );
}

export function ConversationListSkeleton({ count = 5, className }) {
  return (
    <div
      className={cn("space-y-3", className)}
      role="status"
      aria-label="Loading conversations"
    >
      {Array.from({ length: count }).map((_, i) => (
        <ConversationCardSkeleton key={i} />
      ))}
    </div>
  );
}

/**
 * Accurate responsive skeleton matching ProjectCard inside ProjectsView 3-col grid.
 */
export function ProjectCardSkeleton({ className }) {
  return (
    <Card
      className={cn(
        "p-4 sm:p-5 border border-border-subtle bg-card space-y-3",
        className,
      )}
      aria-hidden="true"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <Skeleton className="h-9 w-9 rounded-xl shrink-0" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-4 w-3/4 rounded" />
            <Skeleton className="h-3 w-full rounded" />
          </div>
        </div>
        <Skeleton className="h-6 w-12 rounded-full shrink-0" />
      </div>

      <div className="pt-2.5 border-t border-border-subtle/60 flex items-center justify-between">
        <Skeleton className="h-3.5 w-28 rounded" />
        <Skeleton className="h-3.5 w-4 rounded" />
      </div>
    </Card>
  );
}

export function ProjectGridSkeleton({ count = 6, className }) {
  return (
    <div
      className={cn(
        "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4.5",
        className,
      )}
      role="status"
      aria-label="Loading projects"
    >
      {Array.from({ length: count }).map((_, i) => (
        <ProjectCardSkeleton key={i} />
      ))}
    </div>
  );
}

/**
 * Shared EntityCard skeleton matching ArtifactCard & SkillCard.
 */
export function EntityCardSkeleton({ className }) {
  return (
    <Card
      className={cn(
        "p-4 border border-border-subtle bg-card flex flex-col justify-between gap-3",
        className,
      )}
      aria-hidden="true"
    >
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <Skeleton className="h-8 w-8 rounded-lg shrink-0" />
            <Skeleton className="h-4 w-3/5 rounded" />
          </div>
          <Skeleton className="h-4 w-12 rounded-full shrink-0" />
        </div>
        <div className="space-y-1.5">
          <Skeleton className="h-3.5 w-full rounded" />
          <Skeleton className="h-3.5 w-4/5 rounded" />
        </div>
      </div>

      <div className="pt-2.5 border-t border-border-subtle/60 flex items-center justify-between gap-2">
        <Skeleton className="h-3 w-2/3 rounded" />
        <div className="flex items-center gap-1 shrink-0">
          <Skeleton className="h-6 w-6 rounded-md" />
          <Skeleton className="h-6 w-6 rounded-md" />
        </div>
      </div>
    </Card>
  );
}

export function EntityGridSkeleton({
  count = 8,
  className,
  label = "Loading items",
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4",
        className,
      )}
      role="status"
      aria-label={label}
    >
      {Array.from({ length: count }).map((_, i) => (
        <EntityCardSkeleton key={i} />
      ))}
    </div>
  );
}

/**
 * Accurate responsive split-view skeleton for ArtifactsPage and SkillsPage.
 */
export function SplitReaderSkeleton({
  listCount = 5,
  label = "Loading split view",
}) {
  return (
    <div
      className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
      role="status"
      aria-label={label}
    >
      {/* Left Column: List of cards */}
      <div className="lg:col-span-5 space-y-3">
        {Array.from({ length: listCount }).map((_, i) => (
          <EntityCardSkeleton key={i} />
        ))}
      </div>

      {/* Right Column: SleekMarkdownReader skeleton */}
      <div className="hidden lg:flex lg:col-span-7 h-[calc(100vh-210px)] flex-col rounded-xl border border-border-subtle bg-card overflow-hidden">
        <div className="p-3.5 border-b border-border-subtle flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Skeleton className="h-8 w-8 rounded-lg shrink-0" />
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-44 rounded" />
              <Skeleton className="h-3 w-28 rounded" />
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Skeleton className="h-7 w-36 rounded-lg" />
            <Skeleton className="h-7 w-7 rounded-md" />
          </div>
        </div>
        <div className="flex-1 p-6 space-y-4 overflow-hidden">
          <Skeleton className="h-7 w-2/3 rounded-lg" />
          <div className="space-y-2">
            <Skeleton className="h-4 w-full rounded" />
            <Skeleton className="h-4 w-11/12 rounded" />
            <Skeleton className="h-4 w-4/5 rounded" />
          </div>
          <Skeleton className="h-32 w-full rounded-xl" />
          <div className="space-y-2">
            <Skeleton className="h-4 w-full rounded" />
            <Skeleton className="h-4 w-3/4 rounded" />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Accurate skeleton for TranscriptPage header card when conversation metadata is loading.
 */
export function TranscriptHeaderSkeleton() {
  return (
    <div
      className="rounded-xl border border-border-subtle bg-card p-5 shadow-xs space-y-4"
      aria-hidden="true"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Skeleton className="h-8 w-36 rounded-md" />
        <div className="flex items-center gap-2 flex-wrap">
          <Skeleton className="h-5 w-12 rounded" />
          <Skeleton className="h-7 w-28 rounded-md" />
          <Skeleton className="h-7 w-24 rounded-md" />
        </div>
      </div>

      <div className="space-y-2">
        <Skeleton className="h-7 w-2/3 sm:w-1/2 rounded-md" />
        <div className="flex flex-wrap items-center gap-2.5">
          <Skeleton className="h-5 w-24 rounded-md" />
          <Skeleton className="h-4 w-16 rounded" />
          <Skeleton className="h-4 w-28 rounded" />
          <Skeleton className="h-4 w-20 rounded" />
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-border-subtle/60">
        <Skeleton className="h-9 flex-1 max-w-md rounded-lg" />
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-40 rounded-lg" />
          <Skeleton className="h-9 w-24 rounded-lg" />
        </div>
      </div>
    </div>
  );
}

/**
 * Accurate skeleton for TranscriptPage conversational exchanges.
 */
export function TranscriptExchangesSkeleton({ count = 3 }) {
  return (
    <div className="space-y-5" role="status" aria-label="Loading transcript">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="space-y-3">
          {/* User prompt bubble */}
          <Card className="p-4 border border-border-subtle bg-card space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Skeleton className="h-6 w-6 rounded-full" />
                <Skeleton className="h-3.5 w-16 rounded" />
              </div>
              <Skeleton className="h-3 w-14 rounded" />
            </div>
            <Skeleton className="h-4 w-full rounded" />
            <Skeleton className="h-4 w-3/4 rounded" />
          </Card>

          {/* Assistant response block */}
          <Card className="p-5 border border-border-subtle bg-card space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Skeleton className="h-6 w-6 rounded-full" />
                <Skeleton className="h-3.5 w-24 rounded" />
              </div>
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Skeleton className="h-6 w-28 rounded-full" />
              <Skeleton className="h-6 w-24 rounded-full" />
              <Skeleton className="h-6 w-32 rounded-full" />
            </div>
            <div className="space-y-2 pt-1">
              <Skeleton className="h-4 w-full rounded" />
              <Skeleton className="h-4 w-11/12 rounded" />
              <Skeleton className="h-20 w-full rounded-lg" />
            </div>
          </Card>
        </div>
      ))}
    </div>
  );
}

/**
 * Table/list rows skeleton for Sync Snapshots, Restore History, and SelectiveBackupPicker.
 */
export function TableRowsSkeleton({ rows = 5, columns = 4, className }) {
  return (
    <div
      className={cn("divide-y divide-border-subtle", className)}
      role="status"
      aria-label="Loading records"
    >
      {Array.from({ length: rows }).map((_, r) => (
        <div
          key={r}
          className="grid grid-cols-1 md:grid-cols-12 items-center gap-3 px-4 py-3.5"
        >
          <div className="md:col-span-4 space-y-1.5">
            <Skeleton className="h-4 w-3/4 rounded" />
            <Skeleton className="h-3 w-1/2 rounded" />
          </div>
          {columns >= 3 && (
            <div className="md:col-span-2">
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
          )}
          <div
            className={
              columns >= 4
                ? "md:col-span-3 space-y-1.5"
                : "md:col-span-5 space-y-1.5"
            }
          >
            <Skeleton className="h-3.5 w-4/5 rounded" />
            <Skeleton className="h-3 w-1/3 rounded" />
          </div>
          <div className="md:col-span-3 flex items-center md:justify-end gap-1.5">
            <Skeleton className="h-8 w-20 rounded-md" />
            <Skeleton className="h-8 w-16 rounded-md" />
          </div>
        </div>
      ))}
    </div>
  );
}
