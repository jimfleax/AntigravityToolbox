import * as React from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../components/ui/card.jsx';
import { Badge } from '../components/ui/badge.jsx';
import { Input } from '../components/ui/input.jsx';
import { Button } from '../components/ui/button.jsx';
import { Settings, Terminal, Database, Sliders, HardDrive } from 'lucide-react';

export function SettingsPage() {
  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">System Settings</h1>
          <Badge variant="secondary" className="text-xs">Configuration</Badge>
        </div>
        <p className="text-xs text-slate-500">
          Configure CLI discovery roots, database paths, and external terminal emulators
        </p>
      </div>

      <div className="space-y-4">
        <Card className="bg-white border-[#dadce0]">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-[#1a73e8]" />
              <CardTitle className="text-sm text-slate-900">Storage & SQLite Database</CardTitle>
            </div>
            <CardDescription className="text-xs text-slate-500">
              Antigravity database location and full-text search index state.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <label className="text-xs font-medium text-slate-700 block mb-1">
                App Data Directory
              </label>
              <Input
                readOnly
                value="~/.gemini/antigravity-cli"
                className="font-mono text-xs bg-[#f8f9fa] border-[#dadce0] text-slate-600"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700 block mb-1">
                SQLite Index Path
              </label>
              <Input
                readOnly
                value="~/.gemini/antigravity-cli/conversations.db"
                className="font-mono text-xs bg-[#f8f9fa] border-[#dadce0] text-slate-600"
              />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border-[#dadce0]">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-[#137333]" />
              <CardTitle className="text-sm text-slate-900">Terminal & CLI Integration</CardTitle>
            </div>
            <CardDescription className="text-xs text-slate-500">
              Settings for launching terminal sessions when clicking "Resume in Terminal".
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <label className="text-xs font-medium text-slate-700 block mb-1">
                Default CLI Command
              </label>
              <Input
                readOnly
                value="agy --conversation <id>"
                className="font-mono text-xs bg-[#f8f9fa] border-[#dadce0] text-slate-600"
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
