import * as React from 'react';

/**
 * Custom hook for debounced search inputs with safe dependency management.
 * Avoids stale closures and maintains synchronization with external URL search params.
 *
 * @param {string} initialValue - Initial search query (e.g. from searchParams)
 * @param {number} delay - Debounce delay in milliseconds (default: 300)
 * @param {Function} onCommit - Callback fired with trimmed debounced query
 * @returns {[string, Function]} [searchValue, setSearchValue]
 */
export function useDebouncedSearch(initialValue = '', delay = 300, onCommit) {
  const [value, setValue] = React.useState(initialValue);
  const onCommitRef = React.useRef(onCommit);

  React.useEffect(() => {
    onCommitRef.current = onCommit;
  }, [onCommit]);

  // Keep internal state aligned if initialValue changes from external navigation (e.g. back button)
  React.useEffect(() => {
    setValue(initialValue);
  }, [initialValue]);

  React.useEffect(() => {
    const handler = setTimeout(() => {
      if (value !== initialValue) {
        onCommitRef.current?.(value);
      }
    }, delay);

    return () => clearTimeout(handler);
  }, [value, initialValue, delay]);

  return [value, setValue];
}

export default useDebouncedSearch;
