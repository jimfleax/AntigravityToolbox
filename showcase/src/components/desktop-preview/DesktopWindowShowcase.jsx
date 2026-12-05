import * as React from "react";
import {
  LayoutDashboard,
  MessageSquare,
  Layers,
  Sparkles,
  Gauge,
  RefreshCw,
  Settings,
  Search,
  LogOut,
  RotateCw,
  Info,
  Minus,
  Square,
  X,
} from "lucide-react";
import { SHOWCASE_USER } from "../../data/desktopShowcaseData.js";
import { HomeView } from "./views/HomeView.jsx";
import { ConversationsView } from "./views/ConversationsView.jsx";
import { ArtifactsView } from "./views/ArtifactsView.jsx";
import { SkillsView } from "./views/SkillsView.jsx";
import { UsageView } from "./views/UsageView.jsx";
import { SyncView } from "./views/SyncView.jsx";
import { SettingsView } from "./views/SettingsView.jsx";
import { cn } from "../../lib/utils.js";
import { clamp } from "../../lib/motion.js";

const VIRTUAL_WIDTH = 920;
const VIRTUAL_HEIGHT = 560;
const DEFAULT_SCALE = 0.72;

const NAV_ITEMS = [
  {
    id: "home",
    label: "Home",
    icon: LayoutDashboard,
    activeText: "text-accent-blue",
    activePill: "bg-accent-blue-surface border-accent-blue-border",
    iconColor: "text-accent-blue",
    hoverBg: "hover:bg-accent-blue-surface/45",
  },
  {
    id: "conversations",
    label: "Conversations",
    icon: MessageSquare,
    activeText: "text-accent-blue",
    activePill: "bg-accent-blue-surface border-accent-blue-border",
    iconColor: "text-google-blue",
    hoverBg: "hover:bg-accent-blue-surface/45",
  },
  {
    id: "artifacts",
    label: "Artifacts",
    icon: Layers,
    activeText: "text-accent-purple",
    activePill: "bg-accent-purple-surface border-accent-purple-border",
    iconColor: "text-accent-purple",
    hoverBg: "hover:bg-accent-purple-surface/45",
  },
  {
    id: "skills",
    label: "Skills",
    icon: Sparkles,
    activeText: "text-presence-warning",
    activePill: "bg-presence-warning-surface border-presence-warning-border",
    iconColor: "text-presence-warning",
    hoverBg: "hover:bg-presence-warning-surface/50",
  },
  {
    id: "usage",
    label: "Usage & Quota",
    icon: Gauge,
    activeText: "text-accent-blue",
    activePill: "bg-accent-blue-surface border-accent-blue-border",
    iconColor: "text-google-blue",
    hoverBg: "hover:bg-accent-blue-surface/45",
  },
  {
    id: "sync",
    label: "Cloud Sync",
    icon: RefreshCw,
    activeText: "text-presence-active",
    activePill: "bg-presence-active-surface border-presence-active-border",
    iconColor: "text-presence-active",
    hoverBg: "hover:bg-presence-active-surface/50",
  },
  {
    id: "settings",
    label: "Settings",
    icon: Settings,
    activeText: "text-accent-blue",
    activePill: "bg-accent-blue-surface border-accent-blue-border",
    iconColor: "text-accent-blue",
    hoverBg: "hover:bg-accent-blue-surface/45",
  },
];

const PAGE_VIEWS = {
  home: HomeView,
  conversations: ConversationsView,
  artifacts: ArtifactsView,
  skills: SkillsView,
  usage: UsageView,
  sync: SyncView,
  settings: SettingsView,
};

