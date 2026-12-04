import * as React from "react";
import { cn } from "../../lib/utils.js";
import { usePointerSheen } from "../../lib/spotlight.js";

const SPOTLIGHT_ACCENTS = {
  blue: {
    card: "border-accent-blue-border/90 border-t-2 border-t-google-blue bg-gradient-to-br from-white/80 via-white/75 to-accent-blue-surface/40 backdrop-blur-md hover:border-google-blue/65 hover:shadow-[0_10px_28px_-8px_rgba(66,133,244,0.22)]",
    glow: "rgba(26, 115, 232, 0.10)",
  },
  purple: {
    card: "border-accent-purple-border/90 border-t-2 border-t-accent-purple bg-gradient-to-br from-white/80 via-white/75 to-accent-purple-surface/40 backdrop-blur-md hover:border-accent-purple/65 hover:shadow-[0_10px_28px_-8px_rgba(132,48,206,0.22)]",
    glow: "rgba(132, 48, 206, 0.10)",
  },
  green: {
    card: "border-presence-active-border/95 border-t-2 border-t-google-green bg-gradient-to-br from-white/80 via-white/75 to-presence-active-surface/45 backdrop-blur-md hover:border-google-green/65 hover:shadow-[0_10px_28px_-8px_rgba(52,168,83,0.20)]",
    glow: "rgba(52, 168, 83, 0.11)",
  },
  amber: {
    card: "border-presence-warning-border/95 border-t-2 border-t-google-yellow bg-gradient-to-br from-white/80 via-white/75 to-presence-warning-surface/45 backdrop-blur-md hover:border-google-yellow/75 hover:shadow-[0_10px_28px_-8px_rgba(251,188,5,0.22)]",
    glow: "rgba(251, 188, 5, 0.14)",
  },
  red: {
    card: "border-presence-destructive-border/95 border-t-2 border-t-google-red bg-gradient-to-br from-white/80 via-white/75 to-presence-destructive-surface/40 backdrop-blur-md hover:border-google-red/65 hover:shadow-[0_10px_28px_-8px_rgba(234,67,53,0.20)]",
    glow: "rgba(234, 67, 53, 0.10)",
  },
};

/**
 * ReactBits SpotlightCard merged with the EntityCard accent contract.
 */
export const SpotlightCard = React.memo(
  React.forwardRef(function SpotlightCard(
    { accent = "blue", className, children, onClick, ...props },
    ref,
  ) {
    const theme = SPOTLIGHT_ACCENTS[accent] || SPOTLIGHT_ACCENTS.blue;
    const overlayRef = React.useRef(null);
    const { updateSheen, clearSheen } = usePointerSheen(
      overlayRef,
      theme.glow,
      320,
    );

    const handleKeyDown = React.useCallback(
      (e) => {
        if (
          onClick &&
          e.target === e.currentTarget &&
          (e.key === "Enter" || e.key === " ")
        ) {
          e.preventDefault();
          onClick(e);
        }
      },
      [onClick],
    );

    return (
      <div
        ref={ref}
        onClick={onClick}
        onMouseMove={updateSheen}
        onMouseLeave={clearSheen}
        role={onClick ? "button" : undefined}
        tabIndex={onClick ? 0 : undefined}
        onKeyDown={onClick ? handleKeyDown : undefined}
        className={cn(
          "relative overflow-hidden rounded-xl border p-5 transition-all duration-200 shadow-2xs",
          onClick &&
            "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue/40",
          theme.card,
          className,
        )}
        {...props}
      >
        <div
          ref={overlayRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300"
        />
        <div className="relative z-10 h-full flex flex-col">{children}</div>
      </div>
    );
  }),
);
