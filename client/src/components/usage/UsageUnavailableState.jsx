import {
  Cpu,
  RefreshCw,
  AlertTriangle,
  Terminal,
  Trash2,
  ExternalLink,
} from "lucide-react";
import { Card } from "../ui/card.jsx";
import { Button } from "../ui/button.jsx";
import { Badge } from "../ui/badge.jsx";

export function UsageUnavailableState({
  reason,
  diagnostics,
  hasCachedSnapshot = false,
  isRefreshing = false,
  isLaunching = false,
  isClearingCache = false,
  onRetry,
  onOpenAntigravity,
  onClearCache,
}) {
  const isUnexposedCli = reason === "NO_CSRF_TOKEN_EXPOSED";

  return (
    <Card className="p-6 sm:p-8 border border-border-subtle bg-card shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-start gap-5">
        <div className="w-12 h-12 rounded-2xl bg-presence-warning-surface border border-presence-warning-border flex items-center justify-center shrink-0">
          {isUnexposedCli ? (
            <Terminal className="h-6 w-6 text-presence-warning" />
          ) : (
            <Cpu className="h-6 w-6 text-presence-warning" />
          )}
        </div>

        <div className="flex-1 min-w-0 space-y-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-lg font-semibold text-text-main">
              Antigravity Instance Not Running
            </h2>
            <Badge
              variant="outline"
              className="bg-presence-warning-surface text-presence-warning border-presence-warning-border"
            >
              <AlertTriangle className="h-3 w-3 mr-1" />
              {isUnexposedCli ? "CLI Only (No CSRF Token)" : "Offline"}
            </Badge>
          </div>

          <p className="text-sm text-text-muted leading-relaxed">
            {isUnexposedCli
              ? "An Antigravity CLI (`agy`) process is running, but CLI-only sessions keep their internal CSRF token in memory and do not expose `--csrf_token` on process arguments. Open Antigravity IDE (or a standalone language server with `--csrf_token`) to stream live usage and quota."
              : "No active Antigravity Language Server process with a CSRF token was detected on this machine. Live usage and model quota require a running Antigravity IDE or Language Server instance listening on localhost."}
          </p>

          {diagnostics?.platform && (
            <p className="text-xs text-text-muted font-mono">
              Platform: {diagnostics.platform}
              {diagnostics.errors?.length
                ? ` • Diagnostics: ${diagnostics.errors[0]}`
                : ""}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {onOpenAntigravity && (
              <Button
                type="button"
                onClick={onOpenAntigravity}
                disabled={isLaunching}
                className="gap-2"
              >
                <ExternalLink className="h-4 w-4" />
                <span>
                  {isLaunching ? "Opening..." : "Open Antigravity"}
                </span>
              </Button>
            )}

            <Button
              type="button"
              variant={onOpenAntigravity ? "outline" : "default"}
              onClick={onRetry}
              disabled={isRefreshing}
              className="gap-2"
            >
              <RefreshCw
                className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`}
              />
              <span>{isRefreshing ? "Checking..." : "Retry Connection"}</span>
            </Button>

            {hasCachedSnapshot && onClearCache && (
              <Button
                type="button"
                variant="outline"
                onClick={onClearCache}
                disabled={isClearingCache}
                className="gap-2 text-text-muted hover:text-presence-destructive"
              >
                <Trash2 className="h-4 w-4" />
                <span>Clear Cache</span>
              </Button>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
