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
    <aside className="w-64 border-r border-[#2e3343] bg-[#16181e] flex flex-col shrink-0 h-screen sticky top-0 select-none">
      {/* Brand Header */}
      <div className="h-16 flex items-center gap-3 px-5 border-b border-[#2e3343]">
        <div className="relative">
          <img
            src="/antigravity-icon.png"
            alt="Antigravity Logo"
            className="h-8 w-8 object-contain rounded-md"
          />
          {activeLocks > 0 && (
            <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
            </span>
          )}
        </div>
        <div>
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-sm tracking-tight text-white">Antigravity</span>
            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-blue-600/20 text-blue-400 font-semibold border border-blue-500/30">
              HUB
            </span>
          </div>
          <p className="text-[11px] text-slate-400 font-normal">Session Intelligence</p>
        </div>
      </div>

      {/* Navigation */}
      <div className="flex-1 py-4 px-3 space-y-1">
        <div className="px-3 pb-2 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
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
                    ? 'bg-blue-600/15 text-blue-400 border border-blue-500/20'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-[#1a1c23]'
                )
              }
            >
              <div className="flex items-center gap-3">
                <Icon className="h-4 w-4 shrink-0 transition-transform group-hover:scale-105" />
                <span>{item.label}</span>
              </div>

              {item.badge && (
                <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded-full bg-[#222530] text-slate-300">
                  {item.badge}
                </span>
              )}

              {item.upcoming && (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700/50">
                  Soon
                </span>
              )}
            </NavLink>
          );
        })}
      </div>

      {/* Active Presence Banner */}
      {activeLocks > 0 && (
        <div className="mx-3 mb-3 p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-300">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Radio className="h-3.5 w-3.5 animate-pulse text-emerald-400" />
            <span>Active Sessions</span>
          </div>
          <p className="text-[11px] text-emerald-200/80 mt-1">
            {activeLocks} session{activeLocks > 1 ? 's' : ''} currently held by IDE/CLI lock.
          </p>
        </div>
      )}

      {/* Footer System Info */}
      <div className="p-4 border-t border-[#2e3343] flex items-center justify-between text-xs text-slate-500">
        <span className="font-mono text-[11px]">agy-cli v1.0.0</span>
        <span className="flex items-center gap-1 text-[11px] text-slate-400">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 inline-block"></span>
          Connected
        </span>
      </div>
    </aside>
  );
}
