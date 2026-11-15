import * as React from 'react';
import { Card } from './card.jsx';
import { cn } from '../../lib/utils.js';

/**
 * Standardized EntityCard primitive unifying ArtifactCard, ProjectCard, and SkillCard.
 * Provides consistent card geometry, selection states, icon containers, and metadata footers.
 */
export const EntityCard = React.memo(function EntityCard({
  isSelected = false,
  onClick,
  className,
  children,
  ...props
}) {
  return (
    <Card
      onClick={onClick}
      className={cn(
        'p-5 transition-all duration-200 cursor-pointer group bg-card border flex flex-col justify-between h-full select-none shadow-2xs hover:border-accent-blue/40 hover:shadow-xs',
        isSelected
          ? 'border-accent-blue ring-2 ring-accent-blue/20 bg-accent-blue-surface/[0.08]'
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
    <div className={cn('flex items-start justify-between gap-3 mb-2.5', className)}>
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        {Icon && (
          <div
            className={cn(
              'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border transition-transform group-hover:scale-105 shadow-2xs',
              iconClassName || 'bg-surface-hover text-text-main border-border-subtle'
            )}
          >
            <Icon className="h-4 w-4" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h3
            className="text-sm font-bold text-text-main group-hover:text-accent-blue transition-colors truncate"
            title={title}
          >
            {title}
          </h3>
          {subtitle && (
            <p className="text-[11px] text-text-muted font-mono truncate">{subtitle}</p>
          )}
        </div>
      </div>
      {badges && <div className="flex items-center gap-1.5 shrink-0">{badges}</div>}
      {children}
    </div>
  );
};

EntityCard.Body = function EntityCardBody({ children, className }) {
  return (
    <div className={cn('my-2 text-xs text-text-muted leading-relaxed line-clamp-2', className)}>
      {children}
    </div>
  );
};

EntityCard.Footer = function EntityCardFooter({ metaItems = [], actions, className }) {
  return (
    <div
      className={cn(
        'pt-3 border-t border-border-subtle/80 flex items-center justify-between gap-2 text-xs text-text-muted mt-auto',
        className
      )}
    >
      <div className="flex items-center gap-2 text-[11px] font-mono truncate">
        {metaItems.map((item, idx) => (
          <React.Fragment key={idx}>
            {idx > 0 && <span>•</span>}
            <span className="flex items-center gap-1">{item}</span>
          </React.Fragment>
        ))}
      </div>
      {actions && <div className="flex items-center gap-1 shrink-0">{actions}</div>}
    </div>
  );
};

export default EntityCard;
