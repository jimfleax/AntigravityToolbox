import * as React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSettings } from './hooks/useSettings.js';
import { AuthProvider } from './hooks/useAuth.jsx';
import { ProtectedRoute } from './components/auth/ProtectedRoute.jsx';
import { ToastProvider } from './components/ui/toast.jsx';

import { AppLayout } from './components/layout/AppLayout.jsx';
import { BootScreen } from './components/layout/BootScreen.jsx';
import { ErrorBoundary } from './components/common/ErrorBoundary.jsx';
import { PageSkeleton } from './components/common/PageSkeleton.jsx';

const SignInPage = React.lazy(() => import('./pages/SignInPage.jsx').then(m => ({ default: m.default ?? m.SignInPage })));
const HomePage = React.lazy(() => import('./pages/HomePage.jsx').then(m => ({ default: m.default ?? m.HomePage })));
const ConversationsPage = React.lazy(() => import('./pages/ConversationsPage.jsx').then(m => ({ default: m.default ?? m.ConversationsPage })));
const ArtifactsPage = React.lazy(() => import('./pages/ArtifactsPage.jsx').then(m => ({ default: m.default ?? m.ArtifactsPage })));
const SkillsPage = React.lazy(() => import('./pages/SkillsPage.jsx').then(m => ({ default: m.default ?? m.SkillsPage })));
const TranscriptPage = React.lazy(() => import('./pages/TranscriptPage.jsx').then(m => ({ default: m.default ?? m.TranscriptPage })));
const SyncPage = React.lazy(() => import('./pages/SyncPage.jsx').then(m => ({ default: m.default ?? m.SyncPage })));
const SettingsPage = React.lazy(() => import('./pages/SettingsPage.jsx').then(m => ({ default: m.default ?? m.SettingsPage })));

function AppQueryProvider({ children }) {
  const { settings } = useSettings();
  const [client] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30 * 1000,
            gcTime: 5 * 60 * 1000,
            refetchOnWindowFocus: Boolean(settings?.refetchOnWindowFocus),
            retry: 1
          }
        }
      })
  );

  React.useEffect(() => {
    client.setDefaultOptions({
      queries: {
        staleTime: 30 * 1000,
        gcTime: 5 * 60 * 1000,
        refetchOnWindowFocus: Boolean(settings?.refetchOnWindowFocus),
        retry: 1
      }
    });
  }, [client, settings?.refetchOnWindowFocus]);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

export function App() {
  return (
    <ErrorBoundary>
      <AppQueryProvider>
        <ToastProvider>
          <BrowserRouter>
            <AuthProvider>
              <BootScreen />
              <Routes>
                <Route
                  path="/signin"
                  element={
                    <React.Suspense
                      fallback={
                        <div className="min-h-screen bg-canvas p-6">
                          <PageSkeleton />
                        </div>
                      }
                    >
                      <SignInPage />
                    </React.Suspense>
                  }
                />
                <Route element={<ProtectedRoute />}>
                  <Route path="/" element={<AppLayout />}>
                    <Route index element={<HomePage />} />
                    <Route path="conversations" element={<ConversationsPage />} />
                    <Route path="artifacts" element={<ArtifactsPage />} />
                    <Route path="skills" element={<SkillsPage />} />
                    <Route path="conversations/:id" element={<TranscriptPage />} />
                    <Route path="sync" element={<SyncPage />} />
                    <Route path="settings" element={<SettingsPage />} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Route>
                </Route>
              </Routes>
            </AuthProvider>
          </BrowserRouter>
        </ToastProvider>
      </AppQueryProvider>
    </ErrorBoundary>
  );
}

export default App;
