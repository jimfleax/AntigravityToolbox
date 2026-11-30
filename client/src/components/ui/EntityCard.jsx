import * as React from "react";
import { Card } from "./card.jsx";
import { cn } from "../../lib/utils.js";

const ENTITY_ACCENT_THEMES = {
  blue: {
    card: "border-accent-blue-border/90 border-t-2 border-t-google-blue bg-gradient-to-br from-white via-white to-accent-blue-surface/40 hover:border-google-blue/65 hover:shadow-[0_6px_20px_-6px_rgba(66,133,244,0.25)]",
    selected:
      "border-google-blue ring-1 ring-google-blue/35 bg-gradient-to-br from-accent-blue-surface/45 via-white to-accent-blue-surface/60",
    ring: "focus-visible:ring-google-blue/40",
    footer: "border-t-accent-blue-border/55",
    titleHover: "group-hover:text-accent-blue",
  },
  purple: {
    card: "border-accent-purple-border/90 border-t-2 border-t-accent-purple bg-gradient-to-br from-white via-white to-accent-purple-surface/40 hover:border-accent-purple/65 hover:shadow-[0_6px_20px_-6px_rgba(132,48,206,0.25)]",
    selected:
      "border-accent-purple ring-1 ring-accent-purple/35 bg-gradient-to-br from-accent-purple-surface/45 via-white to-accent-purple-surface/60",
    ring: "focus-visible:ring-accent-purple/40",
    footer: "border-t-accent-purple-border/55",
    titleHover: "group-hover:text-accent-purple",
  },
  green: {
    card: "border-presence-active-border/95 border-t-2 border-t-google-green bg-gradient-to-br from-white via-white to-presence-active-surface/45 hover:border-google-green/65 hover:shadow-[0_6px_20px_-6px_rgba(52,168,83,0.24)]",
    selected:
      "border-google-green ring-1 ring-google-green/35 bg-gradient-to-br from-presence-active-surface/45 via-white to-presence-active-surface/65",
    ring: "focus-visible:ring-google-green/40",
    footer: "border-t-presence-active-border/60",
    titleHover: "group-hover:text-presence-active",
  },
  amber: {
    card: "border-presence-warning-border/95 border-t-2 border-t-google-yellow bg-gradient-to-br from-white via-white to-presence-warning-surface/45 hover:border-google-yellow/75 hover:shadow-[0_6px_20px_-6px_rgba(251,188,5,0.24)]",
    selected:
      "border-google-yellow ring-1 ring-google-yellow/45 bg-gradient-to-br from-presence-warning-surface/45 via-white to-presence-warning-surface/65",
    ring: "focus-visible:ring-google-yellow/50",
    footer: "border-t-presence-warning-border/60",
    titleHover: "group-hover:text-presence-warning",
  },
  red: {
    card: "border-presence-destructive-border/95 border-t-2 border-t-google-red bg-gradient-to-br from-white via-white to-presence-destructive-surface/40 hover:border-google-red/65 hover:shadow-[0_6px_20px_-6px_rgba(234,67,53,0.24)]",
    selected:
      "border-google-red ring-1 ring-google-red/35 bg-gradient-to-br from-presence-destructive-surface/45 via-white to-presence-destructive-surface/60",
    ring: "focus-visible:ring-google-red/40",
    footer: "border-t-presence-destructive-border/55",
    titleHover: "group-hover:text-presence-destructive",
  },
};

/**
 * Standardized EntityCard primitive unifying ArtifactCard, ProjectCard, and SkillCard.
 * Provides compact, sleek geometry, accented color themes, selection states, icon headers, and hairline footers.
 */
export const EntityCard = React.memo(function EntityCard({
  isSelected = false,
  accent = "blue",
  onClick,
  onKeyDown,
  className,
  children,
  ...props
}) {
  const theme = ENTITY_ACCENT_THEMES[accent] || ENTITY_ACCENT_THEMES.blue;

  const handleKeyDown = (e) => {
    if (onKeyDown) onKeyDown(e);
    if (
      onClick &&
      !e.defaultPrevented &&
      e.target === e.currentTarget &&
      (e.key === "Enter" || e.key === " ")
    ) {
      e.preventDefault();
      onClick(e);
    }
  };

  return (
    <Card
      accent="none"
      onClick={onClick}
      onKeyDown={handleKeyDown}
      tabIndex={onClick ? 0 : undefined}
      role={onClick ? "button" : undefined}
      className={cn(
        "p-3.5 transition-all duration-200 group border flex flex-col justify-between gap-2 h-full select-none shadow-2xs",
        onClick &&
          cn(
            "cursor-pointer focus-visible:outline-none focus-visible:ring-2",
            theme.ring,
          ),
        theme.card,
        isSelected && theme.selected,
        className,
      )}
      {...props}
    >
      {children}
    </Card>
  );
});

EntityCard.Header = function EntityCardHeader({
  icon: Icon,
  iconClassName,
  title,
  titleHoverClassName = "group-hover:text-accent-blue",
  subtitle,
  badges,
  children,
  className,
}) {
  return (
    <div className={cn("flex items-start justify-between gap-2.5", className)}>
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        {Icon && (
          <div
            className={cn(
              "w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border transition-transform duration-200 group-hover:scale-105",
              iconClassName ||
                "bg-accent-blue-surface text-accent-blue border-accent-blue-border",
            )}
          >
            <Icon className="h-4 w-4" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h3
            className={cn(
              "text-[13px] font-semibold leading-snug text-text-main transition-colors truncate",
              titleHoverClassName,
            )}
            title={title}
          >
            {title}
          </h3>
          {subtitle &&
            (typeof subtitle === "string" ? (
              <p
                className="text-[11px] text-text-muted font-mono truncate mt-0.5"
                title={subtitle}
              >
                {subtitle}
              </p>
            ) : (
              <div className="mt-0.5 min-w-0">{subtitle}</div>
            ))}
        </div>
      </div>
      {badges && (
        <div className="flex items-center gap-1 shrink-0">{badges}</div>
      )}
      {children}
    </div>
  );
};

EntityCard.Body = function EntityCardBody({ children, className }) {
  return (
    <div
      className={cn(
        "text-xs text-text-muted leading-relaxed line-clamp-2",
        className,
      )}
    >
      {children}
    </div>
  );
};

EntityCard.Footer = function EntityCardFooter({
  metaItems = [],
  actions,
  className,
}) {
  return (
    <div
      className={cn(
        "pt-2 border-t border-accent-blue-border/45 flex items-center justify-between gap-2 text-[11px] text-text-muted mt-auto",
        className,
      )}
    >
      <div className="flex items-center gap-1.5 font-mono min-w-0 flex-1 overflow-hidden">
        {metaItems.map((item, idx) => (
          <React.Fragment key={idx}>
            {idx > 0 && <span className="text-border-subtle shrink-0">•</span>}
            <span className="inline-flex items-center gap-1 min-w-0 truncate">
              {item}
            </span>
          </React.Fragment>
        ))}
      </div>
      {actions && (
        <div className="flex items-center gap-1 shrink-0">{actions}</div>
      )}
    </div>
  );
};

export default EntityCard;
