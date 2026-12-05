import * as React from "react";
import { cn } from "../../lib/utils.js";

const HERO_TOP_AURORA_PRIMARY_STYLE = {
  backgroundImage:
    "linear-gradient(100deg, rgba(66,133,244,0.48) 0%, rgba(56,189,248,0.38) 25%, rgba(132,48,206,0.4) 52%, rgba(26,115,232,0.46) 78%, rgba(52,168,83,0.34) 100%)",
  backgroundSize: "140% 140%",
};

const HERO_TOP_AURORA_SECONDARY_STYLE = {
  backgroundImage:
    "linear-gradient(105deg, rgba(132,48,206,0.44) 0%, rgba(52,168,83,0.36) 28%, rgba(56,189,248,0.4) 56%, rgba(66,133,244,0.48) 82%, rgba(132,48,206,0.38) 100%)",
  backgroundSize: "140% 140%",
};

const VARIANT_STYLES = {
  hero: {
    opacity: "opacity-45",
    mask: "[mask-image:radial-gradient(ellipse_90%_85%_at_50%_30%,black_25%,transparent_80%)]",
    bgStyle: {
      backgroundImage:
        "repeating-linear-gradient(105deg, rgba(66,133,244,0.22) 8%, rgba(132,48,206,0.16) 16%, rgba(52,168,83,0.12) 24%, rgba(26,115,232,0.2) 32%)",
      backgroundSize: "180% 180%",
    },
  },
  subtle: {
    opacity: "opacity-30",
    mask: "[mask-image:radial-gradient(ellipse_85%_75%_at_50%_50%,black_20%,transparent_78%)]",
    bgStyle: {
      backgroundImage:
        "repeating-linear-gradient(105deg, rgba(66,133,244,0.18) 10%, rgba(194,212,240,0.22) 18%, rgba(132,48,206,0.12) 26%, rgba(66,133,244,0.16) 34%)",
      backgroundSize: "180% 180%",
    },
  },
  accent: {
    opacity: "opacity-35",
    mask: "[mask-image:radial-gradient(ellipse_85%_80%_at_60%_50%,black_20%,transparent_78%)]",
    bgStyle: {
      backgroundImage:
        "repeating-linear-gradient(100deg, rgba(132,48,206,0.15) 8%, rgba(66,133,244,0.18) 18%, rgba(52,168,83,0.12) 28%, rgba(26,115,232,0.16) 36%)",
      backgroundSize: "180% 180%",
    },
  },
  cta: {
    opacity: "opacity-40",
    mask: "[mask-image:radial-gradient(ellipse_85%_85%_at_50%_50%,black_25%,transparent_80%)]",
    bgStyle: {
      backgroundImage:
        "repeating-linear-gradient(105deg, rgba(26,115,232,0.2) 10%, rgba(52,168,83,0.14) 20%, rgba(132,48,206,0.14) 30%, rgba(66,133,244,0.18) 38%)",
      backgroundSize: "180% 180%",
    },
  },
};

export const HeroTopAurora = React.memo(function HeroTopAurora({
  active = true,
  className,
}) {
  return (
    <div
      data-testid="hero-top-aurora"
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute top-0 inset-x-0 h-[14%] min-h-[96px] max-h-[150px] z-[1] overflow-hidden",
        "[mask-image:linear-gradient(to_bottom,black_18%,rgba(0,0,0,0.62)_52%,transparent_100%)]",
        className,
      )}
    >
      <div
        className={cn(
          "absolute -inset-x-[30%] -top-[35%] -bottom-[10%] blur-[30px] opacity-85 will-change-transform animate-hero-aurora-flow",
          !active && "animation-paused",
        )}
        style={HERO_TOP_AURORA_PRIMARY_STYLE}
      />
      <div
        className={cn(
          "absolute -inset-x-[30%] -top-[35%] -bottom-[10%] blur-[30px] will-change-transform animate-hero-aurora-shift",
          !active && "animation-paused",
        )}
        style={HERO_TOP_AURORA_SECONDARY_STYLE}
      />
    </div>
  );
});

/**
 * Aceternity UI-inspired AuroraBackground adapted to Antigravity Toolbox's
 * light-first Google Workspace palette with feathered radial masks and GPU-only drift.
 */
export const AuroraBackground = React.memo(function AuroraBackground({
  variant = "subtle",
  active = true,
  className,
}) {
  const style = VARIANT_STYLES[variant] || VARIANT_STYLES.subtle;

  return (
    <div
      data-testid="aurora-background"
      data-variant={variant}
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden",
        style.mask,
        className,
      )}
    >
      <div
        className={cn(
          "absolute -inset-x-[12%] -inset-y-[18%] blur-[48px] animate-aurora-drift",
          style.opacity,
          !active && "animation-paused",
        )}
        style={style.bgStyle}
      />
    </div>
  );
});
