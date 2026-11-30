import * as React from "react";
import { cn } from "../../lib/utils.js";

const CARD_ACCENTS = {
  none: "border-border-subtle bg-card",
  blue: "border-accent-blue-border/85 bg-card shadow-xs",
  purple: "border-accent-purple-border/85 bg-card shadow-xs",
  green: "border-presence-active-border/90 bg-card shadow-xs",
  amber: "border-presence-warning-border/90 bg-card shadow-xs",
  red: "border-presence-destructive-border/90 bg-card shadow-xs",
};

export const Card = React.forwardRef(
  ({ className, accent = "blue", ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "rounded-xl border text-text-main shadow-sm transition-all",
        CARD_ACCENTS[accent] || CARD_ACCENTS.blue,
        className,
      )}
      {...props}
    />
  ),
);
Card.displayName = "Card";

export const CardHeader = React.forwardRef(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("flex flex-col space-y-1.5 p-5 pb-3", className)}
    {...props}
  />
));
CardHeader.displayName = "CardHeader";

export const CardTitle = React.forwardRef(({ className, ...props }, ref) => (
  <h3
    ref={ref}
    className={cn(
      "text-base font-semibold leading-none tracking-tight text-text-main",
      className,
    )}
    {...props}
  />
));
CardTitle.displayName = "CardTitle";

export const CardDescription = React.forwardRef(
  ({ className, ...props }, ref) => (
    <p
      ref={ref}
      className={cn("text-xs text-text-muted", className)}
      {...props}
    />
  ),
);
CardDescription.displayName = "CardDescription";

export const CardContent = React.forwardRef(({ className, ...props }, ref) => (
  <div ref={ref} className={cn("p-5 pt-0", className)} {...props} />
));
CardContent.displayName = "CardContent";

export const CardFooter = React.forwardRef(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("flex items-center p-5 pt-0", className)}
    {...props}
  />
));
CardFooter.displayName = "CardFooter";
