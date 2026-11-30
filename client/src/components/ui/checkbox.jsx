import * as React from "react";
import { Check, Minus } from "lucide-react";
import { cn } from "../../lib/utils";

const Checkbox = React.forwardRef(function Checkbox(
  { className, checked = false, onCheckedChange, disabled = false, ...props },
  ref,
) {
  const isIndeterminate = checked === "indeterminate";
  const isChecked = checked === true;

  function handleClick(e) {
    if (disabled) return;
    e.stopPropagation();
    onCheckedChange?.(!isChecked);
  }

  return (
    <button
      ref={ref}
      type="button"
      role="checkbox"
      aria-checked={isIndeterminate ? "mixed" : isChecked}
      disabled={disabled}
      onClick={handleClick}
      className={cn(
        "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue/40",
        "disabled:cursor-not-allowed disabled:opacity-50",
        isChecked || isIndeterminate
          ? "border-accent-blue bg-accent-blue text-white"
          : "border-border-subtle bg-card text-transparent hover:border-accent-blue/70",
        className,
      )}
      {...props}
    >
      {isIndeterminate ? (
        <Minus className="h-3 w-3 stroke-[3]" />
      ) : isChecked ? (
        <Check className="h-3 w-3 stroke-[3]" />
      ) : null}
    </button>
  );
});

export { Checkbox };
