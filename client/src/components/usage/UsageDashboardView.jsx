import * as React from "react";
import {
  UserCheck,
  Zap,
  Sparkles,
  Clock,
  Search,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Layers,
  Image as ImageIcon,
  Brain,
  ShieldCheck,
  Info,
} from "lucide-react";
import { Card } from "../ui/card.jsx";
import { Badge } from "../ui/badge.jsx";
import { Progress } from "../ui/progress.jsx";
import { Input } from "../ui/input.jsx";
import {
  Tooltip,
  TooltipProvider,
  TooltipTrigger,
  TooltipContent,
} from "../ui/tooltip.jsx";
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "../ui/accordion.jsx";
import { cn } from "../../lib/utils.js";

function formatDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatResetCountdown(iso) {
  if (!iso) return null;
  const target = new Date(iso).getTime();
  if (Number.isNaN(target)) return null;
  const diffMs = target - Date.now();
  if (diffMs <= 0) return "Resetting soon";
  const totalMins = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return `Resets in ${days}d ${remHours}h`;
  }
  if (hours > 0) return `Resets in ${hours}h ${mins}m`;
  return `Resets in ${mins}m`;
}

function getQuotaIndicatorColor(percent) {
  if (percent === null || percent === undefined) return "bg-accent-blue";
  if (percent < 20) return "bg-presence-destructive";
  if (percent < 50) return "bg-presence-warning";
  return "bg-presence-active";
}

function getQuotaTextColor(percent) {
  if (percent === null || percent === undefined) return "text-text-main";
  if (percent < 20) return "text-presence-destructive";
  if (percent < 50) return "text-presence-warning";
  return "text-presence-active";
}

const FEATURE_DESCRIPTIONS = Object.freeze({
  hasAutocompleteFastMode:
    "Enables low-latency autocomplete completions on supported plan tiers.",
  allowStickyPremiumModels:
    "Keeps your selected premium model pinned across new conversations.",
  allowPremiumCommandModels:
    "Allows using premium models for inline editor commands and edits.",
  hasForgeAccess:
    "Grants access to Forge background agent workflows and remote execution.",
  hasTabToJump:
    "Enables predictive next-edit cursor jumping when tabbing through files.",
  disableCodeSnippetTelemetry:
    "Disables sending code snippet telemetry from the Language Server.",
});

function MetricInfoButton({ label, description }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`About ${label}`}
          className="inline-flex items-center justify-center h-4 w-4 rounded-full text-text-muted/80 hover:text-accent-blue hover:bg-accent-blue-surface/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue/40 transition-colors cursor-help shrink-0"
        >
          <Info className="h-3 w-3" />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs leading-relaxed font-normal">
        {description}
      </TooltipContent>
    </Tooltip>
  );
}

function CreditPoolCard({
  title,
  description,
  pool,
  icon: Icon,
  accentClass,
}) {
  const hasData = pool && pool.total !== null;
  const pct = pool?.remainingPercent;

  return (
    <Card className="p-5 border border-border-subtle bg-card shadow-2xs space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={cn(
              "w-9 h-9 rounded-xl flex items-center justify-center border shrink-0",
              accentClass,
            )}
          >
            <Icon className="h-4 w-4" />
          </div>
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-sm font-semibold text-text-main truncate">
              {title}
            </span>
            {description && (
              <MetricInfoButton label={title} description={description} />
            )}
          </div>
        </div>
        {hasData && pct !== null && (
          <span
            className={cn(
              "font-bold text-sm shrink-0",
              getQuotaTextColor(pct),
            )}
          >
            {pct}% left
          </span>
        )}
      </div>

      {hasData ? (
        <>
          <div className="flex items-baseline justify-between text-xs text-text-muted">
            <span>
              Available:{" "}
              <strong className="text-text-main font-mono">
                {pool.available.toLocaleString()}
              </strong>
            </span>
            <span>
              Used:{" "}
              <strong className="text-text-main font-mono">
                {pool.used.toLocaleString()}
              </strong>{" "}
              / {pool.total.toLocaleString()}
            </span>
          </div>
          <Progress
            value={pct ?? 0}
            max={100}
            indicatorClassName={getQuotaIndicatorColor(pct)}
          />
        </>
      ) : (
        <p className="text-xs text-text-muted">
          Not reported for current plan tier.
        </p>
      )}
    </Card>
  );
}

