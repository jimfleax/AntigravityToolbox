import { Card, CardContent, CardHeader } from "../ui/card.jsx";
import { Skeleton } from "../ui/skeleton.jsx";

/**
 * Exact-layout skeleton for StorageBreakdownTab (storage tab).
 * Used both during React.lazy Suspense and while GET /api/system/storage is loading.
 */
export function StorageBreakdownSkeleton() {
  return (
    <div
      className="space-y-6"
      role="status"
      aria-label="Loading storage breakdown"
    >
      {/* Top Quick Storage Reclamation Toolbar */}
      <Card accent="green" className="shadow-xs">
        <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Skeleton className="h-8 w-8 rounded-lg shrink-0" />
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-3 w-72 sm:w-80" />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Skeleton className="h-8 w-28 rounded-md" />
            <Skeleton className="h-8 w-32 rounded-md" />
            <Skeleton className="h-8 w-24 rounded-md" />
            <Skeleton className="h-8 w-20 rounded-md" />
          </div>
        </CardContent>
      </Card>

      {/* 12-Column Master-Detail Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Donut Chart + 8-Item Legend */}
        <Card accent="blue" className="lg:col-span-5 shadow-xs overflow-hidden">
          <CardHeader className="pb-3 border-b border-accent-blue-border/60">
            <div className="flex items-center justify-between gap-2">
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-3 w-48" />
              </div>
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
          </CardHeader>
          <CardContent className="p-5">
            <div className="h-64 flex items-center justify-center">
              <div className="h-48 w-48 rounded-full border-[28px] border-surface-hover animate-pulse motion-reduce:animate-none" />
            </div>
            <div className="mt-4 pt-4 border-t border-border-subtle/50 grid grid-cols-2 gap-2">
              {Array.from({ length: 8 }).map((_, idx) => (
                <Skeleton key={idx} className="h-9 w-full rounded-lg" />
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Right Column: Category Inspector + Top 5 Largest Items */}
        <Card
          accent="purple"
          className="lg:col-span-7 shadow-xs overflow-hidden"
        >
          <CardHeader className="pb-3 border-b border-accent-purple-border/60">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <Skeleton className="h-10 w-10 rounded-xl shrink-0" />
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-44" />
                  <Skeleton className="h-3 w-36" />
                </div>
              </div>
              <div className="flex flex-col items-end space-y-1.5 shrink-0">
                <Skeleton className="h-6 w-20" />
                <Skeleton className="h-3 w-14" />
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-5 space-y-5">
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3.5 w-4/5" />
            </div>
            <Skeleton className="h-11 w-full rounded-lg" />
            <div className="flex flex-wrap gap-2">
              <Skeleton className="h-8 w-36 rounded-md" />
              <Skeleton className="h-8 w-32 rounded-md" />
              <Skeleton className="h-8 w-28 rounded-md" />
            </div>
            <div className="space-y-2 pt-2 border-t border-border-subtle/50">
              <Skeleton className="h-3 w-28" />
              <div className="divide-y divide-border-subtle/50 rounded-lg border border-border-subtle/60">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-3 px-3 py-2.5"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <Skeleton className="h-3.5 w-40" />
                      <Skeleton className="h-2.5 w-60 max-w-full" />
                    </div>
                    <Skeleton className="h-3.5 w-14 shrink-0" />
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/**
 * Exact-layout skeleton for StorageMaintenanceTab (database tab).
 * Prevents flashing fallback strings ('Standard', 'N/A', 'Missing') while loading.
 */
export function StorageMaintenanceSkeleton() {
  return (
    <div
      className="space-y-6"
      role="status"
      aria-label="Loading database and system diagnostics"
    >
      {/* Card 1: SQLite Database Engine */}
      <Card accent="blue" className="shadow-xs overflow-hidden">
        <CardHeader className="pb-3 border-b border-accent-blue-border/60">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Skeleton className="h-9 w-9 rounded-lg" />
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-44" />
                <Skeleton className="h-3 w-64" />
              </div>
            </div>
            <Skeleton className="h-5 w-32 rounded-full" />
          </div>
        </CardHeader>
        <CardContent className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border-subtle/50 py-2 border-b border-border-subtle/50">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="px-3 py-2 space-y-1.5">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-6 w-20" />
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between gap-3 py-2">
            <div className="space-y-1.5 flex-1">
              <Skeleton className="h-3.5 w-36" />
              <Skeleton className="h-3 w-72 max-w-full" />
            </div>
            <Skeleton className="h-7 w-16 rounded-md" />
          </div>
        </CardContent>
      </Card>

      {/* Card 2: System Paths Inspector */}
      <Card accent="purple" className="shadow-xs overflow-hidden">
        <CardHeader className="pb-3 border-b border-accent-purple-border/60">
          <div className="flex items-center gap-3">
            <Skeleton className="h-9 w-9 rounded-lg" />
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-72" />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-5 divide-y divide-border-subtle/50">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div
              key={idx}
              className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
            >
              <div className="space-y-1.5 min-w-0 flex-1">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-3 w-64 max-w-full" />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Skeleton className="h-5 w-16 rounded-full" />
                <Skeleton className="h-7 w-7 rounded-md" />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Card 3: Database & Cache Maintenance */}
      <Card accent="amber" className="shadow-xs overflow-hidden">
        <CardHeader className="pb-3 border-b border-presence-warning-border/60">
          <div className="flex items-center gap-3">
            <Skeleton className="h-9 w-9 rounded-lg" />
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-52" />
              <Skeleton className="h-3 w-64" />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-5 divide-y divide-border-subtle/50">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <Skeleton className="h-7 w-7 rounded-lg shrink-0" />
                <div className="space-y-1.5 flex-1">
                  <Skeleton className="h-3.5 w-44" />
                  <Skeleton className="h-3 w-72 max-w-full" />
                </div>
              </div>
              <Skeleton className="h-8 w-32 rounded-md shrink-0" />
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * Exact-layout skeleton for CloudAuthSettingsTab (cloud tab).
 */
export function CloudAuthSettingsSkeleton() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-label="Loading cloud and auth settings"
    >
      <Card accent="blue" className="shadow-xs">
        <CardHeader className="pb-3 border-b border-accent-blue-border/55 mb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-3 w-72 sm:w-96" />
            </div>
            <Skeleton className="h-5 w-24 rounded-full" />
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1.5">
            <Skeleton className="h-3.5 w-36" />
            <Skeleton className="h-9 w-full rounded-md" />
          </div>
          <div className="space-y-1.5">
            <Skeleton className="h-3.5 w-40" />
            <Skeleton className="h-9 w-full rounded-md" />
          </div>
          <div className="flex items-center gap-2 pt-1">
            <Skeleton className="h-8 w-36 rounded-md" />
            <Skeleton className="h-8 w-28 rounded-md" />
          </div>
        </CardContent>
      </Card>

      <Card accent="purple" className="shadow-xs">
        <CardHeader className="pb-3 border-b border-accent-purple-border/55 mb-4">
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-3 w-80" />
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-40" />
              <Skeleton className="h-9 w-full rounded-md" />
            </div>
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-40" />
              <Skeleton className="h-9 w-full rounded-md" />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Skeleton className="h-8 w-36 rounded-md" />
            <Skeleton className="h-8 w-44 rounded-md" />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
