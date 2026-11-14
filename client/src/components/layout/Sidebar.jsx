import { NavLink } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { fetchStats } from '../../api/conversations.js';
import {
  LayoutDashboard,
  MessageSquare,
  RefreshCw,
  Settings,
  Search
} from 'lucide-react';
import { cn } from '../../lib/utils.js';

export function Sidebar({ onOpenSearch }) {
  const { data: stats } = useQuery({
    queryKey: ['stats'],
    queryFn: fetchStats,
    refetchInterval: 5000
  });

  const activeLocks = stats?.active_presence_count || 0;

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
      badge: stats?.total_conversations ? String(stats.total_conversations) : null
    },
    {
      to: '/sync',
      label: 'Cloud Sync',
      icon: RefreshCw,
      upcoming: true
    },
    {
      to: '/settings',
      label: 'Settings',
      icon: Settings,
      upcoming: true
    }
  ];

  return (
    <aside className="w-64 border-r border-[#dadce0] bg-white flex flex-col shrink-0 h-screen sticky top-0 select-none shadow-xs">
      {/* Brand Header */}
      <div className="h-16 flex items-center gap-3 px-5 border-b border-[#dadce0]">
        <div className="relative">
          <img
            src="/antigravity-icon.png"
            alt="Antigravity Logo"
            className="h-8 w-8 object-contain rounded-md"
          />
          {activeLocks > 0 && (
            <span className="absolute -top-1 -right-1 inline-flex rounded-full h-2.5 w-2.5 bg-[#34a853]"></span>
          )}
        </div>
        <div>
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-sm tracking-tight text-slate-900">Antigravity</span>
          </div>
          <p className="text-[11px] text-slate-600 font-normal">Session Manager</p>
        </div>
      </div>

      {/* Navigation */}
      <div className="flex-1 py-4 px-3 space-y-1">
        <div className="px-3 pb-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
          Navigation
        </div>

        {onOpenSearch && (
          <button
            onClick={onOpenSearch}
            className="w-full flex items-center justify-between px-3 py-2 mb-1 rounded-lg text-sm font-medium transition-all text-slate-700 hover:text-slate-900 hover:bg-[#f1f3f4] group cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <Search className="h-4 w-4 shrink-0 text-slate-500 group-hover:text-[#1a73e8] transition-transform group-hover:scale-105" />
              <span>Search</span>
            </div>
            <kbd className="inline-flex items-center gap-1 rounded border border-[#dadce0] bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600 shadow-xs">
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
                  'flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition-all group',
                  isActive
                    ? 'bg-[#e8f0fe] text-[#1a73e8] border border-[#d2e3fc] font-semibold'
                    : 'text-slate-700 hover:text-slate-900 hover:bg-[#f1f3f4]'
                )
              }
            >
              <div className="flex items-center gap-3">
                <Icon className="h-4 w-4 shrink-0 transition-transform group-hover:scale-105" />
                <span>{item.label}</span>
              </div>

              {item.badge && (
                <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-[#f1f3f4] text-slate-800">
                  {item.badge}
                </span>
              )}

              {item.upcoming && (
                <span className="text-[10px] font-mono font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                  Soon
                </span>
              )}
            </NavLink>
          );
        })}
      </div>

      {/* Footer System Info */}
      <div className="p-4 border-t border-[#dadce0] flex items-center justify-between text-xs text-slate-500">
        <span className="text-[14px] font-medium"><b>Antigravity Conversations</b> v1</span>
      </div>
    </aside>
  );
}
