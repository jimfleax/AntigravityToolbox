import * as React from 'react';
import { cn } from '../../lib/utils';

const Progress = React.forwardRef(function Progress(
  { className, indicatorClassName, value = 0, max = 100, ...props },
  ref
) {
  const safeMax = Number(max) > 0 ? Number(max) : 100;
  const numericValue = Number(value);
  const clampedValue = Number.isFinite(numericValue)
    ? Math.min(safeMax, Math.max(0, numericValue))
    : 0;
  const pct = (clampedValue / safeMax) * 100;

  return (
    <div
      ref={ref}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={Math.round(clampedValue)}
      className={cn(
        'relative h-2 w-full overflow-hidden rounded-full bg-accent-blue-surface border border-accent-blue-border/50',
        className
      )}
      {...props}
    >
      <div
        className={cn(
          'h-full rounded-full bg-gradient-to-r from-google-blue via-accent-blue to-accent-purple transition-all duration-300',
          indicatorClassName
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
});

export { Progress };
