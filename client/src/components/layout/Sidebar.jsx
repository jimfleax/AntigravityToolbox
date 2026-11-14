import * as React from 'react';
import { NavLink } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { fetchStats } from '../../api/conversations.js';
import {
  LayoutDashboard,
  MessageSquare,
  RefreshCw,
  Settings,
  Radio,
  ExternalLink
} from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { Badge } from '../ui/badge.jsx';

export function Sidebar() {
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
            <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#34a853]"></span>
            </span>
          )}
        </div>
        <div>
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-sm tracking-tight text-slate-900">Antigravity</span>
            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-blue-50 text-[#1a73e8] font-bold border border-blue-200">
              HUB
            </span>
          </div>
          <p className="text-[11px] text-slate-500 font-normal">Session Intelligence</p>
        </div>
      </div>

      {/* Navigation */}
      <div className="flex-1 py-4 px-3 space-y-1">
        <div className="px-3 pb-2 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
          Navigation
        </div>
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
                    : 'text-slate-600 hover:text-slate-900 hover:bg-[#f1f3f4]'
                )
              }
            >
              <div className="flex items-center gap-3">
                <Icon className="h-4 w-4 shrink-0 transition-transform group-hover:scale-105" />
                <span>{item.label}</span>
              </div>

              {item.badge && (
                <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded-full bg-[#f1f3f4] text-slate-700">
                  {item.badge}
                </span>
              )}

              {item.upcoming && (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200">
                  Soon
                </span>
              )}
            </NavLink>
          );
        })}
      </div>

      {/* Active Presence Banner */}
      {activeLocks > 0 && (
        <div className="mx-3 mb-3 p-3 rounded-lg border border-[#ceead6] bg-[#e6f4ea] text-[#137333]">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Radio className="h-3.5 w-3.5 animate-pulse text-[#34a853]" />
            <span>Active Sessions</span>
          </div>
          <p className="text-[11px] text-[#137333]/90 mt-1">
            {activeLocks} session{activeLocks > 1 ? 's' : ''} currently held by IDE/CLI lock.
          </p>
        </div>
      )}

      {/* Footer System Info */}
      <div className="p-4 border-t border-[#dadce0] flex items-center justify-between text-xs text-slate-500">
        <span className="font-mono text-[11px]">agy-cli v1.0.0</span>
        <span className="flex items-center gap-1.5 text-[11px] text-slate-600">
          <span className="h-2 w-2 rounded-full bg-[#34a853] inline-block"></span>
          Connected
        </span>
      </div>
    </aside>
  );
}
