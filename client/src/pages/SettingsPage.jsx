import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../components/ui/card.jsx';
import { Input } from '../components/ui/input.jsx';
import { Terminal, Database } from 'lucide-react';

export function SettingsPage() {
  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-text-main mb-1">System Settings</h1>
        <p className="text-xs text-text-muted mt-1">
          Configure CLI discovery roots, database paths, and external terminal emulators
        </p>
      </div>

      <div className="space-y-4">
        <Card className="bg-card border-border-subtle">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-accent-blue" />
              <CardTitle className="text-sm text-text-main">Storage & SQLite Database</CardTitle>
            </div>
            <CardDescription className="text-xs text-text-muted">
              Antigravity database location and full-text search index state.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <label className="text-xs font-medium text-text-main block mb-1">
                App Data Directory
              </label>
              <Input
                readOnly
                value="~/.gemini/antigravity-cli"
                className="font-mono text-xs bg-canvas border-border-subtle text-text-main font-medium"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-text-main block mb-1">
                SQLite Index Path
              </label>
              <Input
                readOnly
                value="~/.gemini/antigravity-cli/conversations.db"
                className="font-mono text-xs bg-canvas border-border-subtle text-text-main font-medium"
              />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border-subtle">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-presence-active" />
              <CardTitle className="text-sm text-text-main">Terminal & CLI Integration</CardTitle>
            </div>
            <CardDescription className="text-xs text-text-muted">
              Settings for launching terminal sessions when clicking "Resume in Terminal".
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <label className="text-xs font-medium text-text-main block mb-1">
                Default CLI Command
              </label>
              <Input
                readOnly
                value="agy --conversation <id>"
                className="font-mono text-xs bg-canvas border-border-subtle text-text-main font-medium"
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
