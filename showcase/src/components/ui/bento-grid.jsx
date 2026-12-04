import * as React from "react";
import { ArrowUpRight } from "lucide-react";
import { cn } from "../../lib/utils.js";
import { SpotlightCard } from "./spotlight-card.jsx";

/**
 * Capability bento card adapted for the Antigravity Toolbox light surface system.
 */
export const BentoGridItem = React.memo(function BentoGridItem({
  className,
  title,
  description,
  header,
  icon: Icon,
  iconClassName,
  accent = "blue",
  onClick,
  overlay,
}) {
  return (
    <SpotlightCard
      accent={accent}
      onClick={onClick}
      className={cn(
        "group flex flex-col justify-between gap-5 p-6 sm:p-7",
        className,
      )}
    >
      {overlay}
      {header && (
        <div className="w-full rounded-xl bg-white/55 border border-border-subtle/75 p-4 overflow-hidden">
          {header}
        </div>
      )}

      <div className="flex flex-col gap-2 mt-auto">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {Icon && (
              <div
                className={cn(
                  "w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border transition-transform duration-200 group-hover:scale-105",
                  iconClassName ||
                    "bg-accent-blue-surface text-accent-blue border-accent-blue-border",
                )}
              >
                <Icon className="h-4 w-4" />
              </div>
            )}
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-text-main group-hover:text-accent-blue transition-colors truncate">
              {title}
            </h3>
          </div>

          {onClick && (
            <span className="w-7 h-7 rounded-full bg-surface-hover border border-border-subtle flex items-center justify-center text-text-muted group-hover:text-accent-blue group-hover:border-accent-blue-border transition-colors shrink-0">
              <ArrowUpRight className="h-3.5 w-3.5" />
            </span>
          )}
        </div>

        <p className="text-sm text-text-muted leading-relaxed">
          {description}
        </p>
      </div>
    </SpotlightCard>
  );
});
