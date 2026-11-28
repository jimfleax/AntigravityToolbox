import * as React from 'react';
import { Card } from './card.jsx';
import { cn } from '../../lib/utils.js';

/**
 * Standardized EntityCard primitive unifying ArtifactCard, ProjectCard, and SkillCard.
 * Provides compact, sleek geometry, selection states, icon headers, and hairline footers.
 */
export const EntityCard = React.memo(function EntityCard({
  isSelected = false,
  onClick,
  onKeyDown,
  className,
  children,
  ...props
}) {
  const handleKeyDown = (e) => {
    if (onKeyDown) onKeyDown(e);
    if (
      onClick &&
      !e.defaultPrevented &&
      e.target === e.currentTarget &&
      (e.key === 'Enter' || e.key === ' ')
    ) {
      e.preventDefault();
      onClick(e);
    }
  };

  return (
    <Card
      onClick={onClick}
      onKeyDown={handleKeyDown}
      tabIndex={onClick ? 0 : undefined}
      role={onClick ? 'button' : undefined}
      className={cn(
        'p-3.5 transition-all duration-200 group bg-card border flex flex-col justify-between gap-2 h-full select-none shadow-2xs hover:border-accent-blue/40 hover:shadow-xs',
        onClick &&
          'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue/40',
        isSelected
          ? 'border-accent-blue ring-1 ring-accent-blue/30 bg-accent-blue-surface/[0.08]'
          : 'border-border-subtle',
        className
      )}
      {...props}
    >
      {children}
    </Card>
  );
});

EntityCard.Header = function EntityCardHeader({
  icon: Icon,
  iconClassName,
  title,
  subtitle,
  badges,
  children,
  className
}) {
  return (
    <div className={cn('flex items-start justify-between gap-2.5', className)}>
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        {Icon && (
          <div
            className={cn(
              'w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border transition-transform duration-200 group-hover:scale-105',
              iconClassName || 'bg-surface-hover text-text-main border-border-subtle'
            )}
          >
            <Icon className="h-4 w-4" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h3
            className="text-[13px] font-semibold leading-snug text-text-main group-hover:text-accent-blue transition-colors truncate"
            title={title}
          >
            {title}
          </h3>
          {subtitle &&
            (typeof subtitle === 'string' ? (
              <p className="text-[11px] text-text-muted font-mono truncate mt-0.5" title={subtitle}>
                {subtitle}
              </p>
            ) : (
              <div className="mt-0.5 min-w-0">{subtitle}</div>
            ))}
        </div>
      </div>
      {badges && <div className="flex items-center gap-1 shrink-0">{badges}</div>}
      {children}
    </div>
  );
};

EntityCard.Body = function EntityCardBody({ children, className }) {
  return (
    <div className={cn('text-xs text-text-muted leading-relaxed line-clamp-2', className)}>
      {children}
    </div>
  );
};

EntityCard.Footer = function EntityCardFooter({ metaItems = [], actions, className }) {
  return (
    <div
      className={cn(
        'pt-2 border-t border-border-subtle/60 flex items-center justify-between gap-2 text-[11px] text-text-muted mt-auto',
        className
      )}
    >
      <div className="flex items-center gap-1.5 font-mono min-w-0 flex-1 overflow-hidden">
        {metaItems.map((item, idx) => (
          <React.Fragment key={idx}>
            {idx > 0 && <span className="text-border-subtle shrink-0">•</span>}
            <span className="inline-flex items-center gap-1 min-w-0 truncate">{item}</span>
          </React.Fragment>
        ))}
      </div>
      {actions && <div className="flex items-center gap-1 shrink-0">{actions}</div>}
    </div>
  );
};

export default EntityCard;
