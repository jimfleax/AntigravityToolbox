import * as React from 'react';
import { cn } from '../../lib/utils.js';

/**
 * CardSpotlight: Lightweight card container with a smooth radial gradient
 * spotlight following the user's cursor via pure CSS variables.
 * Zero React state re-renders and zero Framer Motion overhead.
 */
export function CardSpotlight({
  children,
  radius = 350,
  color = 'rgba(66, 133, 244, 0.08)',
  className,
  ...props
}) {
  const cardRef = React.useRef(null);

  const handleMouseMove = React.useCallback((e) => {
    if (!cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    cardRef.current.style.setProperty('--mouse-x', `${e.clientX - rect.left}px`);
    cardRef.current.style.setProperty('--mouse-y', `${e.clientY - rect.top}px`);
  }, []);

  return (
    <div
      ref={cardRef}
      className={cn(
        'group/spotlight relative overflow-hidden rounded-xl border border-border-subtle bg-card text-text-main shadow-xs transition-colors duration-200 hover:border-accent-blue/30',
        className
      )}
      onMouseMove={handleMouseMove}
      {...props}
    >
      <div
        className="pointer-events-none absolute -inset-px rounded-xl opacity-0 transition-opacity duration-300 group-hover/spotlight:opacity-100"
        style={{
          background: `radial-gradient(${radius}px circle at var(--mouse-x, -1000px) var(--mouse-y, -1000px), ${color}, transparent 80%)`
        }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}

export default CardSpotlight;
