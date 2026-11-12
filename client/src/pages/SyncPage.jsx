import * as React from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../components/ui/card.jsx';
import { Badge } from '../components/ui/badge.jsx';
import { RefreshCw, Cloud, ShieldCheck, Zap } from 'lucide-react';

export function SyncPage() {
  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <h1 className="text-2xl font-bold tracking-tight text-white">Cloud & Multi-Machine Sync</h1>
          <Badge variant="purple" className="text-xs">Upcoming</Badge>
        </div>
        <p className="text-xs text-slate-400">
          Seamlessly sync conversation state, brain artifacts, and context between development workstations
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader>
            <div className="p-2 rounded-lg bg-blue-600/10 text-blue-400 border border-blue-500/20 w-fit mb-2">
              <Cloud className="h-5 w-5" />
            </div>
            <CardTitle className="text-sm">Peer-to-Peer Sync</CardTitle>
            <CardDescription className="text-xs">
              Direct local network synchronization between your laptop and workstation without cloud storage.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <div className="p-2 rounded-lg bg-emerald-600/10 text-emerald-400 border border-emerald-500/20 w-fit mb-2">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <CardTitle className="text-sm">End-to-End Encrypted</CardTitle>
            <CardDescription className="text-xs">
              Client-side cryptographic keys ensure proprietary code and project transcripts remain private.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <div className="p-2 rounded-lg bg-purple-600/10 text-purple-400 border border-purple-500/20 w-fit mb-2">
              <Zap className="h-5 w-5" />
            </div>
            <CardTitle className="text-sm">Delta Merging</CardTitle>
            <CardDescription className="text-xs">
              Fast, incremental JSONL chunk synchronization with zero data loss or merge conflicts.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>

      <Card className="p-6 border-dashed border-[#2e3343] bg-transparent text-center">
        <RefreshCw className="h-8 w-8 text-slate-500 mx-auto mb-2 animate-spin-slow" />
        <h4 className="text-sm font-semibold text-slate-300">Phase 6 Feature</h4>
        <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
          Cloud sync engine will be introduced in the next Antigravity milestone. Stay tuned!
        </p>
      </Card>
    </div>
  );
}
