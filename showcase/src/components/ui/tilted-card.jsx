import * as React from "react";
import { m, useMotionValue, useSpring } from "framer-motion";
import { cn } from "../../lib/utils.js";
import { useSafeReducedMotion } from "../../lib/motion.js";
import { usePointerSheen } from "../../lib/spotlight.js";

const TILT_ACCENTS = {
  blue: {
    border:
      "border-accent-blue-border/90 border-l-4 border-l-google-blue hover:border-google-blue/70",
    glow: "rgba(66, 133, 244, 0.13)",
  },
  red: {
    border:
      "border-presence-destructive-border/90 border-l-4 border-l-google-red hover:border-google-red/70",
    glow: "rgba(234, 67, 53, 0.11)",
  },
  green: {
    border:
      "border-presence-active-border/90 border-l-4 border-l-google-green hover:border-google-green/70",
    glow: "rgba(52, 168, 83, 0.12)",
  },
  amber: {
    border:
      "border-presence-warning-border/95 border-l-4 border-l-google-yellow hover:border-google-yellow/80",
    glow: "rgba(251, 188, 5, 0.15)",
  },
  purple: {
    border:
      "border-accent-purple-border/90 border-l-4 border-l-accent-purple hover:border-accent-purple/70",
    glow: "rgba(132, 48, 206, 0.12)",
  },
};

const SPRING_CONFIG = { stiffness: 260, damping: 24, mass: 0.6 };
const WHILE_HOVER = { y: -2 };

/**
 * ReactBits-inspired 3D TiltedCard styled for Antigravity Toolbox's light frosted
 * Google Workspace surface tokens, forwarding refs for beam targets.
 */
export const TiltedCard = React.memo(
  React.forwardRef(function TiltedCard(
    {
      accent = "blue",
      tiltDegree = 6,
      hoverKey,
      onHoverChange,
      className,
      children,
      ...props
    },
    ref,
  ) {
    const prefersReducedMotion = useSafeReducedMotion();
    const theme = TILT_ACCENTS[accent] || TILT_ACCENTS.blue;

    const rotateX = useMotionValue(0);
    const rotateY = useMotionValue(0);
    const smoothRotateX = useSpring(rotateX, SPRING_CONFIG);
    const smoothRotateY = useSpring(rotateY, SPRING_CONFIG);
    const sheenRef = React.useRef(null);
    const { updateSheen, clearSheen } = usePointerSheen(
      sheenRef,
      theme.glow,
      280,
    );

    const handleMouseMove = React.useCallback(
      (e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        if (!prefersReducedMotion) {
          const px = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
          const py =
            rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;
          rotateX.set((0.5 - py) * (tiltDegree * 2));
          rotateY.set((px - 0.5) * (tiltDegree * 2));
        }
        updateSheen(e, rect);
      },
      [prefersReducedMotion, rotateX, rotateY, tiltDegree, updateSheen],
    );

    const handleMouseEnter = React.useCallback(() => {
      onHoverChange?.(true, hoverKey);
    }, [onHoverChange, hoverKey]);

    const handleMouseLeave = React.useCallback(() => {
      rotateX.set(0);
      rotateY.set(0);
      clearSheen();
      onHoverChange?.(false, hoverKey);
    }, [onHoverChange, hoverKey, rotateX, rotateY, clearSheen]);

    const motionStyle = React.useMemo(
      () =>
        prefersReducedMotion
          ? undefined
          : {
              rotateX: smoothRotateX,
              rotateY: smoothRotateY,
              transformPerspective: 950,
            },
      [prefersReducedMotion, smoothRotateX, smoothRotateY],
    );

    return (
      <m.div
        ref={ref}
        onMouseMove={handleMouseMove}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        style={motionStyle}
        whileHover={prefersReducedMotion ? undefined : WHILE_HOVER}
        className={cn(
          "relative overflow-hidden rounded-xl border bg-white/82 backdrop-blur-md shadow-xs transition-[border-color,box-shadow] duration-200 hover:shadow-[0_12px_28px_-10px_rgba(26,115,232,0.18)]",
          theme.border,
          className,
        )}
        {...props}
      >
        <div
          ref={sheenRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300"
        />
        <div className="relative z-10">{children}</div>
      </m.div>
    );
  }),
);
