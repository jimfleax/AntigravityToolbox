import { Card, CardHeader, CardTitle, CardDescription } from '../components/ui/card.jsx';
import { Badge } from '../components/ui/badge.jsx';
import { RefreshCw, Cloud, ShieldCheck, Zap } from 'lucide-react';

export function SyncPage() {
  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <h1 className="text-2xl font-bold tracking-tight text-text-main">Cloud & Multi-Machine Sync</h1>
          <Badge variant="purple" className="text-xs">Upcoming</Badge>
        </div>
        <p className="text-xs text-text-muted mt-1">
          Seamlessly sync conversation state, brain artifacts, and context between development workstations
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="bg-card border-border-subtle hover:shadow-md transition-all">
          <CardHeader>
            <div className="p-2 rounded-lg bg-accent-blue-surface text-accent-blue border border-accent-blue-border w-fit mb-2">
              <Cloud className="h-5 w-5" />
            </div>
            <CardTitle className="text-sm text-text-main">Peer-to-Peer Sync</CardTitle>
            <CardDescription className="text-xs text-text-muted">
              Direct local network synchronization between your laptop and workstation without cloud storage.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card className="bg-card border-border-subtle hover:shadow-md transition-all">
          <CardHeader>
            <div className="p-2 rounded-lg bg-presence-active-surface text-presence-active border border-presence-active-border w-fit mb-2">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <CardTitle className="text-sm text-text-main">End-to-End Encrypted</CardTitle>
            <CardDescription className="text-xs text-text-muted">
              Client-side cryptographic keys ensure proprietary code and project transcripts remain private.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card className="bg-card border-border-subtle hover:shadow-md transition-all">
          <CardHeader>
            <div className="p-2 rounded-lg bg-accent-purple-surface text-accent-purple border border-accent-purple-border w-fit mb-2">
              <Zap className="h-5 w-5" />
            </div>
            <CardTitle className="text-sm text-text-main">Delta Merging</CardTitle>
            <CardDescription className="text-xs text-text-muted">
              Fast, incremental JSONL chunk synchronization with zero data loss or merge conflicts.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>

      <Card className="p-8 border-dashed border-border-subtle bg-card text-center">
        <RefreshCw className="h-8 w-8 text-text-muted mx-auto mb-2 animate-spin-slow" />
        <h4 className="text-sm font-semibold text-text-main">Phase 6 Feature</h4>
        <p className="text-xs text-text-muted mt-1 max-w-md mx-auto">
          Cloud syncing functionality will be introduced in an upcoming release. Local storage remains 100% active and indexed.
        </p>
      </Card>
    </div>
  );
}
