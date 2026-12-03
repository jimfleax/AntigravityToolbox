import { useContext, useEffect, useRef, useState } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { Minus, Square, Copy, X, RotateCw, RefreshCw, Info } from "lucide-react";
import { AboutModal } from "../modals/AboutModal.jsx";
import { useContextMenu } from "../ui/context-menu.jsx";

const LONG_PRESS_MS = 600;
const MIN_SPIN_MS = 500;
const HARD_RELOAD_FALLBACK_MS = 2000;

export function TitleBar() {
  const queryClient = useContext(QueryClientContext);
  const { openContextMenu } = useContextMenu();
  const [isElectron, setIsElectron] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [appVersion, setAppVersion] = useState("");
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [isReloading, setIsReloading] = useState(false);
  const [isHolding, setIsHolding] = useState(false);
  const reloadTimerRef = useRef(null);
  const holdTimerRef = useRef(null);
  const longPressTriggeredRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    let unsubscribe;

    if (typeof window !== "undefined" && window.electronAPI?.isElectron) {
      setIsElectron(true);

      // Check initial maximized state
      window.electronAPI.isMaximized?.()?.then?.((max) => {
        if (isMountedRef.current) setIsMaximized(Boolean(max));
      });

      // Listen for window maximize/unmaximize changes
      unsubscribe = window.electronAPI.onMaximizedChange?.((max) => {
        if (isMountedRef.current) setIsMaximized(Boolean(max));
      });

      // Retrieve application version for the About dialog
      window.electronAPI.getAppVersion?.()?.then?.((ver) => {
        if (ver && isMountedRef.current) setAppVersion(`v${ver}`);
      });
    }

    return () => {
      isMountedRef.current = false;
      if (typeof unsubscribe === "function") unsubscribe();
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    };
  }, []);

  if (!isElectron) {
    return null;
  }

  const clearHoldTimer = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setIsHolding(false);
  };

  const handleHardReload = () => {
    clearHoldTimer();
    if (isReloading) return;
    setIsReloading(true);
    reloadTimerRef.current = setTimeout(() => {
      if (isMountedRef.current) setIsReloading(false);
    }, HARD_RELOAD_FALLBACK_MS);

    if (window.electronAPI?.reload) {
      window.electronAPI.reload();
    } else {
      window.location.reload();
    }
  };

  const handleSoftRefresh = async () => {
    if (isReloading) return;
    setIsReloading(true);
    const minSpinPromise = new Promise((resolve) => {
      reloadTimerRef.current = setTimeout(resolve, MIN_SPIN_MS);
    });

    try {
      await Promise.all([
        minSpinPromise,
        queryClient ? queryClient.invalidateQueries() : Promise.resolve(),
      ]);
    } finally {
      if (isMountedRef.current) {
        setIsReloading(false);
      }
    }
  };

  const handleReloadPointerDown = (e) => {
    if (isReloading) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;

    clearHoldTimer();
    longPressTriggeredRef.current = false;
    setIsHolding(true);

    holdTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true;
      handleHardReload();
    }, LONG_PRESS_MS);
  };

  const handleReloadClick = () => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    handleSoftRefresh();
  };

  const handleMinimize = () => {
    window.electronAPI?.minimize();
  };

  const handleMaximize = () => {
    window.electronAPI?.maximize();
  };

  const handleClose = () => {
    window.electronAPI?.close();
  };

  const handleTitleBarContextMenu = (e) => {
    openContextMenu(
      e,
      [
        {
          id: "tb-refresh",
          label: "Refresh Data",
          icon: RefreshCw,
          onSelect: handleSoftRefresh,
        },
        {
          id: "tb-reload",
          label: "Reload Window",
          icon: RotateCw,
          shortcut: "Ctrl+R",
          onSelect: handleHardReload,
        },
        { type: "separator" },
        {
          id: "tb-minimize",
          label: "Minimize",
          icon: Minus,
          onSelect: handleMinimize,
        },
        {
          id: "tb-maximize",
          label: isMaximized ? "Restore Window" : "Maximize Window",
          icon: isMaximized ? Copy : Square,
          onSelect: handleMaximize,
        },
        { type: "separator" },
        {
          id: "tb-about",
          label: "About Antigravity Toolbox",
          icon: Info,
          onSelect: () => setIsAboutOpen(true),
        },
        { type: "separator" },
        {
          id: "tb-close",
          label: "Close Window",
          icon: X,
          variant: "destructive",
          onSelect: handleClose,
        },
      ],
      { label: "Window menu" },
    );
  };

  return (
    <>
      <header
        onContextMenu={handleTitleBarContextMenu}
        className="h-9 w-full bg-card border-b border-border-subtle select-none flex items-center justify-between px-3 text-xs text-text-muted z-50 shrink-0 [contain:layout_style_paint]"
        style={{ WebkitAppRegion: "drag" }}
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
          <p className="text-[11px] text-accent-blue font-medium">v1</p>
        </div>

        {/* Draggable spacer */}
        <div className="flex-1 h-full" />

        {/* Utility & Window Controls */}
        <div
          className="flex items-center h-full -mr-3"
          style={{ WebkitAppRegion: "no-drag" }}
        >
          <button
            type="button"
            onPointerDown={handleReloadPointerDown}
            onPointerUp={clearHoldTimer}
            onPointerLeave={clearHoldTimer}
            onPointerCancel={clearHoldTimer}
            onClick={handleReloadClick}
            disabled={isReloading}
            aria-busy={isReloading}
            className="group h-9 w-9 flex items-center justify-center text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors focus:outline-none disabled:opacity-60"
            title="Click to refresh data · Hold to reload window"
            aria-label="Reload Window"
          >
            <RotateCw
              className={`w-3.5 h-3.5 motion-reduce:transition-none ${
                isReloading
                  ? "animate-spin motion-reduce:animate-none"
                  : isHolding
                    ? "rotate-180 scale-90 transition-transform duration-500 ease-in"
                    : "transition-transform duration-300 ease-out group-hover:rotate-45"
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => setIsAboutOpen(true)}
            className="h-9 w-9 flex items-center justify-center text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors focus:outline-none"
            title="About"
            aria-label="About Antigravity Toolbox"
          >
            <Info className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-4 bg-border-subtle mx-1" aria-hidden="true" />

          <button
            type="button"
            onClick={handleMinimize}
            className="h-9 w-11 flex items-center justify-center text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors focus:outline-none"
            title="Minimize"
            aria-label="Minimize Window"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleMaximize}
            className="h-9 w-11 flex items-center justify-center text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors focus:outline-none"
            title={isMaximized ? "Restore" : "Maximize"}
            aria-label={isMaximized ? "Restore Window" : "Maximize Window"}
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

      <AboutModal
        isOpen={isAboutOpen}
        onClose={() => setIsAboutOpen(false)}
        appVersion={appVersion}
      />
    </>
  );
}
