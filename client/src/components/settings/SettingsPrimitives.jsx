import * as React from "react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "../ui/card.jsx";
import { Badge } from "../ui/badge.jsx";
import { useToast } from "../ui/toast.jsx";
import { useContextMenu } from "../ui/context-menu.jsx";
import {
  openDirectoryInFileManager,
  openDirectoryInTerminal,
} from "../../api/system.js";
import { cn } from "../../lib/utils.js";
import { Copy, Check, FolderOpen, Terminal } from "lucide-react";

const SECTION_ACCENT_MAP = {
  "accent-blue": {
    accent: "blue",
    headerBg:
      "border-b border-accent-blue-border/60 bg-gradient-to-r from-accent-blue-surface/40 via-white/60 to-transparent mb-4",
    divider: "divide-accent-blue-border/45",
  },
  "accent-purple": {
    accent: "purple",
    headerBg:
      "border-b border-accent-purple-border/60 bg-gradient-to-r from-accent-purple-surface/40 via-white/60 to-transparent mb-4",
    divider: "divide-accent-purple-border/45",
  },
  "presence-active": {
    accent: "green",
    headerBg:
      "border-b border-presence-active-border/65 bg-gradient-to-r from-presence-active-surface/45 via-white/60 to-transparent mb-4",
    divider: "divide-presence-active-border/50",
  },
  "presence-warning": {
    accent: "amber",
    headerBg:
      "border-b border-presence-warning-border/75 bg-gradient-to-r from-presence-warning-surface/50 via-white/60 to-transparent mb-4",
    divider: "divide-presence-warning-border/55",
  },
  "presence-destructive": {
    accent: "red",
    headerBg:
      "border-b border-presence-destructive-border/65 bg-gradient-to-r from-presence-destructive-surface/45 via-white/60 to-transparent mb-4",
    divider: "divide-presence-destructive-border/50",
  },
};

/**
 * Standardized Settings Section Container.
 * Provides a consistent card header with themed icon badge, title, description, and optional right badge/action.
 */
