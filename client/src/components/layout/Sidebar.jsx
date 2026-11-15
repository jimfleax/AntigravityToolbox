import { NavLink } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  LayoutDashboard,
  MessageSquare,
  Layers,
  Sparkles,
  RefreshCw,
  Settings,
  Search
} from 'lucide-react';
import { cn } from '../../lib/utils.js';

export function Sidebar({ onOpenSearch }) {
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
            <span className="font-semibold text-sm tracking-tight text-text-main">Antigravity Conversations</span>
          </div>
          <p className="text-[11px] text-text-muted font-normal">v1</p>
        </div>
      </div>

      {/* Navigation */}
      <div className="flex-1 py-4 px-3 space-y-1">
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

      {/* Footer System Info */}
      <div className="p-4 border-t border-border-subtle flex items-center justify-between text-xs text-text-muted">
        <span className="text-[14px] font-medium"><b>Antigravity Conversations</b> v1</span>
      </div>
    </aside>
  );
}
