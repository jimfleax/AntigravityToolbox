import * as React from 'react';
import { QueryErrorResetBoundary } from '@tanstack/react-query';
import { ErrorBoundary } from './ErrorBoundary.jsx';

/**
 * Localized Suspense + QueryErrorResetBoundary wrapper so async data failures
 * and loading states stay scoped to individual panes rather than blocking or
 * crashing the entire application.
 */
export function AsyncBoundary({
  children,
  fallback,
  errorTitle,
  resetKeys,
  variant = 'inline'
}) {
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => (
        <ErrorBoundary
          variant={variant}
          title={errorTitle}
          onReset={reset}
          resetKeys={resetKeys}
        >
          <React.Suspense fallback={fallback}>
            {children}
          </React.Suspense>
        </ErrorBoundary>
      )}
    </QueryErrorResetBoundary>
  );
}

export default AsyncBoundary;
