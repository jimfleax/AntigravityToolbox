import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Cloud, KeyRound, Trash2, AlertCircle, RefreshCw } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card.jsx';
import { Button } from '../ui/button.jsx';
import { Badge } from '../ui/badge.jsx';
import { Input } from '../ui/input.jsx';
import { useToast } from '../ui/toast.jsx';
import { useAuth } from '../../hooks/useAuth.jsx';
import { CloudAuthSettingsSkeleton } from './SettingsSkeletons.jsx';
import {
  fetchSyncConfig,
  pruneRollbackSnapshots,
  updateSyncConfig
} from '../../api/sync.js';

export function CloudAuthSettingsTab() {
  const { authConfig, isConfigLoading, saveOAuthConfig, clearOAuthConfig } = useAuth();
  const { showSuccess, showError } = useToast();
  const queryClient = useQueryClient();

  const [clientId, setClientId] = React.useState('');
  const [clientSecret, setClientSecret] = React.useState('');
  const [savingOAuth, setSavingOAuth] = React.useState(false);

  const syncConfigQuery = useQuery({
    queryKey: ['sync', 'config'],
    queryFn: fetchSyncConfig,
    retry: false
  });

  const [maxAgeDays, setMaxAgeDays] = React.useState('7');
  const [keepLastN, setKeepLastN] = React.useState('5');
  const [savingRetention, setSavingRetention] = React.useState(false);
  const [pruning, setPruning] = React.useState(false);
  const [pruneSummary, setPruneSummary] = React.useState(null);

  React.useEffect(() => {
    if (syncConfigQuery.data) {
      if (syncConfigQuery.data.rollbackMaxAgeDays !== undefined) {
        setMaxAgeDays(String(syncConfigQuery.data.rollbackMaxAgeDays));
      }
      if (syncConfigQuery.data.rollbackKeepLastN !== undefined) {
        setKeepLastN(String(syncConfigQuery.data.rollbackKeepLastN));
      }
    }
  }, [syncConfigQuery.data]);

  async function handleSaveOAuth(e) {
    e.preventDefault();
    const trimmedId = clientId.trim();
    if (!trimmedId) {
      showError('Validation Error', 'Google OAuth Client ID is required.');
      return;
    }
    setSavingOAuth(true);
    try {
      await saveOAuthConfig({
        clientId: trimmedId,
        clientSecret: clientSecret.trim() || undefined
      });
      setClientId('');
      setClientSecret('');
      showSuccess('OAuth Override Saved', 'Custom Google OAuth credentials are now active.');
    } catch (err) {
      showError('Save Failed', err?.message || 'Could not save OAuth override.');
    } finally {
      setSavingOAuth(false);
    }
  }

  async function handleClearOAuth() {
    setSavingOAuth(true);
    try {
      await clearOAuthConfig();
      showSuccess('Override Cleared', 'Reverted to environment or built-in OAuth credentials.');
    } catch (err) {
      showError('Clear Failed', err?.message || 'Could not clear OAuth override.');
    } finally {
      setSavingOAuth(false);
    }
  }

  async function handleSaveRetention(e) {
    e.preventDefault();
    const parsedAge = Number.parseInt(maxAgeDays, 10);
    const parsedKeep = Number.parseInt(keepLastN, 10);
    if (!Number.isInteger(parsedAge) || parsedAge < 1 || parsedAge > 365) {
      showError('Validation Error', 'Max Rollback Age must be between 1 and 365 days.');
      return;
    }
    if (!Number.isInteger(parsedKeep) || parsedKeep < 1 || parsedKeep > 100) {
      showError('Validation Error', 'Keep Latest Rollbacks must be between 1 and 100.');
      return;
    }

    setSavingRetention(true);
    try {
      const updated = await updateSyncConfig({
        rollbackMaxAgeDays: parsedAge,
        rollbackKeepLastN: parsedKeep
      });
      queryClient.setQueryData(['sync', 'config'], updated);
      showSuccess('Retention Updated', 'Rollback retention policy saved.');
    } catch (err) {
      showError('Save Failed', err?.message || 'Could not update retention policy.');
    } finally {
      setSavingRetention(false);
    }
  }

  async function handlePruneNow() {
    setPruning(true);
    setPruneSummary(null);
    try {
      const res = await pruneRollbackSnapshots();
      const count = res?.pruned?.length || 0;
      setPruneSummary(`Pruned ${count} stale rollback${count === 1 ? '' : 's'} (${res?.remainingCount ?? 0} kept).`);
      showSuccess('Rollback Cleanup Complete', `Removed ${count} stale rollback directories.`);
    } catch (err) {
      showError('Prune Failed', err?.message || 'Could not prune rollback directories.');
    } finally {
      setPruning(false);
    }
  }

  if (syncConfigQuery.isLoading || isConfigLoading) {
    return <CloudAuthSettingsSkeleton />;
  }

  if (syncConfigQuery.isError && !syncConfigQuery.data) {
    return (
      <Card accent="red" className="shadow-xs" role="alert">
        <CardContent className="p-8 text-center space-y-3">
          <AlertCircle className="h-7 w-7 text-presence-destructive mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-text-main">Failed to load cloud sync settings</p>
            <p className="text-xs text-text-muted max-w-md mx-auto">
              {syncConfigQuery.error?.message || 'Unable to fetch sync configuration from the server.'}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => syncConfigQuery.refetch()}
            className="gap-1.5"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card accent="blue">
        <CardHeader className="pb-3 border-b border-accent-blue-border/55 bg-gradient-to-r from-accent-blue-surface/40 via-white/60 to-transparent mb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-accent-blue" />
                Google OAuth Credentials
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                Override the Google OAuth client ID and optional client secret used for Sign-In and Drive backup.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-text-muted">Credential Source:</span>
              <Badge variant="outline" className="font-mono text-[11px]">
                {authConfig?.credentialSource || 'none'}
              </Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveOAuth} className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="settings-oauth-client-id" className="text-xs font-medium text-text-main">
                Google OAuth Client ID
              </label>
              <Input
                id="settings-oauth-client-id"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder="1234567890-abc.apps.googleusercontent.com"
                disabled={savingOAuth}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="settings-oauth-client-secret" className="text-xs font-medium text-text-main">
                Client Secret (Optional for PKCE)
              </label>
              <Input
                id="settings-oauth-client-secret"
                type="password"
                value={clientSecret}
                onChange={(e) => setClientSecret(e.target.value)}
                placeholder="GOCSPX-..."
                disabled={savingOAuth}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button type="submit" size="sm" disabled={savingOAuth}>
                {savingOAuth ? 'Saving...' : 'Save OAuth Override'}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={handleClearOAuth} disabled={savingOAuth}>
                Clear Override
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card accent="purple">
        <CardHeader className="pb-3 border-b border-accent-purple-border/55 bg-gradient-to-r from-accent-purple-surface/40 via-white/60 to-transparent mb-4">
          <CardTitle className="text-sm flex items-center gap-2">
            <Cloud className="h-4 w-4 text-accent-purple" />
            Rollback Snapshot Retention
          </CardTitle>
          <CardDescription className="text-xs mt-0.5">
            Control how long Stage 3 pre-restore rollback snapshots are retained on disk.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleSaveRetention} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="rollback-max-age-days" className="text-xs font-medium text-text-main">
                  Max Rollback Age (Days, 1–365)
                </label>
                <Input
                  id="rollback-max-age-days"
                  type="number"
                  min={1}
                  max={365}
                  value={maxAgeDays}
                  onChange={(e) => setMaxAgeDays(e.target.value)}
                  disabled={savingRetention}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="rollback-keep-last-n" className="text-xs font-medium text-text-main">
                  Keep Latest Rollbacks (1–100)
                </label>
                <Input
                  id="rollback-keep-last-n"
                  type="number"
                  min={1}
                  max={100}
                  value={keepLastN}
                  onChange={(e) => setKeepLastN(e.target.value)}
                  disabled={savingRetention}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Button type="submit" size="sm" disabled={savingRetention}>
                {savingRetention ? 'Saving...' : 'Save Retention Policy'}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={handlePruneNow} disabled={pruning}>
                <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                {pruning ? 'Pruning...' : 'Prune Stale Rollbacks Now'}
              </Button>
            </div>
          </form>

          {pruneSummary && (
            <p className="text-xs text-text-muted">{pruneSummary}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
