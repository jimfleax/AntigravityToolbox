import * as React from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../components/ui/card.jsx';
import { Badge } from '../components/ui/badge.jsx';
import { RefreshCw, Cloud, ShieldCheck, Zap } from 'lucide-react';

export function SyncPage() {
  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Cloud & Multi-Machine Sync</h1>
          <Badge variant="purple" className="text-xs">Upcoming</Badge>
        </div>
        <p className="text-xs text-slate-500">
          Seamlessly sync conversation state, brain artifacts, and context between development workstations
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="bg-white border-[#dadce0] hover:shadow-md transition-all">
          <CardHeader>
            <div className="p-2 rounded-lg bg-blue-50 text-[#1a73e8] border border-blue-200 w-fit mb-2">
              <Cloud className="h-5 w-5" />
            </div>
            <CardTitle className="text-sm text-slate-900">Peer-to-Peer Sync</CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Direct local network synchronization between your laptop and workstation without cloud storage.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card className="bg-white border-[#dadce0] hover:shadow-md transition-all">
          <CardHeader>
            <div className="p-2 rounded-lg bg-[#e6f4ea] text-[#137333] border border-[#ceead6] w-fit mb-2">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <CardTitle className="text-sm text-slate-900">End-to-End Encrypted</CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Client-side cryptographic keys ensure proprietary code and project transcripts remain private.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card className="bg-white border-[#dadce0] hover:shadow-md transition-all">
          <CardHeader>
            <div className="p-2 rounded-lg bg-purple-50 text-purple-700 border border-purple-200 w-fit mb-2">
              <Zap className="h-5 w-5" />
            </div>
            <CardTitle className="text-sm text-slate-900">Delta Merging</CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Fast, incremental JSONL chunk synchronization with zero data loss or merge conflicts.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>

      <Card className="p-8 border-dashed border-[#dadce0] bg-white text-center">
        <RefreshCw className="h-8 w-8 text-slate-400 mx-auto mb-2 animate-spin-slow" />
        <h4 className="text-sm font-semibold text-slate-800">Phase 6 Feature</h4>
        <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
          Cloud syncing functionality will be introduced in an upcoming release. Local storage remains 100% active and indexed.
        </p>
      </Card>
    </div>
  );
}