const ReplicaTitleBar = React.memo(function ReplicaTitleBar() {
  return (
    <div
      data-testid="desktop-window-titlebar"
      className="h-9 w-full bg-card border-b border-border-subtle select-none flex items-center justify-between px-3 text-xs text-text-muted shrink-0"
    >
      <div className="flex items-center gap-2">
        <img
          src="/icon-192x192.png"
          alt="Antigravity Logo"
          className="w-4 h-4 rounded-sm object-contain"
          draggable={false}
        />
        <span className="font-semibold text-text-main tracking-tight font-sans text-[13px]">
          Antigravity Toolbox
        </span>
        <span className="text-[11px] text-accent-blue font-medium">v1</span>
      </div>

      <div className="flex-1 h-full" />

      <div className="flex items-center h-full -mr-3 pointer-events-none">
        <button
          type="button"
          tabIndex={-1}
          aria-disabled="true"
          aria-label="Reload Window (preview)"
          className="h-9 w-9 flex items-center justify-center text-text-muted"
        >
          <RotateCw className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-disabled="true"
          aria-label="About Antigravity Toolbox (preview)"
          className="h-9 w-9 flex items-center justify-center text-text-muted"
        >
          <Info className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-4 bg-border-subtle mx-1" aria-hidden="true" />

        <button
          type="button"
          tabIndex={-1}
          aria-disabled="true"
          aria-label="Minimize Window (preview)"
          className="h-9 w-11 flex items-center justify-center text-text-muted"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-disabled="true"
          aria-label="Maximize Window (preview)"
          className="h-9 w-11 flex items-center justify-center text-text-muted"
        >
          <Square className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-disabled="true"
          aria-label="Close Window (preview)"
          className="h-9 w-11 flex items-center justify-center text-text-muted"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
});

const ReplicaSidebar = React.memo(function ReplicaSidebar({
  activePage,
  onSelectPage,
}) {
  return (
    <aside className="w-56 border-r border-border-subtle bg-card flex flex-col shrink-0 h-full overflow-hidden select-none shadow-2xs">
      <div className="flex-1 min-h-0 py-3.5 px-2.5 space-y-1 overflow-y-auto">
        {/* Non-functional Search shortcut matching client Sidebar */}
        <button
          type="button"
          tabIndex={-1}
          aria-disabled="true"
          className="pointer-events-none w-full flex items-center justify-between px-3 py-1.5 mb-2 rounded-lg text-xs font-medium bg-accent-blue-surface/50 border border-accent-blue-border/70 text-accent-blue shadow-2xs"
        >
          <span className="flex items-center gap-2.5">
            <Search className="h-3.5 w-3.5 shrink-0 text-accent-blue" />
            <span>Search</span>
          </span>
          <kbd className="inline-flex items-center rounded border border-accent-blue-border bg-white px-1.5 py-0.5 font-mono text-[10px] text-accent-blue shadow-2xs">
            ⌘K
          </kbd>
        </button>

        {/* Working 7-page Navigation */}
        <nav aria-label="Desktop app preview navigation" className="space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`desktop-nav-${item.id}`}
                aria-current={isActive ? "page" : undefined}
                onClick={() => onSelectPage(item.id)}
                className={cn(
                  "relative w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-xs font-medium transition-colors group cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue",
                  isActive
                    ? item.activeText
                    : cn("text-text-main hover:text-text-main", item.hoverBg),
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "pointer-events-none absolute inset-0 rounded-lg border shadow-2xs transition-opacity duration-150 ease-out",
                    item.activePill,
                    isActive ? "opacity-100" : "opacity-0",
                  )}
                />
                <span className="relative z-10 flex items-center gap-2.5">
                  <Icon
                    className={cn(
                      "h-3.5 w-3.5 shrink-0 transition-transform group-hover:scale-105",
                      isActive
                        ? item.iconColor
                        : cn(
                            item.iconColor,
                            "opacity-75 group-hover:opacity-100",
                          ),
                    )}
                  />
                  <span>{item.label}</span>
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Footer User & Drive Status */}
      <div className="shrink-0 p-2.5 border-t border-accent-blue-border/60 text-xs text-text-muted">
        <div className="space-y-2 rounded-xl border border-accent-blue-border/65 bg-accent-blue-surface/30 p-2">
          <div className="flex items-center gap-2 px-0.5">
            <div className="h-7 w-7 rounded-full bg-accent-blue-surface border border-accent-blue-border text-accent-blue font-semibold text-[11px] flex items-center justify-center shrink-0">
              {SHOWCASE_USER.initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold text-text-main truncate">
                {SHOWCASE_USER.name}
              </p>
              <p className="text-[10px] text-text-muted truncate">
                {SHOWCASE_USER.email}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-text-muted">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full shrink-0 bg-presence-active"
              />
              <span>Drive connected</span>
            </span>
            <button
              type="button"
              tabIndex={-1}
              aria-disabled="true"
              aria-label="Sign out (preview)"
              className="pointer-events-none h-6 px-1.5 rounded text-text-muted inline-flex items-center justify-center"
            >
              <LogOut className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
});

/**
 * Scaled-down replica of the native Electron dashboard window with working
 * 7-page sidebar navigation and non-functional action controls.
 */
export const DesktopWindowShowcase = React.memo(
  function DesktopWindowShowcase() {
    const containerRef = React.useRef(null);
    const mainScrollRef = React.useRef(null);
    const [activePage, setActivePage] = React.useState("home");
    const [scale, setScale] = React.useState(DEFAULT_SCALE);

    React.useEffect(() => {
      const node = containerRef.current;
      if (!node || typeof ResizeObserver === "undefined") return undefined;

      const updateScale = (width) => {
        if (!Number.isFinite(width) || width <= 0) return;
        const nextScale = clamp(width / VIRTUAL_WIDTH, 0.34, 1);
        setScale((prev) =>
          Math.abs(prev - nextScale) < 0.004 ? prev : nextScale,
        );
      };

      updateScale(node.getBoundingClientRect().width);
      const ro = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (entry) updateScale(entry.contentRect.width);
      });
      ro.observe(node);

      return () => ro.disconnect();
    }, []);

    const handleSelectPage = React.useCallback((pageId) => {
      setActivePage(pageId);
      if (mainScrollRef.current) {
        mainScrollRef.current.scrollTop = 0;
      }
    }, []);

    const ActiveView = PAGE_VIEWS[activePage] || HomeView;
    const scaledHeight = Math.round(VIRTUAL_HEIGHT * scale);

    return (
      <div
        ref={containerRef}
        data-testid="desktop-window-replica"
        className="relative w-full select-none"
        style={{ height: scaledHeight }}
      >
        <div
          style={{
            width: VIRTUAL_WIDTH,
            height: VIRTUAL_HEIGHT,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
          }}
          className="rounded-xl border border-border bg-canvas text-text-main font-sans flex flex-col overflow-hidden shadow-[0_24px_56px_-14px_rgba(15,23,42,0.22),0_4px_16px_-4px_rgba(26,115,232,0.12)]"
        >
          <ReplicaTitleBar />

          <div className="flex flex-1 min-h-0 overflow-hidden">
            <ReplicaSidebar
              activePage={activePage}
              onSelectPage={handleSelectPage}
            />

            <div
              ref={mainScrollRef}
              aria-label="Desktop app preview content"
              className="relative flex-1 min-w-0 min-h-0 overflow-y-auto overflow-x-hidden bg-canvas p-5"
            >
              <ActiveView />
            </div>
          </div>
        </div>
      </div>
    );
  },
);
