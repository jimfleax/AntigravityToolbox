import * as React from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  MessageSquare,
  Layers,
  Sparkles,
  RefreshCw,
  Settings,
  Search,
  LogOut,
  WifiOff,
  Copy,
  ExternalLink,
  FolderGit2,
  Columns2,
  LayoutGrid,
  Radio,
  Cloud,
  Gauge,
} from "lucide-react";
import { cn } from "../../lib/utils.js";
import { useAuth } from "../../hooks/useAuth.jsx";
import { useSettings } from "../../hooks/useSettings.js";
import { preloadRoute } from "../../lib/routePreload.js";
import { Button } from "../ui/button.jsx";
import { useToast } from "../ui/toast.jsx";
import { useContextMenu } from "../ui/context-menu.jsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog.jsx";

const NAV_ITEMS = [
  {
    to: "/",
    label: "Home",
    icon: LayoutDashboard,
    end: true,
    activeText: "text-accent-blue",
    activePill: "bg-accent-blue-surface border-accent-blue-border",
    iconColor: "text-accent-blue",
    hoverBg: "hover:bg-accent-blue-surface/45",
  },
  {
    to: "/conversations",
    label: "Conversations",
    icon: MessageSquare,
    badge: null,
    activeText: "text-accent-blue",
    activePill: "bg-accent-blue-surface border-accent-blue-border",
    iconColor: "text-google-blue",
    hoverBg: "hover:bg-accent-blue-surface/45",
  },
  {
    to: "/artifacts",
    label: "Artifacts",
    icon: Layers,
    badge: null,
    activeText: "text-accent-purple",
    activePill: "bg-accent-purple-surface border-accent-purple-border",
    iconColor: "text-accent-purple",
    hoverBg: "hover:bg-accent-purple-surface/45",
  },
  {
    to: "/skills",
    label: "Skills",
    icon: Sparkles,
    badge: null,
    activeText: "text-presence-warning",
    activePill: "bg-presence-warning-surface border-presence-warning-border",
    iconColor: "text-presence-warning",
    hoverBg: "hover:bg-presence-warning-surface/50",
  },
  {
    to: "/usage",
    label: "Usage & Quota",
    icon: Gauge,
    badge: null,
    activeText: "text-accent-blue",
    activePill: "bg-accent-blue-surface border-accent-blue-border",
    iconColor: "text-google-blue",
    hoverBg: "hover:bg-accent-blue-surface/45",
  },
  {
    to: "/sync",
    label: "Cloud Sync",
    icon: RefreshCw,
    badge: null,
    activeText: "text-presence-active",
    activePill: "bg-presence-active-surface border-presence-active-border",
    iconColor: "text-presence-active",
    hoverBg: "hover:bg-presence-active-surface/50",
  },
  {
    to: "/settings",
    label: "Settings",
    icon: Settings,
    badge: null,
    activeText: "text-accent-blue",
    activePill: "bg-accent-blue-surface border-accent-blue-border",
    iconColor: "text-accent-blue",
    hoverBg: "hover:bg-accent-blue-surface/45",
  },
];

