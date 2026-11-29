import * as React from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { PageLayout } from '../components/layout/PageLayout.jsx';
import { Button } from '../components/ui/button.jsx';
import { useToast } from '../components/ui/toast.jsx';
import { useSettings } from '../hooks/useSettings.js';
import { cn } from '../lib/utils.js';

import { TerminalSettingsTab } from '../components/settings/TerminalSettingsTab.jsx';
import { StorageBreakdownTab } from '../components/settings/StorageBreakdownTab.jsx';
import { StorageMaintenanceTab } from '../components/settings/StorageMaintenanceTab.jsx';
import { ReadingDefaultsTab } from '../components/settings/ReadingDefaultsTab.jsx';
import { PollingPerformanceTab } from '../components/settings/PollingPerformanceTab.jsx';
import { CloudAuthSettingsTab } from '../components/settings/CloudAuthSettingsTab.jsx';

import {
  Settings,
  Terminal,
  HardDrive,
  Database,
  BookOpen,
  Activity,
  Cloud,
  RotateCcw,
  Download,
  Upload
} from 'lucide-react';

const SETTINGS_TABS = [
  { id: 'terminal', label: 'Terminal & CLI', icon: Terminal },
  { id: 'storage', label: 'Storage', icon: HardDrive },
  { id: 'database', label: 'Database & Maintenance', icon: Database },
  { id: 'reading', label: 'Reading Defaults', icon: BookOpen },
  { id: 'polling', label: 'Live Polling', icon: Activity },
  { id: 'cloud', label: 'Cloud & Auth', icon: Cloud }
];

export function SettingsPage() {
  const [searchParams] = useSearchParams();
  const initialTabParam = searchParams.get('tab');
  const [activeTab, setActiveTab] = React.useState(() =>
    SETTINGS_TABS.some((t) => t.id === initialTabParam) ? initialTabParam : 'terminal'
  );
  const { resetDefaults, exportSettingsJson, importSettingsJson } = useSettings();
  const { showSuccess, showError } = useToast();
  const fileInputRef = React.useRef(null);

  const handleResetDefaults = () => {
    resetDefaults();
    showSuccess('Defaults Restored', 'All client preferences have been reset to factory defaults');
  };

  const handleExport = () => {
    try {
      exportSettingsJson();
      showSuccess('Settings Exported', 'Configuration saved to JSON file');
    } catch {
      showError('Export Failed', 'Unable to generate settings JSON file');
    }
  };

  const handleImportFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result;
      if (typeof content === 'string') {
        const res = importSettingsJson(content);
        if (res.success) {
          showSuccess('Settings Imported', 'Client preferences updated successfully');
        } else {
          showError('Import Error', res.error || 'Failed to parse settings JSON');
        }
      }
    };
    reader.onerror = () => {
      showError('File Read Error', 'Could not read chosen file');
    };
    reader.readAsText(file);
    // Reset file input so same file can be selected again
    e.target.value = '';
  };

  return (
    <PageLayout size="narrow">
      {/* 1. Header with unified icon and description */}
      <PageLayout.Header
        title="System Settings"
        icon={Settings}
        description="Configure CLI discovery roots, database maintenance, reading defaults, and terminal launcher"
      />

      {/* 2. Standardized Category Sliding Pill Bar */}
      <div className="relative inline-flex p-1 rounded-xl bg-surface-hover border border-border-subtle shadow-xs w-full overflow-x-auto scrollbar-none">
        {SETTINGS_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          const Icon = tab.icon;

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'relative flex-1 min-w-[120px] flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer select-none whitespace-nowrap',
                isActive
                  ? 'text-accent-blue font-bold'
                  : 'text-text-muted hover:text-text-main'
              )}
              aria-pressed={isActive}
            >
              {isActive && (
                <motion.div
                  layoutId="settingsActiveTabPill"
                  className="absolute inset-0 rounded-lg bg-card shadow-xs border border-border-subtle/50"
                  transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                />
              )}
              <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" />
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 3. Animated Tab Content Panels */}
      <div className="min-h-[420px]">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
          >
            {activeTab === 'terminal' && <TerminalSettingsTab />}
            {activeTab === 'storage' && <StorageBreakdownTab />}
            {activeTab === 'database' && <StorageMaintenanceTab />}
            {activeTab === 'reading' && <ReadingDefaultsTab />}
            {activeTab === 'polling' && <PollingPerformanceTab />}
            {activeTab === 'cloud' && <CloudAuthSettingsTab />}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* 4. Bottom Global Actions Footer */}
      <div className="p-4 rounded-xl bg-card border border-border-subtle shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleResetDefaults}
          className="gap-1.5 text-text-muted hover:text-presence-destructive cursor-pointer w-full sm:w-auto"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset All Defaults</span>
        </Button>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          {/* Hidden File Input for Settings Import */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
          />

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            className="gap-1.5 cursor-pointer flex-1 sm:flex-initial"
          >
            <Upload className="h-3.5 w-3.5 text-accent-purple" />
            <span>Import JSON</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExport}
            className="gap-1.5 cursor-pointer flex-1 sm:flex-initial"
          >
            <Download className="h-3.5 w-3.5 text-accent-blue" />
            <span>Export JSON</span>
          </Button>
        </div>
      </div>
    </PageLayout>
  );
}

export default SettingsPage;
