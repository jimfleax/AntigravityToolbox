import * as React from 'react';
import { cn } from '../../lib/utils.js';

/**
 * Lightweight, high-performance number counter using requestAnimationFrame.
 * Eliminates heavy Framer Motion spring physics loops for simple integer counters.
 */
export function CountUp({
  to = 0,
  from = 0,
  duration = 0.8,
  decimals = 0,
  prefix = '',
  suffix = '',
  className,
  ...props
}) {
  const [current, setCurrent] = React.useState(from);
  const target = Number(to) || 0;

  React.useEffect(() => {
    let startTimestamp = null;
    let animId;
    const startVal = current;
    const diff = target - startVal;
    if (diff === 0) return;

    const durationMs = duration * 1000;

    const step = (timestamp) => {
      if (!startTimestamp) startTimestamp = timestamp;
      const progress = Math.min((timestamp - startTimestamp) / durationMs, 1);
      // Ease out cubic
      const ease = 1 - Math.pow(1 - progress, 3);
      const nextVal = startVal + diff * ease;
      setCurrent(nextVal);

      if (progress < 1) {
        animId = requestAnimationFrame(step);
      } else {
        setCurrent(target);
      }
    };

    animId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(animId);
  }, [target, duration]);

  const formatted = React.useMemo(() => {
    const rounded = Number(current.toFixed(decimals));
    const str = decimals > 0
      ? rounded.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
      : Math.round(rounded).toLocaleString();
    return `${prefix}${str}${suffix}`;
  }, [current, decimals, prefix, suffix]);

  return (
    <span className={cn('inline-block tabular-nums font-mono', className)} {...props}>
      {formatted}
    </span>
  );
}

export default CountUp;
