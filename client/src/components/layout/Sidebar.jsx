import * as React from 'react';
import { NavLink } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  LayoutDashboard,
  MessageSquare,
  Layers,
  Sparkles,
  RefreshCw,
  Settings,
  Search,
  LogOut,
  WifiOff
} from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { useAuth } from '../../hooks/useAuth.jsx';
import { Button } from '../ui/button.jsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '../ui/dialog.jsx';

function getInitials(name, email) {
  const source = (name || email || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function Sidebar({ onOpenSearch }) {
  const { user, driveConnected, offlineGrace, hasActiveSyncJob, signOut } = useAuth();
  const [avatarError, setAvatarError] = React.useState(false);
  const [confirmSignOutOpen, setConfirmSignOutOpen] = React.useState(false);
  const [isSigningOut, setIsSigningOut] = React.useState(false);

  React.useEffect(() => {
    setAvatarError(false);
  }, [user?.picture]);

  const navItems = [
    {
      to: '/',
      label: 'Home',
      icon: LayoutDashboard,
      end: true
    },
    {
      to: '/conversations',
      label: 'Conversations',
      icon: MessageSquare,
      badge: null
    },
    {
      to: '/artifacts',
      label: 'Artifacts',
      icon: Layers,
      badge: null
    },
    {
      to: '/skills',
      label: 'Skills',
      icon: Sparkles,
      badge: null
    },
    {
      to: '/sync',
      label: 'Cloud Sync',
      icon: RefreshCw,
      badge: null
    },
    {
      to: '/settings',
      label: 'Settings',
      icon: Settings,
      badge: null
    }
  ];

  const handleSignOutClick = async () => {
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
  };

  const handleConfirmSignOut = async () => {
    setIsSigningOut(true);
    try {
      await signOut();
    } catch {
      // Error toast is handled by AuthProvider.signOut
    } finally {
      setIsSigningOut(false);
      setConfirmSignOutOpen(false);
    }
  };

  const displayName = user?.name || user?.email || 'Signed-in User';

  return (
    <aside className="w-64 border-r border-border-subtle bg-card flex flex-col shrink-0 h-screen sticky top-0 select-none shadow-xs">
      {/* Brand Header */}
      <div className="h-16 flex items-center gap-3 px-5 border-b border-border-subtle">
        <div className="relative">
          <img
            src="/icon-192x192.png"
            alt="Antigravity Logo"
            className="h-8 w-8 object-contain rounded-md"
          />
        </div>
        <div>
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-sm tracking-tight text-text-main">Antigravity Toolbox</span>
          </div>
          <p className="text-[11px] text-text-muted font-normal">v1</p>
        </div>
      </div>

      {/* Navigation */}
      <div className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
        <div className="px-3 pb-2 text-[10px] font-bold text-text-muted uppercase tracking-wider">
          Navigation
        </div>

        {onOpenSearch && (
          <button
            onClick={onOpenSearch}
            className="w-full flex items-center justify-between px-3 py-2 mb-1 rounded-lg text-sm font-medium transition-all text-text-main hover:text-text-main hover:bg-surface-hover group cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Search className="h-4 w-4 shrink-0 text-text-muted group-hover:text-accent-blue transition-transform group-hover:scale-105" />
              <span>Search</span>
            </div>
            <kbd className="inline-flex items-center gap-1 rounded border border-border-subtle bg-card px-1.5 py-0.5 font-mono text-[10px] text-text-muted shadow-xs">
              ⌘K
            </kbd>
          </button>
        )}

        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'relative flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition-colors group',
                  isActive
                    ? 'text-accent-blue font-semibold'
                    : 'text-text-main hover:text-text-main hover:bg-surface-hover'
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.div
                      layoutId="sidebarActiveIndicator"
                      className="absolute inset-0 rounded-lg bg-accent-blue-surface border border-accent-blue-border"
                      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                    />
                  )}
                  <div className="relative z-10 flex items-center gap-3">
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0 transition-transform group-hover:scale-105',
                        isActive
                          ? 'text-accent-blue'
                          : 'text-text-muted group-hover:text-text-main'
                      )}
                    />
                    <span>{item.label}</span>
                  </div>

                  {item.badge && (
                    <span className="relative z-10 text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-surface-hover text-text-main">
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
      <div className="p-3 border-t border-border-subtle space-y-2.5 text-xs text-text-muted">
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
          <div className="space-y-2">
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
                <p className="text-xs font-semibold text-text-main truncate">{displayName}</p>
                {user.email && (
                  <p className="text-[11px] text-text-muted truncate">{user.email}</p>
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
                    'h-2 w-2 rounded-full shrink-0',
                    driveConnected ? 'bg-presence-active' : 'bg-text-muted'
                  )}
                />
                <span>{driveConnected ? 'Drive connected' : 'Drive disconnected'}</span>
              </NavLink>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleSignOutClick}
                disabled={isSigningOut}
                className="h-7 px-2 text-[11px] text-text-muted hover:text-presence-destructive"
              >
                <LogOut className="h-3.5 w-3.5 mr-1" />
                Sign out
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
              A Google Drive backup or restore job is currently running. Signing out now will interrupt the active sync job.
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
}
