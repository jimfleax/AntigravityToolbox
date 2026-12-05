import {
  Gauge,
  RefreshCw,
  UserCheck,
  Sparkles,
  Zap,
  Layers,
  Search,
  Image as ImageIcon,
  Brain,
  Info,
} from "lucide-react";
import { SHOWCASE_USAGE } from "../../../data/desktopShowcaseData.js";
import {
  ReplicaPageHeader,
  ReplicaProgress,
} from "../DesktopPrimitives.jsx";
import { Card } from "../../ui/card.jsx";
import { Badge } from "../../ui/badge.jsx";
import { cn } from "../../../lib/utils.js";

const POOL_THEMES = {
  blue: {
    icon: Sparkles,
    badge: "bg-accent-blue-surface border-accent-blue-border text-accent-blue",
  },
  purple: {
    icon: Zap,
    badge:
      "bg-accent-purple-surface border-accent-purple-border text-accent-purple",
  },
  green: {
    icon: Layers,
    badge:
      "bg-presence-active-surface border-presence-active-border text-presence-active",
  },
};

function getQuotaIndicatorColor(pct) {
  if (pct < 20) return "bg-presence-destructive";
  if (pct < 50) return "bg-presence-warning";
  return "bg-presence-active";
}

function getQuotaTextColor(pct) {
  if (pct < 20) return "text-presence-destructive";
  if (pct < 50) return "text-presence-warning";
  return "text-presence-active";
}

export function UsageView() {
  const { account, pools, models } = SHOWCASE_USAGE;

  return (
    <div data-testid="desktop-page-usage" className="space-y-3.5">
      <ReplicaPageHeader
        icon={Gauge}
        iconColor="text-google-blue"
        title="Usage & Quota"
        badge={
          <Badge variant="success" className="text-[10px] px-2 py-0">
            Live
          </Badge>
        }
        description="Live account tier, credit pools, and per-model quota limits from your local Antigravity Language Server."
        actions={
          <button
            type="button"
            tabIndex={-1}
            aria-disabled="true"
            className="pointer-events-none inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-accent-blue-border/90 bg-white text-accent-blue text-[11px] font-medium shadow-2xs"
          >
            <RefreshCw className="h-3 w-3" />
            <span>Refresh</span>
          </button>
        }
      />

      {/* Account & Plan Summary */}
      <Card accent="none" className="p-3.5 border border-border-subtle bg-card shadow-2xs">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-accent-blue-surface border border-accent-blue-border flex items-center justify-center shrink-0">
              <UserCheck className="h-5 w-5 text-accent-blue" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-sm font-bold text-text-main">
                  {account.name}
                </span>
                <Badge className="text-[10px] px-2 py-0">{account.tierName}</Badge>
                {account.pro && (
                  <Badge variant="secondary" className="text-[10px] px-2 py-0">
                    Pro
                  </Badge>
                )}
              </div>
              <p className="text-[11px] text-text-muted truncate">
                {account.email}
              </p>
            </div>
          </div>

          <div className="text-right text-[10.5px] text-text-muted shrink-0 space-y-0.5">
            <div>
              Plan: <strong className="text-text-main">{account.planName}</strong>
            </div>
            <div className="font-mono">Cycle: {account.cycle}</div>
          </div>
        </div>
      </Card>

      {/* Credit Pools */}
      <div className="grid grid-cols-3 gap-3">
        {pools.map((pool) => {
          const theme = POOL_THEMES[pool.tone] || POOL_THEMES.blue;
          const Icon = theme.icon;
          return (
            <Card
              key={pool.id}
              accent="none"
              className="p-3.5 border border-border-subtle bg-card shadow-2xs space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className={cn(
                      "w-7 h-7 rounded-lg flex items-center justify-center border shrink-0",
                      theme.badge,
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                  <span className="text-xs font-semibold text-text-main truncate">
                    {pool.title}
                  </span>
                </div>
                <span
                  className={cn(
                    "font-bold text-xs shrink-0",
                    getQuotaTextColor(pool.pct),
                  )}
                >
                  {pool.pct}% left
                </span>
              </div>

              <div className="flex items-baseline justify-between text-[10px] text-text-muted">
                <span>
                  Available:{" "}
                  <strong className="text-text-main font-mono">
                    {pool.available}
                  </strong>
                </span>
                <span>
                  Used:{" "}
                  <strong className="text-text-main font-mono">
                    {pool.used}
                  </strong>{" "}
                  / {pool.total}
                </span>
              </div>

              <ReplicaProgress
                value={pool.pct}
                indicatorClassName={getQuotaIndicatorColor(pool.pct)}
              />
            </Card>
          );
        })}
      </div>

      {/* Per-Model Quotas */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-text-main">
              Model Quotas ({models.length})
            </h4>
            <p className="text-[10.5px] text-text-muted">
              Remaining per-model capacity and next reset window reported by the
              Language Server.
            </p>
          </div>

          <div className="flex items-center gap-1.5 pointer-events-none select-none">
            {["All", "Anthropic", "Google"].map((prov, idx) => (
              <span
                key={prov}
                className={cn(
                  "px-2 py-0.5 rounded-lg text-[10.5px] font-medium border",
                  idx === 0
                    ? "bg-accent-blue text-white border-accent-blue"
                    : "bg-card text-text-muted border-border-subtle",
                )}
              >
                {prov}
              </span>
            ))}
            <div className="relative flex items-center h-6.5 px-2 rounded-lg border border-border-subtle bg-card text-[10.5px] text-text-muted w-32">
              <Search className="h-3 w-3 mr-1.5 shrink-0" />
              <span className="truncate">Filter models...</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {models.map((model) => (
            <Card
              key={model.id}
              accent="none"
              className="p-3 border border-border-subtle bg-card shadow-2xs space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                  <span className="font-semibold text-xs text-text-main truncate">
                    {model.label}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-full border border-border-subtle text-[9.5px] text-text-muted">
                    {model.provider}
                  </span>
                  <Badge
                    variant={
                      model.badgeTone === "green"
                        ? "success"
                        : model.badgeTone === "purple"
                          ? "secondary"
                          : "default"
                    }
                    className="text-[9.5px] px-1.5 py-0"
                  >
                    {model.badge}
                  </Badge>
                </div>

                <div className="text-right shrink-0">
                  <div className="inline-flex items-center gap-1">
                    <span
                      className={cn(
                        "text-xs font-bold font-mono",
                        getQuotaTextColor(model.pct),
                      )}
                    >
                      {model.pct}%
                    </span>
                    <Info className="h-2.5 w-2.5 text-text-muted/70" />
                  </div>
                  <div className="text-[9.5px] font-mono text-text-muted">
                    {model.multiplier}
                  </div>
                </div>
              </div>

              <ReplicaProgress
                value={model.pct}
                indicatorClassName={getQuotaIndicatorColor(model.pct)}
              />

              <div className="flex items-center justify-between text-[10px] text-text-muted">
                <div className="flex items-center gap-2">
                  {model.supportsImages && (
                    <span className="inline-flex items-center gap-1">
                      <ImageIcon className="h-2.5 w-2.5" /> Images
                    </span>
                  )}
                  {model.supportsThinking && (
                    <span className="inline-flex items-center gap-1">
                      <Brain className="h-2.5 w-2.5" /> Thinking
                    </span>
                  )}
                </div>
                <span className="font-mono">{model.reset}</span>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
