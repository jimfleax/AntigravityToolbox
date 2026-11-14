import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchStats } from '../../api/conversations.js';
import { Search, Radio, Sparkles, Terminal } from 'lucide-react';
import { Badge } from '../ui/badge.jsx';

export function Header({ onOpenSearch }) {
  const { data: stats } = useQuery({
    queryKey: ['stats'],
    queryFn: fetchStats,
    refetchInterval: 5000
  });

  const activeLocks = stats?.active_presence_count || 0;
  const totalTurns = stats?.total_steps || 0;

  return (
    <header className="h-16 border-b border-[#dadce0] bg-white/90 backdrop-blur-md sticky top-0 z-30 px-6 flex items-center justify-between gap-4 shadow-xs">
      {/* Quick Search Bar Trigger */}
      <button
        onClick={onOpenSearch}
        className="flex items-center gap-3 px-3.5 py-1.5 rounded-lg border border-[#dadce0] bg-[#f1f3f4] hover:bg-[#e8eaed] hover:border-slate-300 transition-all text-slate-500 hover:text-slate-800 text-xs w-full max-w-md cursor-pointer group shadow-inner"
      >
        <Search className="h-4 w-4 text-slate-400 group-hover:text-[#1a73e8] transition-colors" />
        <span className="flex-1 text-left">Search conversations, code, turns...</span>
        <kbd className="inline-flex items-center gap-1 rounded border border-[#dadce0] bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500 shadow-xs">
          ⌘K
        </kbd>
      </button>

      {/* Right Quick Stats & Presence */}
      <div className="flex items-center gap-3 shrink-0">
        {activeLocks > 0 && (
          <div className="flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#e6f4ea] border border-[#ceead6] text-[#137333] text-xs font-medium">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#34a853]"></span>
            </span>
            <span>{activeLocks} Active Lock{activeLocks > 1 ? 's' : ''}</span>
          </div>
        )}

        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 border-l border-[#dadce0] pl-4 font-mono">
          <span>{totalTurns.toLocaleString()} turns indexed</span>
        </div>
      </div>
    </header>
  );
}
