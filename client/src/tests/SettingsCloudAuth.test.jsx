import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SettingsPage } from '../pages/SettingsPage.jsx';
import { AuthProvider } from '../hooks/useAuth.jsx';
import { ToastProvider } from '../components/ui/toast.jsx';

function jsonResp(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    headers: { get: () => 'application/json' },
    json: async () => body
  };
}

function renderSettings(initialEntry = '/settings?tab=cloud') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <AuthProvider>
            <Routes>
              <Route path="/settings" element={<SettingsPage />} />
            </Routes>
          </AuthProvider>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}

describe('SettingsPage Cloud & Auth Tab', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('saves and clears OAuth override, updates rollback retention, and triggers manual prune', async () => {
    let credentialSource = 'builtin';
    const saveAuthMock = vi.fn().mockImplementation(async () => {
      credentialSource = 'settings';
      return jsonResp(200, { configured: true, credentialSource: 'settings', electronLoopback: true });
    });
    const deleteAuthMock = vi.fn().mockImplementation(async () => {
      credentialSource = 'builtin';
      return jsonResp(200, { configured: true, credentialSource: 'builtin', electronLoopback: true });
    });
    const patchSyncMock = vi.fn().mockResolvedValue(jsonResp(200, {
      scheduleMode: 'off',
      includeSubagents: true,
      encryptionEnabled: false,
      rollbackMaxAgeDays: 14,
      rollbackKeepLastN: 10
    }));
    const pruneMock = vi.fn().mockResolvedValue(jsonResp(200, { pruned: ['old-dir-1'], remainingCount: 2 }));

    globalThis.fetch = vi.fn(async (url, options = {}) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/auth/session')) {
        return jsonResp(200, {
          authenticated: true,
          user: { ownerId: 'google_1', email: 'alice@example.com', name: 'Alice' },
          driveConnected: true
        });
      }
      if (urlStr.includes('/api/auth/config')) {
        if (options.method === 'POST') return saveAuthMock(urlStr, options);
        if (options.method === 'DELETE') return deleteAuthMock(urlStr, options);
        return jsonResp(200, { configured: true, credentialSource, electronLoopback: true });
      }
      if (urlStr.includes('/api/sync/config')) {
        if (options.method === 'PATCH') return patchSyncMock(urlStr, options);
        return jsonResp(200, {
          scheduleMode: 'off',
          includeSubagents: true,
          encryptionEnabled: false,
          rollbackMaxAgeDays: 7,
          rollbackKeepLastN: 5
        });
      }
      if (urlStr.includes('/api/restore/rollback-prune')) {
        return pruneMock();
      }
      return jsonResp(200, {});
    });

    const user = userEvent.setup();
    renderSettings('/settings?tab=cloud');

    await waitFor(() => {
      expect(screen.getByText(/Credential Source/i)).toBeInTheDocument();
      expect(screen.getByText(/builtin/i)).toBeInTheDocument();
    });

    // Save OAuth override
    await user.type(screen.getByLabelText(/Google OAuth Client ID/i), 'custom-id.apps.googleusercontent.com');
    await user.click(screen.getByRole('button', { name: /Save OAuth Override/i }));

    await waitFor(() => {
      expect(saveAuthMock).toHaveBeenCalled();
    });

    // Clear OAuth override
    await user.click(screen.getByRole('button', { name: /Clear Override/i }));
    await waitFor(() => {
      expect(deleteAuthMock).toHaveBeenCalled();
    });

    // Update retention bounds
    const maxAgeInput = screen.getByLabelText(/Max Rollback Age/i);
    const keepLastInput = screen.getByLabelText(/Keep Latest Rollbacks/i);
    await user.clear(maxAgeInput);
    await user.type(maxAgeInput, '14');
    await user.clear(keepLastInput);
    await user.type(keepLastInput, '10');
    await user.click(screen.getByRole('button', { name: /Save Retention Policy/i }));

    await waitFor(() => {
      expect(patchSyncMock).toHaveBeenCalled();
      const body = JSON.parse(patchSyncMock.mock.calls[0][1].body);
      expect(body).toEqual({ rollbackMaxAgeDays: 14, rollbackKeepLastN: 10 });
    });

    // Trigger manual prune
    await user.click(screen.getByRole('button', { name: /Prune Stale Rollbacks Now/i }));
    await waitFor(() => {
      expect(pruneMock).toHaveBeenCalled();
      expect(screen.getByText(/Pruned 1 stale rollback/i)).toBeInTheDocument();
    });
  });
});