export function SettingsSection({
  icon: Icon,
  iconColor = "accent-blue",
  title,
  description,
  badge,
  badgeVariant = "default",
  headerAction,
  children,
  className,
}) {
  const sectionTheme =
    SECTION_ACCENT_MAP[iconColor] || SECTION_ACCENT_MAP["accent-blue"];

  return (
    <Card
      accent={sectionTheme.accent}
      className={cn("shadow-xs overflow-hidden", className)}
    >
      <CardHeader className={cn("pb-4", sectionTheme.headerBg)}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {Icon && (
              <div
                className={cn(
                  "p-2 rounded-lg border shrink-0",
                  iconColor === "accent-blue" &&
                    "bg-accent-blue-surface border-accent-blue-border text-accent-blue",
                  iconColor === "accent-purple" &&
                    "bg-accent-purple-surface border-accent-purple-border text-accent-purple",
                  iconColor === "presence-active" &&
                    "bg-presence-active-surface border-presence-active-border text-presence-active",
                  iconColor === "presence-warning" &&
                    "bg-presence-warning-surface border-presence-warning-border text-presence-warning",
                  iconColor === "presence-destructive" &&
                    "bg-presence-destructive-surface border-presence-destructive-border text-presence-destructive",
                )}
              >
                <Icon className="h-5 w-5" />
              </div>
            )}
            <div>
              <CardTitle className="text-base text-text-main">
                {title}
              </CardTitle>
              {description && (
                <CardDescription className="text-xs text-text-muted mt-0.5">
                  {description}
                </CardDescription>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
            {badge && (
              <Badge variant={badgeVariant} className="text-xs font-mono">
                {badge}
              </Badge>
            )}
            {headerAction}
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-0">{children}</CardContent>
    </Card>
  );
}

/**
 * Standardized Settings Row.
 * Replaces nested wrapper boxes with a sleek, divider-separated horizontal layout.
 */
export function SettingsRow({
  icon: Icon,
  label,
  description,
  children,
  alignTop = false,
  className,
}) {
  return (
    <div
      className={cn(
        "py-3.5 flex flex-col sm:flex-row justify-between gap-3 text-xs first:pt-1 last:pb-1 border-b border-border-subtle/50 last:border-b-0",
        alignTop ? "sm:items-start" : "sm:items-center",
        className,
      )}
    >
      <div className="space-y-0.5 pr-2 min-w-0 flex-1">
        <label className="text-xs font-semibold text-text-main flex items-center gap-1.5">
          {Icon && <Icon className="h-3.5 w-3.5 text-accent-blue shrink-0" />}
          <span>{label}</span>
        </label>
        {description && (
          <p className="text-[11px] text-text-muted leading-relaxed">
            {description}
          </p>
        )}
      </div>

      {children && (
        <div className="shrink-0 self-start sm:self-auto">{children}</div>
      )}
    </div>
  );
}

/**
 * Standardized Filesystem Path Row.
 * Text-first path display with optional status badge and an integrated one-click copy button.
 */
export function SettingsPathRow({
  label,
  path: filePath,
  status,
  statusVariant = "success",
  showCopy = true,
  className,
}) {
  const [copied, setCopied] = React.useState(false);
  const { showSuccess, showError } = useToast();
  const { openContextMenu } = useContextMenu();

  const handleCopy = async () => {
    if (!filePath) return;
    try {
      await navigator.clipboard.writeText(filePath);
      setCopied(true);
      showSuccess("Path Copied", "Directory path copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showError("Clipboard Error", "Could not copy path to clipboard");
    }
  };

  const handleOpenFolder = async () => {
    if (!filePath) return;
    try {
      await openDirectoryInFileManager(filePath);
      showSuccess("File Manager Launched", filePath);
    } catch (err) {
      showError("Launch Failed", err?.message || "Could not open directory");
    }
  };

  const handleOpenTerminal = async () => {
    if (!filePath) return;
    try {
      await openDirectoryInTerminal(filePath);
      showSuccess("Terminal Launched", filePath);
    } catch (err) {
      showError("Launch Failed", err?.message || "Could not launch terminal");
    }
  };

  return (
    <div
      onContextMenu={(e) => {
        if (!filePath) return;
        openContextMenu(
          e,
          [
            {
              id: "path-copy",
              label: "Copy Path",
              icon: Copy,
              variant: "accent",
              onSelect: handleCopy,
            },
            {
              id: "path-open-fm",
              label: "Open in File Manager",
              icon: FolderOpen,
              onSelect: handleOpenFolder,
            },
            {
              id: "path-open-term",
              label: "Open in Terminal",
              icon: Terminal,
              onSelect: handleOpenTerminal,
            },
          ],
          { label: label ? `${label} menu` : "Path menu" },
        );
      }}
      className={cn(
        "flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2.5 border-b border-border-subtle/50 last:border-b-0 text-xs first:pt-1 last:pb-1",
        className,
      )}
    >
      <div className="min-w-0 pr-2 flex-1">
        {label && (
          <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider block mb-0.5">
            {label}
          </span>
        )}
        <span className="font-mono text-[11px] text-text-main select-all truncate block">
          {filePath || "N/A"}
        </span>
      </div>

      <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
        {status && (
          <Badge variant={statusVariant} className="text-[10px] shrink-0">
            {status}
          </Badge>
        )}

        {showCopy && (
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 text-[11px] text-accent-blue hover:text-accent-blue-hover cursor-pointer transition-colors font-medium p-1"
            title="Copy path to clipboard"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-presence-active" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span className="sr-only sm:not-sr-only text-[11px]">
              {copied ? "Copied" : "Copy"}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Standardized Stats Metric Strip Container.
 */
export function SettingsStatGroup({ children, className }) {
  return (
    <div
      className={cn(
        "grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border-subtle/50 py-2 border-b border-border-subtle/50 mb-3",
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * Individual Stat Cell inside SettingsStatGroup.
 */
export function SettingsStat({
  label,
  value,
  subtext,
  indicatorIcon: IndicatorIcon,
  className,
}) {
  return (
    <div className={cn("p-2.5 sm:px-4 sm:py-2 space-y-0.5", className)}>
      <span className="text-[11px] text-text-muted font-medium block">
        {label}
      </span>
      <div className="flex items-baseline gap-2">
        <span className="text-xl font-bold text-text-main block">{value}</span>
        {IndicatorIcon && (
          <IndicatorIcon className="h-4 w-4 text-presence-active shrink-0 self-center" />
        )}
      </div>
      {subtext && (
        <span className="text-[10px] text-text-muted block">{subtext}</span>
      )}
    </div>
  );
}

/**
 * Standardized Maintenance / Operation Action Row.
 * Replaces bulky separate action cards with a sleek, divider-separated action row.
 */
export function SettingsActionRow({
  icon: Icon,
  iconColor = "accent-blue",
  title,
  description,
  badge,
  badgeVariant = "default",
  actionButton,
  className,
}) {
  return (
    <div
      className={cn(
        "py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs first:pt-1 last:pb-1 border-b border-border-subtle/50 last:border-b-0",
        className,
      )}
    >
      <div className="flex items-start gap-2.5 min-w-0 pr-2 flex-1">
        {Icon && (
          <div
            className={cn(
              "p-1.5 rounded-lg border shrink-0 mt-0.5",
              iconColor === "accent-blue" &&
                "bg-accent-blue-surface border-accent-blue-border text-accent-blue",
              iconColor === "accent-purple" &&
                "bg-accent-purple-surface border-accent-purple-border text-accent-purple",
              iconColor === "presence-active" &&
                "bg-presence-active-surface border-presence-active-border text-presence-active",
              iconColor === "presence-destructive" &&
                "bg-presence-destructive-surface border-presence-destructive-border text-presence-destructive",
            )}
          >
            <Icon className="h-4 w-4" />
          </div>
        )}
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2">
            <h4 className="text-xs font-bold text-text-main truncate">
              {title}
            </h4>
            {badge && (
              <Badge variant={badgeVariant} className="text-[10px]">
                {badge}
              </Badge>
            )}
          </div>
          {description && (
            <p className="text-[11px] text-text-muted leading-relaxed">
              {description}
            </p>
          )}
        </div>
      </div>

      <div className="shrink-0 self-start sm:self-auto">{actionButton}</div>
    </div>
  );
}
