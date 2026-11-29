import * as React from 'react';
import { Search, ArrowRight, X } from 'lucide-react';
import { cn } from '../../lib/utils.js';

/**
 * Clean, accessible Hero search input with animated rotating placeholder text.
 * Replaces the 64,000-pixel canvas particle simulation from Aceternity UI.
 */
export function HeroSearchInput({
  placeholders = [],
  value = '',
  onChange,
  onSubmit,
  className
}) {
  const [currentPlaceholderIdx, setCurrentPlaceholderIdx] = React.useState(0);
  const [animating, setAnimating] = React.useState(false);

  React.useEffect(() => {
    if (!placeholders.length || value) return;

    const interval = setInterval(() => {
      setAnimating(true);
      setTimeout(() => {
        setCurrentPlaceholderIdx((prev) => (prev + 1) % placeholders.length);
        setAnimating(false);
      }, 250);
    }, 3500);

    return () => clearInterval(interval);
  }, [placeholders, value]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (onSubmit) {
      onSubmit(value);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={cn(
        'relative w-full flex items-center rounded-2xl bg-gradient-to-r from-white via-white to-accent-blue-surface/40 border border-accent-blue-border shadow-[0_4px_16px_-6px_rgba(66,133,244,0.2)] hover:border-google-blue/60 focus-within:border-google-blue focus-within:ring-2 focus-within:ring-google-blue/25 transition-all duration-200 px-4 h-12',
        className
      )}
    >
      <Search className="w-5 h-5 text-accent-blue shrink-0 mr-3 pointer-events-none" />

      <div className="relative flex-1 h-full flex items-center">
        <input
          type="text"
          value={value}
          onChange={onChange}
          aria-label="Search conversations"
          className="w-full bg-transparent text-sm md:text-base text-text-main placeholder:text-transparent focus:outline-none font-sans z-10"
        />

        {!value && (
          <span
            aria-hidden="true"
            className={cn(
              'absolute left-0 text-sm md:text-base text-text-muted/70 pointer-events-none select-none transition-all duration-200 truncate pr-6',
              animating ? 'opacity-0 -translate-y-2' : 'opacity-100 translate-y-0'
            )}
          >
            {placeholders[currentPlaceholderIdx] || 'Search conversations, code, and turns...'}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0 z-10">
        {value && (
          <button
            type="button"
            onClick={() => onChange?.({ target: { value: '' } })}
            aria-label="Clear search"
            className="p-1 rounded-md text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        <button
          type="submit"
          aria-label="Submit search"
          disabled={!value.trim()}
          className="p-1.5 rounded-xl bg-accent-blue text-white disabled:opacity-30 disabled:pointer-events-none hover:bg-accent-blue-hover active:scale-95 transition-all shadow-xs cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </form>
  );
}

export default HeroSearchInput;
