import { cva } from "class-variance-authority";
import { cn } from "../../lib/utils.js";

export const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors select-none",
  {
    variants: {
      variant: {
        default:
          "bg-accent-blue-surface text-accent-blue border border-accent-blue-border",
        secondary:
          "bg-accent-purple-surface/80 text-accent-purple border border-accent-purple-border",
        outline:
          "border border-accent-blue-border text-accent-blue bg-accent-blue-surface/35",
        success:
          "bg-presence-active-surface text-presence-active border border-presence-active-border",
        warning:
          "bg-presence-warning-surface text-presence-warning border border-presence-warning-border",
        destructive:
          "bg-presence-destructive-surface text-presence-destructive border border-presence-destructive-border",
        purple:
          "bg-accent-purple-surface text-accent-purple border border-accent-purple-border",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export function Badge({ className, variant, ...props }) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