function getInitials(name, email) {
  const source = (name || email || "U").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export const Sidebar = React.memo(function Sidebar({ onOpenSearch }) {
  const navigate = useNavigate();
  const { openContextMenu } = useContextMenu();
  const { showSuccess } = useToast();
  const { user, driveConnected, offlineGrace, hasActiveSyncJob, signOut } =
    useAuth();
  const { settings } = useSettings();
  const animationsEnabled = settings?.animationsEnabled ?? true;
  const [avatarError, setAvatarError] = React.useState(false);
  const [confirmSignOutOpen, setConfirmSignOutOpen] = React.useState(false);
  const [isSigningOut, setIsSigningOut] = React.useState(false);

  React.useEffect(() => {
    setAvatarError(false);
  }, [user?.picture]);

  const handleSignOutClick = React.useCallback(async () => {
    if (hasActiveSyncJob) {
      setConfirmSignOutOpen(true);
      return;
    }
    setIsSigningOut(true);
    try {
      await signOut();
    } catch {
      // Error toast is handled by AuthProvider.signOut
    } finally {
      setIsSigningOut(false);
    }
  }, [hasActiveSyncJob, signOut]);

  const handleConfirmSignOut = React.useCallback(async () => {
    setIsSigningOut(true);
    try {
      await signOut();
    } catch {
      // Error toast is handled by AuthProvider.signOut
    } finally {
      setIsSigningOut(false);
      setConfirmSignOutOpen(false);
    }
  }, [signOut]);

  const displayName = user?.name || user?.email || "Signed-in User";

  const handleCopyText = React.useCallback(
    async (text, title) => {
      try {
        await navigator.clipboard?.writeText?.(text);
        showSuccess(title, text);
      } catch {
        // Ignore clipboard errors
      }
    },
    [showSuccess],
  );

  const getNavQuickActions = React.useCallback(
    (item) => {
      if (item.to === "/conversations") {
        return [
          {
            id: "nav-conv-active",
            label: "Active Sessions Only",
            icon: Radio,
            onSelect: () => navigate("/conversations?status=active"),
          },
          {
            id: "nav-conv-projects",
            label: "Projects Directory",
            icon: FolderGit2,
            onSelect: () => navigate("/conversations?view=projects"),
          },
        ];
      }
      if (item.to === "/artifacts") {
        return [
          {
            id: "nav-art-split",
            label: "Split Reader View",
            icon: Columns2,
            onSelect: () => navigate("/artifacts?view=split"),
          },
          {
            id: "nav-art-grid",
            label: "Grid View",
            icon: LayoutGrid,
            onSelect: () => navigate("/artifacts?view=grid"),
          },
        ];
      }
      if (item.to === "/skills") {
        return [
          {
            id: "nav-skills-user",
            label: "User Skills Only",
            icon: Sparkles,
            onSelect: () => navigate("/skills?source=user"),
          },
          {
            id: "nav-skills-builtin",
            label: "Built-in Skills Only",
            icon: Sparkles,
            onSelect: () => navigate("/skills?source=builtin"),
          },
        ];
      }
      if (item.to === "/settings") {
        return [
          {
            id: "nav-set-storage",
            label: "Storage Breakdown",
            icon: Settings,
            onSelect: () => navigate("/settings?tab=storage"),
          },
          {
            id: "nav-set-db",
            label: "Database & Maintenance",
            icon: Settings,
            onSelect: () => navigate("/settings?tab=database"),
          },
        ];
      }
      return [];
    },
    [navigate],
  );

  return (
    <aside className="w-64 border-r border-border-subtle bg-card flex flex-col shrink-0 h-full overflow-hidden select-none shadow-2xs [contain:layout_style_paint]">
      {/* Navigation */}
      <div className="flex-1 min-h-0 py-4 px-3 space-y-1 overflow-y-auto">
        {onOpenSearch && (
          <button
            type="button"
            onClick={onOpenSearch}
            onContextMenu={(e) =>
              openContextMenu(
                e,
                [
                  {
                    id: "sidebar-open-search",
                    label: "Open Global Search",
                    icon: Search,
                    shortcut: "⌘K",
                    variant: "accent",
                    onSelect: onOpenSearch,
                  },
                  {
                    id: "sidebar-browse-convs",
                    label: "Browse Conversations",
                    icon: MessageSquare,
                    onSelect: () => navigate("/conversations"),
                  },
                ],
                { label: "Search menu" },
              )
            }
            className="w-full flex items-center justify-between px-3 py-2 mb-2 rounded-lg text-sm font-medium transition-colors bg-accent-blue-surface/50 border border-accent-blue-border/70 text-accent-blue hover:bg-accent-blue-surface group cursor-pointer shadow-2xs"
          >
            <div className="flex items-center gap-3">
              <Search
                className={cn(
                  "h-4 w-4 shrink-0 text-accent-blue",
                  animationsEnabled &&
                    "transition-transform group-hover:scale-105 motion-reduce:transition-none",
                )}
              />
              <span>Search</span>
            </div>
            <kbd className="inline-flex items-center gap-1 rounded border border-accent-blue-border bg-white px-1.5 py-0.5 font-mono text-[10px] text-accent-blue shadow-2xs">
              ⌘K
            </kbd>
          </button>
        )}

        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              state={item.to === "/" ? { explicitHome: true } : undefined}
              onMouseEnter={() => preloadRoute(item.to)}
              onFocus={() => preloadRoute(item.to)}
              onContextMenu={(e) =>
                openContextMenu(
                  e,
                  [
                    {
                      id: `nav-open-${item.to}`,
                      label: `Open ${item.label}`,
                      icon: ExternalLink,
                      variant: "accent",
                      onSelect: () =>
                        navigate(
                          item.to,
                          item.to === "/"
                            ? { state: { explicitHome: true } }
                            : undefined,
                        ),
                    },
                    ...getNavQuickActions(item),
                    { type: "separator" },
                    {
                      id: `nav-copy-${item.to}`,
                      label: "Copy Route Path",
                      icon: Copy,
                      onSelect: () =>
                        handleCopyText(item.to, "Route path copied"),
                    },
                  ],
                  { label: `${item.label} navigation menu` },
                )
              }
              className={({ isActive }) =>
                cn(
                  "relative flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition-colors group",
                  isActive
                    ? item.activeText
                    : cn("text-text-main hover:text-text-main", item.hoverBg),
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "pointer-events-none absolute inset-0 rounded-lg border shadow-2xs",
                      animationsEnabled &&
                        "transition-opacity duration-150 ease-out motion-reduce:transition-none",
                      item.activePill,
                      isActive ? "opacity-100" : "opacity-0",
                    )}
                  />
                  <div className="relative z-10 flex items-center gap-3">
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0",
                        animationsEnabled &&
                          "transition-transform group-hover:scale-105 motion-reduce:transition-none",
                        isActive
                          ? item.iconColor
                          : cn(
                              item.iconColor,
                              "opacity-75 group-hover:opacity-100",
                            ),
                      )}
                    />
                    <span>{item.label}</span>
                  </div>

                  {item.badge && (
                    <span
                      className={cn(
                        "relative z-10 text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full border",
                        item.activePill ||
                          "bg-accent-blue-surface border-accent-blue-border",
                        item.activeText || "text-accent-blue",
                      )}
                    >
                      {item.badge}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          );
        })}
      </div>

      {/* Footer User & Drive Status */}
      <div className="shrink-0 p-3 border-t border-accent-blue-border/60 space-y-2.5 text-xs text-text-muted">
        {offlineGrace && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-presence-warning-border bg-presence-warning-surface px-2.5 py-2 text-[11px] text-presence-warning leading-snug"
          >
            <WifiOff className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <span>Offline mode — local hub active; Drive sync paused</span>
          </div>
        )}

        {user ? (
          <div
            onContextMenu={(e) =>
              openContextMenu(
                e,
                [
                  {
                    id: "sidebar-user-sync",
                    label: "Open Cloud Sync",
                    icon: Cloud,
                    onSelect: () => navigate("/sync"),
                  },
                  {
                    id: "sidebar-user-settings",
                    label: "Cloud & Auth Settings",
                    icon: Settings,
                    onSelect: () => navigate("/settings?tab=cloud"),
                  },
                  ...(user.email
                    ? [
                        {
                          id: "sidebar-copy-email",
                          label: "Copy Account Email",
                          icon: Copy,
                          onSelect: () =>
                            handleCopyText(user.email, "Email copied"),
                        },
                      ]
                    : []),
                  { type: "separator" },
                  {
                    id: "sidebar-sign-out",
                    label: "Sign Out",
                    icon: LogOut,
                    variant: "destructive",
                    disabled: isSigningOut,
                    onSelect: handleSignOutClick,
                  },
                ],
                { label: "Account menu" },
              )
            }
            className="space-y-2 rounded-xl border border-accent-blue-border/65 bg-accent-blue-surface/30 p-2.5"
          >
            <div className="flex items-center gap-2.5 px-1">
              {user.picture && !avatarError ? (
                <img
                  src={user.picture}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarError(true)}
                  className="h-8 w-8 rounded-full object-cover border border-border-subtle shrink-0"
                />
              ) : (
                <div
                  aria-label={displayName}
                  className="h-8 w-8 rounded-full bg-accent-blue-surface border border-accent-blue-border text-accent-blue font-semibold text-xs flex items-center justify-center shrink-0"
                >
                  {getInitials(user.name, user.email)}
                </div>
              )}

              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-text-main truncate">
                  {displayName}
                </p>
                {user.email && (
                  <p className="text-[11px] text-text-muted truncate">
                    {user.email}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 px-1">
              <NavLink
                to="/sync"
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-text-muted hover:text-text-main transition-colors"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-2 w-2 rounded-full shrink-0",
                    driveConnected ? "bg-presence-active" : "bg-text-muted",
                  )}
                />
                <span>
                  {driveConnected ? "Drive connected" : "Drive disconnected"}
                </span>
              </NavLink>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                title="Sign out"
                onClick={handleSignOutClick}
                disabled={isSigningOut}
                className="h-7 px-2 text-[11px] text-text-muted hover:text-presence-destructive"
              >
                <LogOut className="h-3.5 w-3.5 mr-1" />
              </Button>
            </div>
          </div>
        ) : (
          <div className="px-1 py-1 flex items-center justify-between">
            <span className="text-[14px] font-medium">
              <b>Antigravity Toolbox</b> v1
            </span>
          </div>
        )}
      </div>

      <Dialog open={confirmSignOutOpen} onOpenChange={setConfirmSignOutOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Active sync job in progress</DialogTitle>
            <DialogDescription>
              A Google Drive backup or restore job is currently running. Signing
              out now will interrupt the active sync job.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmSignOutOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isSigningOut}
              onClick={handleConfirmSignOut}
            >
              Sign out anyway
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </aside>
  );
});