export function UsageDashboardView({
  data,
  isCachedFallback = false,
  fetchedAt,
  sourceIde,
}) {
  const [modelQuery, setModelQuery] = React.useState("");
  const [providerFilter, setProviderFilter] = React.useState("all");

  const account = data?.account || {};
  const plan = data?.plan || {};
  const credits = data?.credits || {};
  const topUp = data?.topUp || {};
  const models = Array.isArray(data?.models) ? data.models : [];

  const providers = React.useMemo(() => {
    const set = new Set();
    for (const m of models) {
      if (m.provider) set.add(m.provider);
    }
    return Array.from(set).sort();
  }, [models]);

  const filteredModels = React.useMemo(() => {
    const q = modelQuery.trim().toLowerCase();
    return models.filter((m) => {
      if (providerFilter !== "all" && m.provider !== providerFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (m.label || "").toLowerCase().includes(q) ||
        (m.modelId || "").toLowerCase().includes(q) ||
        (m.provider || "").toLowerCase().includes(q) ||
        (m.description || "").toLowerCase().includes(q)
      );
    });
  }, [models, modelQuery, providerFilter]);

  const featureEntries = Object.entries(plan.features || {});

  return (
    <TooltipProvider delayDuration={150}>
      <div className="space-y-6">
      {isCachedFallback && (
        <div
          role="status"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-presence-warning-border bg-presence-warning-surface px-4 py-3 text-xs text-presence-warning"
        >
          <div className="flex items-center gap-2 font-medium">
            <Clock className="h-4 w-4 shrink-0" />
            <span>
              Last Cached Snapshot
              {sourceIde ? ` (${sourceIde})` : ""} — showing the most recent
              recorded state because no live instance is currently reachable.
            </span>
          </div>
          {fetchedAt && (
            <span className="font-mono shrink-0">
              Captured: {formatDateTime(fetchedAt)}
            </span>
          )}
        </div>
      )}

      {/* Account & Plan Summary */}
      <Card className="p-5 sm:p-6 border border-border-subtle bg-card shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-accent-blue-surface border border-accent-blue-border flex items-center justify-center shrink-0">
              <UserCheck className="h-6 w-6 text-accent-blue" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-text-main truncate">
                  {account.name || "Antigravity User"}
                </h2>
                {account.tierName && (
                  <Badge className="bg-accent-blue-surface text-accent-blue border border-accent-blue-border">
                    {account.tierName}
                  </Badge>
                )}
                {account.pro && (
                  <Badge className="bg-accent-purple-surface text-accent-purple border border-accent-purple-border">
                    Pro
                  </Badge>
                )}
              </div>
              {account.email && (
                <p className="text-sm text-text-muted truncate">
                  {account.email}
                </p>
              )}
              {account.tierDescription && (
                <p className="text-xs text-text-muted">
                  {account.tierDescription}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:items-end gap-1.5 text-xs text-text-muted">
            {plan.planName && (
              <div>
                Plan:{" "}
                <strong className="text-text-main">{plan.planName}</strong>
                {plan.teamsTier ? ` (${plan.teamsTier})` : ""}
              </div>
            )}
            {(plan.planStart || plan.planEnd) && (
              <div className="font-mono">
                Cycle: {formatDateTime(plan.planStart)} →{" "}
                {formatDateTime(plan.planEnd)}
              </div>
            )}
            {fetchedAt && !isCachedFallback && (
              <div className="font-mono">
                Updated: {formatDateTime(fetchedAt)}
              </div>
            )}
            {account.upgradeSubscriptionUri && (
              <a
                href={account.upgradeSubscriptionUri}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-accent-blue hover:underline font-medium"
              >
                <span>{account.upgradeButtonText || "Manage Plan"}</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        </div>
      </Card>

      {/* Credit Pools */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <CreditPoolCard
          title="Prompt Credits"
          description="Standard credits consumed by direct chat prompts, inline edits, and single-turn completions."
          pool={credits.prompt}
          icon={Sparkles}
          accentClass="bg-accent-blue-surface border-accent-blue-border text-accent-blue"
        />
        <CreditPoolCard
          title="Flow Credits"
          description="Agentic workflow credits consumed by multi-step Cascade tool calls, file edits, and terminal runs."
          pool={credits.flow}
          icon={Zap}
          accentClass="bg-accent-purple-surface border-accent-purple-border text-accent-purple"
        />
        <CreditPoolCard
          title="Flex Credits"
          description="Flexible overage or bonus credit pool used when primary monthly prompt or flow credits are exhausted."
          pool={credits.flex}
          icon={Layers}
          accentClass="bg-presence-active-surface border-presence-active-border text-presence-active"
        />
      </div>

      {/* Top-Up Status (shown when enabled or amounts present) */}
      {(topUp.enabled || topUp.monthlyAmount !== null) && (
        <Card className="p-4 border border-border-subtle bg-card shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 font-medium text-text-main">
            <ShieldCheck className="h-4 w-4 text-accent-blue" />
            <span>Monthly Top-Up</span>
            <MetricInfoButton
              label="Monthly Top-Up"
              description="Configured monthly credit top-up allowance and amount spent in the current billing cycle."
            />
            <Badge variant="outline">
              {topUp.enabled ? "Enabled" : "Disabled"}
            </Badge>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-text-muted font-mono">
            {topUp.monthlyAmount !== null && (
              <span>Limit: {topUp.monthlyAmount}</span>
            )}
            {topUp.spent !== null && <span>Spent: {topUp.spent}</span>}
            {topUp.increment !== null && (
              <span>Increment: {topUp.increment}</span>
            )}
          </div>
        </Card>
      )}

      {/* Per-Model Quotas */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5">
              <h3 className="text-base font-semibold text-text-main">
                Model Quotas ({filteredModels.length})
              </h3>
              <MetricInfoButton
                label="Model Quotas"
                description="Per-model rate-limit capacity remaining (percentage) and when each quota window next resets."
              />
            </div>
            <p className="text-xs text-text-muted">
              Remaining per-model capacity and next reset window reported by
              the Language Server.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {providers.length > 1 && (
              <div className="flex items-center gap-1 flex-wrap">
                <button
                  type="button"
                  onClick={() => setProviderFilter("all")}
                  className={cn(
                    "px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer transition-colors",
                    providerFilter === "all"
                      ? "bg-accent-blue text-white border-accent-blue"
                      : "bg-card text-text-muted border-border-subtle hover:text-text-main",
                  )}
                >
                  All
                </button>
                {providers.map((prov) => (
                  <button
                    key={prov}
                    type="button"
                    onClick={() => setProviderFilter(prov)}
                    className={cn(
                      "px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer transition-colors",
                      providerFilter === prov
                        ? "bg-accent-blue text-white border-accent-blue"
                        : "bg-card text-text-muted border-border-subtle hover:text-text-main",
                    )}
                  >
                    {prov}
                  </button>
                ))}
              </div>
            )}

            <div className="relative w-full sm:w-56">
              <Search className="h-3.5 w-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={modelQuery}
                onChange={(e) => setModelQuery(e.target.value)}
                placeholder="Filter models..."
                className="pl-8 h-8 text-xs"
              />
            </div>
          </div>
        </div>

        {filteredModels.length === 0 ? (
          <Card className="p-6 text-center text-sm text-text-muted border border-border-subtle bg-card">
            {models.length === 0
              ? "No model quota configurations were returned by the Language Server."
              : "No models match your current filter."}
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredModels.map((model) => {
              const pct = model.remainingPercent;
              const countdown = formatResetCountdown(model.resetTime);

              return (
                <Card
                  key={model.id}
                  className={cn(
                    "p-4 sm:p-5 border border-border-subtle bg-card shadow-2xs space-y-3",
                    model.disabled && "opacity-65",
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-text-main truncate">
                          {model.label}
                        </span>
                        <Badge variant="outline" className="text-[11px]">
                          {model.provider}
                        </Badge>
                        {model.isRecommended && (
                          <Badge className="bg-presence-active-surface text-presence-active border border-presence-active-border text-[11px]">
                            Recommended
                          </Badge>
                        )}
                        {model.isPremium && (
                          <Badge className="bg-accent-purple-surface text-accent-purple border border-accent-purple-border text-[11px]">
                            Premium
                          </Badge>
                        )}
                        {model.isBeta && (
                          <Badge className="bg-presence-warning-surface text-presence-warning border border-presence-warning-border text-[11px]">
                            Beta
                          </Badge>
                        )}
                      </div>
                      {model.description && (
                        <p className="text-xs text-text-muted line-clamp-2">
                          {model.description}
                        </p>
                      )}
                    </div>

                    <div className="text-right shrink-0">
                      <div className="inline-flex items-center justify-end gap-1">
                        <span
                          className={cn(
                            "text-sm font-bold font-mono",
                            getQuotaTextColor(pct),
                          )}
                        >
                          {pct !== null ? `${pct}%` : "—"}
                        </span>
                        <MetricInfoButton
                          label={`${model.label} quota`}
                          description="Remaining rate-limit quota fraction for this model in the current reset window."
                        />
                      </div>
                      {model.creditMultiplier !== null && (
                        <div className="flex items-center justify-end gap-1 text-[11px] font-mono text-text-muted">
                          <span>{model.creditMultiplier}x credits</span>
                          <MetricInfoButton
                            label={`${model.label} credit multiplier`}
                            description="Credit cost multiplier applied per request compared to a 1x baseline model."
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {pct !== null && (
                    <Progress
                      value={pct}
                      max={100}
                      indicatorClassName={getQuotaIndicatorColor(pct)}
                    />
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-muted pt-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      {model.supportsImages && (
                        <span className="inline-flex items-center gap-1">
                          <ImageIcon className="h-3 w-3" /> Images
                        </span>
                      )}
                      {model.supportsThinking && (
                        <span className="inline-flex items-center gap-1">
                          <Brain className="h-3 w-3" /> Thinking
                        </span>
                      )}
                      {model.tagTitle && (
                        <Badge variant="outline" className="text-[10px]">
                          {model.tagTitle}
                        </Badge>
                      )}
                    </div>

                    {model.resetTime && (
                      <span
                        className="inline-flex items-center gap-1 font-mono"
                        title={formatDateTime(model.resetTime)}
                      >
                        <span>
                          {countdown || formatDateTime(model.resetTime)}
                        </span>
                        <MetricInfoButton
                          label={`${model.label} reset window`}
                          description={`Quota resets at ${formatDateTime(model.resetTime)}.`}
                        />
                      </span>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Plan Capabilities & Raw Details */}
      <Card className="px-5 py-2 border border-border-subtle bg-card shadow-2xs">
        <Accordion type="single" collapsible>
          <AccordionItem value="capabilities" className="border-b-0">
            <AccordionTrigger className="text-sm font-semibold text-text-main">
              Plan Capabilities &amp; Limits
            </AccordionTrigger>
            <AccordionContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                {plan.maxNumPremiumChatMessages !== null && (
                  <div className="flex items-center justify-between rounded-lg border border-border-subtle px-3 py-2">
                    <span className="inline-flex items-center gap-1.5 text-text-muted">
                      <span>Max Premium Chat Messages</span>
                      <MetricInfoButton
                        label="Max Premium Chat Messages"
                        description="Maximum number of premium-model chat messages included in your plan."
                      />
                    </span>
                    <span className="font-mono font-semibold text-text-main">
                      {plan.maxNumPremiumChatMessages}
                    </span>
                  </div>
                )}
                {plan.maxNumChatInputTokens !== null && (
                  <div className="flex items-center justify-between rounded-lg border border-border-subtle px-3 py-2">
                    <span className="inline-flex items-center gap-1.5 text-text-muted">
                      <span>Max Chat Input Tokens</span>
                      <MetricInfoButton
                        label="Max Chat Input Tokens"
                        description="Maximum context input token limit per chat request on your plan."
                      />
                    </span>
                    <span className="font-mono font-semibold text-text-main">
                      {plan.maxNumChatInputTokens.toLocaleString()}
                    </span>
                  </div>
                )}
                {featureEntries.map(([key, enabled]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between rounded-lg border border-border-subtle px-3 py-2"
                  >
                    <span className="inline-flex items-center gap-1.5 text-text-muted truncate pr-2">
                      <span className="truncate">{key}</span>
                      {FEATURE_DESCRIPTIONS[key] && (
                        <MetricInfoButton
                          label={key}
                          description={FEATURE_DESCRIPTIONS[key]}
                        />
                      )}
                    </span>
                    {enabled ? (
                      <CheckCircle2 className="h-4 w-4 text-presence-active shrink-0" />
                    ) : (
                      <XCircle className="h-4 w-4 text-text-muted shrink-0" />
                    )}
                  </div>
                ))}
              </div>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </Card>
      </div>
    </TooltipProvider>
  );
}
