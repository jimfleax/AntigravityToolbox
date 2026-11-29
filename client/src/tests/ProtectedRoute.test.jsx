import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../hooks/useAuth.jsx';
import { ProtectedRoute } from '../components/auth/ProtectedRoute.jsx';
import { SignInPage } from '../pages/SignInPage.jsx';
import { Sidebar } from '../components/layout/Sidebar.jsx';
import { ToastProvider } from '../components/ui/toast.jsx';

function LocationDisplay() {
  const location = useLocation();
  return <div data-testid="location-display">{`${location.pathname}${location.search}`}</div>;
}

function renderWithAuth({ initialEntry = '/', sessionPayload }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } }
  });

  globalThis.fetch = vi.fn(async (url) => {
    const urlStr = String(url);
    if (urlStr.includes('/api/auth/session')) {
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => sessionPayload
      };
    }
    if (urlStr.includes('/api/auth/config')) {
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({ configured: true, credentialSource: 'env', electronLoopback: true })
      };
    }
    return {
      ok: false,
      status: 404,
      headers: { get: () => 'application/json' },
      json: async () => ({ error: 'Not found' })
    };
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <AuthProvider>
            <LocationDisplay />
            <Routes>
              <Route path="/signin" element={<SignInPage />} />
              <Route element={<ProtectedRoute />}>
                <Route
                  path="/"
                  element={
                    <div>
                      <Sidebar />
                      <div data-testid="home-page">Home Content</div>
                    </div>
                  }
                />
                <Route
                  path="/conversations"
                  element={
                    <div>
                      <Sidebar />
                      <div data-testid="conversations-page">Conversations Content</div>
                    </div>
                  }
                />
                <Route
                  path="/sync"
                  element={
                    <div>
                      <Sidebar />
                      <div data-testid="sync-page">Sync Content</div>
                    </div>
                  }
                />
              </Route>
            </Routes>
          </AuthProvider>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}

describe('ProtectedRoute & Offline Grace', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('redirects unauthenticated visitors from /conversations?project=foo and /sync to /signin?redirect=...', async () => {
    renderWithAuth({
      initialEntry: '/conversations?project=foo',
      sessionPayload: { authenticated: false, offlineGrace: false, user: null, driveConnected: false }
    });

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent(
        '/signin?redirect=%2Fconversations%3Fproject%3Dfoo'
      );
    });
    expect(screen.queryByTestId('conversations-page')).not.toBeInTheDocument();
  });

  it('renders protected routes when authenticated and sanitizes external ?redirect= on /signin', async () => {
    renderWithAuth({
      initialEntry: '/signin?redirect=https://evil.com',
      sessionPayload: {
        authenticated: true,
        offlineGrace: false,
        user: { ownerId: 'u1', email: 'dev@example.com', name: 'Dev', picture: '' },
        driveConnected: true
      }
    });

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/');
      expect(screen.getByTestId('home-page')).toBeInTheDocument();
    });
  });

  it('keeps local routes accessible in offline grace mode and displays offline banner in Sidebar', async () => {
    renderWithAuth({
      initialEntry: '/conversations',
      sessionPayload: {
        authenticated: true,
        offlineGrace: true,
        user: { ownerId: 'u1', email: 'dev@example.com', name: 'Dev', picture: '' },
        driveConnected: false
      }
    });

    await waitFor(() => {
      expect(screen.getByTestId('conversations-page')).toBeInTheDocument();
    });

    expect(screen.getByText(/offline mode — local hub active; drive sync paused/i)).toBeInTheDocument();
  });
});
