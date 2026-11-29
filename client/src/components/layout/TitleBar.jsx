import { useEffect, useState } from 'react';
import { Minus, Square, Copy, X } from 'lucide-react';

export function TitleBar() {
  const [isElectron, setIsElectron] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [appVersion, setAppVersion] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined' && window.electronAPI?.isElectron) {
      setIsElectron(true);

      // Check initial maximized state
      window.electronAPI.isMaximized?.()?.then?.((max) => {
        setIsMaximized(Boolean(max));
      });

      // Listen for window maximize/unmaximize changes
      const unsubscribe = window.electronAPI.onMaximizedChange?.((max) => {
        setIsMaximized(Boolean(max));
      });

      // Retrieve application version
      window.electronAPI.getAppVersion?.()?.then?.((ver) => {
        if (ver) setAppVersion(`v${ver}`);
      });

      return () => {
        if (typeof unsubscribe === 'function') unsubscribe();
      };
    }
  }, []);

  if (!isElectron) {
    return null;
  }

  const handleMinimize = () => {
    window.electronAPI?.minimize();
  };

  const handleMaximize = () => {
    window.electronAPI?.maximize();
  };

  const handleClose = () => {
    window.electronAPI?.close();
  };

  return (
    <header
      className="h-9 w-full bg-gradient-to-r from-white via-white to-accent-blue-surface/45 border-b border-accent-blue-border/75 select-none flex items-center justify-between px-3 text-xs text-text-muted z-50 shrink-0 [contain:layout_style_paint]"
      style={{ WebkitAppRegion: 'drag' }}
    >
      {/* Brand & App Title */}
      <div className="flex items-center gap-2">
        <img
          src="/icon-192x192.png"
          alt="Antigravity Logo"
          className="w-4 h-4 rounded-sm object-contain"
        />
        <span className="font-semibold text-text-main tracking-tight font-sans text-[13px]">
          Antigravity Toolbox
        </span>
        {appVersion && (
          <span className="text-[10px] text-accent-blue px-1.5 py-0.5 rounded-full bg-accent-blue-surface border border-accent-blue-border font-mono">
            {appVersion}
          </span>
        )}
      </div>

      {/* Draggable spacer */}
      <div className="flex-1 h-full" />

      {/* Window Controls */}
      <div
        className="flex items-center h-full -mr-3"
        style={{ WebkitAppRegion: 'no-drag' }}
      >
        <button
          type="button"
          onClick={handleMinimize}
          className="h-9 w-11 flex items-center justify-center text-text-muted hover:text-text-main hover:bg-surface-subtle transition-colors focus:outline-none"
          title="Minimize"
          aria-label="Minimize Window"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={handleMaximize}
          className="h-9 w-11 flex items-center justify-center text-text-muted hover:text-text-main hover:bg-surface-subtle transition-colors focus:outline-none"
          title={isMaximized ? 'Restore' : 'Maximize'}
          aria-label={isMaximized ? 'Restore Window' : 'Maximize Window'}
        >
          {isMaximized ? (
            <Copy className="w-3.5 h-3.5 rotate-180 scale-90" />
          ) : (
            <Square className="w-3.5 h-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={handleClose}
          className="h-9 w-11 flex items-center justify-center text-text-muted hover:text-white hover:bg-google-red transition-colors focus:outline-none"
          title="Close"
          aria-label="Close Window"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
