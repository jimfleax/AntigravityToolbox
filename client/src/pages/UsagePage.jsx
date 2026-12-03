import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Gauge, RefreshCw } from "lucide-react";
import {
  fetchUsageStatus,
  clearUsageCache,
  launchAntigravityIde,
} from "../api/usage.js";
import { PageLayout } from "../components/layout/PageLayout.jsx";
import { Button } from "../components/ui/button.jsx";
import { Badge } from "../components/ui/badge.jsx";
import { Card } from "../components/ui/card.jsx";
import { Skeleton } from "../components/ui/skeleton.jsx";
import { useToast } from "../components/ui/toast.jsx";
import { useSettings, resolvePollingInterval } from "../hooks/useSettings.js";
import { UsageUnavailableState } from "../components/usage/UsageUnavailableState.jsx";
import { UsageDashboardView } from "../components/usage/UsageDashboardView.jsx";

function UsagePageSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading usage and quota">
      <Card className="p-6 border border-border-subtle bg-card">
        <div className="flex items-center gap-4">
          <Skeleton className="h-12 w-12 rounded-2xl" />
          <div className="space-y-2 flex-1">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-4 w-64" />
          </div>
        </div>
      </Card>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[1, 2, 3].map((i) => (
          <Card key={i} className="p-5 border border-border-subtle bg-card space-y-3">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-48" />
            <Skeleton className="h-2 w-full" />
          </Card>
        ))}
      </div>
    </div>
  );
}

export function UsagePage() {
  const { settings } = useSettings();
  const pollIntervalMs = resolvePollingInterval(settings);
  const queryClient = useQueryClient();
  const { showSuccess, showError } = useToast();
  const [isManualRefreshing, setIsManualRefreshing] = React.useState(false);
  const [isLaunching, setIsLaunching] = React.useState(false);
  const [isClearingCache, setIsClearingCache] = React.useState(false);
  const launchPollTimerRef = React.useRef(null);

  React.useEffect(() => {
    return () => {
      if (launchPollTimerRef.current) {
        clearTimeout(launchPollTimerRef.current);
      }
    };
  }, []);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["usage", "status"],
    queryFn: ({ signal }) => fetchUsageStatus({ signal }),
    refetchInterval: pollIntervalMs,
    refetchIntervalInBackground: false,
  });

  const handleRefresh = React.useCallback(async () => {
    setIsManualRefreshing(true);
    try {
      const fresh = await fetchUsageStatus({ refresh: true });
      queryClient.setQueryData(["usage", "status"], fresh);
      if (fresh?.available) {
        showSuccess("Usage refreshed", "Connected to live Language Server.");
      }
    } catch (err) {
      showError("Refresh failed", err?.message || "Unable to query usage.");
    } finally {
      setIsManualRefreshing(false);
    }
  }, [queryClient, showSuccess, showError]);

  const handleClearCache = React.useCallback(async () => {
    setIsClearingCache(true);
    try {
      await clearUsageCache();
      await queryClient.invalidateQueries({ queryKey: ["usage", "status"] });
      showSuccess("Cache cleared", "Stored usage snapshot was removed.");
    } catch (err) {
      showError("Failed to clear cache", err?.message || "Unexpected error.");
    } finally {
      setIsClearingCache(false);
    }
  }, [queryClient, showSuccess, showError]);

  const handleOpenAntigravity = React.useCallback(async () => {
    setIsLaunching(true);
    try {
      await launchAntigravityIde();
      showSuccess(
        "Launching Antigravity",
        "Checking for Language Server connection...",
      );
      if (launchPollTimerRef.current) {
        clearTimeout(launchPollTimerRef.current);
      }
      launchPollTimerRef.current = setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["usage", "status"] });
      }, 2500);
    } catch (err) {
      showError(
        "Unable to open Antigravity",
        err?.message || "Antigravity executable not found.",
      );
    } finally {
      setIsLaunching(false);
    }
  }, [queryClient, showSuccess, showError]);

  const isLive = Boolean(data?.available && data?.data);
  const cached = data?.cached || null;

  const statusBadge = isLoading ? null : isLive ? (
    <Badge className="bg-presence-active-surface text-presence-active border border-presence-active-border">
      Live
    </Badge>
  ) : cached ? (
    <Badge className="bg-presence-warning-surface text-presence-warning border border-presence-warning-border">
      Cached
    </Badge>
  ) : (
    <Badge variant="outline" className="text-text-muted">
      Unavailable
    </Badge>
  );

  return (
    <PageLayout>
      <PageLayout.Header
        title="Usage & Quota"
        icon={Gauge}
        iconColor="text-google-blue"
        badge={statusBadge}
        description="Live account tier, credit pools, and per-model quota limits from your local Antigravity Language Server."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isManualRefreshing || isLoading}
            className="gap-2"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isManualRefreshing ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </Button>
        }
      />

      {isLoading ? (
        <UsagePageSkeleton />
      ) : isError ? (
        <Card className="p-6 border border-presence-destructive-border bg-presence-destructive-surface text-presence-destructive text-sm">
          Failed to check usage status: {error?.message || "Unknown error"}
        </Card>
      ) : isLive ? (
        <UsageDashboardView
          data={data.data}
          isCachedFallback={false}
          fetchedAt={data.fetchedAt}
          sourceIde={data.diagnostics?.ideName}
        />
      ) : (
        <div className="space-y-6">
          <UsageUnavailableState
            reason={data?.reason}
            diagnostics={data?.diagnostics}
            hasCachedSnapshot={Boolean(cached)}
            isRefreshing={isManualRefreshing}
            isLaunching={isLaunching}
            isClearingCache={isClearingCache}
            onRetry={handleRefresh}
            onOpenAntigravity={handleOpenAntigravity}
            onClearCache={handleClearCache}
          />
          {cached?.data && (
            <UsageDashboardView
              data={cached.data}
              isCachedFallback
              fetchedAt={cached.fetchedAt}
              sourceIde={cached.sourceIde}
            />
          )}
        </div>
      )}
    </PageLayout>
  );
}

export default UsagePage;
