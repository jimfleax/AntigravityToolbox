import * as React from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useSettings } from "./hooks/useSettings.js";
import { AuthProvider } from "./hooks/useAuth.jsx";
import { ProtectedRoute } from "./components/auth/ProtectedRoute.jsx";
import { ToastProvider } from "./components/ui/toast.jsx";
import { ContextMenuProvider } from "./components/ui/context-menu.jsx";

import { AppLayout } from "./components/layout/AppLayout.jsx";
import { BootPreflightGate } from "./components/layout/BootPreflightGate.jsx";
import { GravityEasterEggController } from "./components/easter-egg/GravityEasterEggController.jsx";
import { ErrorBoundary } from "./components/common/ErrorBoundary.jsx";
import { PageSkeleton } from "./components/common/PageSkeleton.jsx";
import { routeLoaders } from "./lib/routePreload.js";

const SignInPage = React.lazy(routeLoaders["/signin"]);
const HomePage = React.lazy(routeLoaders["/"]);
const ConversationsPage = React.lazy(routeLoaders["/conversations"]);
const ArtifactsPage = React.lazy(routeLoaders["/artifacts"]);
const SkillsPage = React.lazy(routeLoaders["/skills"]);
const UsagePage = React.lazy(routeLoaders["/usage"]);
const TranscriptPage = React.lazy(routeLoaders["/transcript"]);
const SyncPage = React.lazy(routeLoaders["/sync"]);
const SettingsPage = React.lazy(routeLoaders["/settings"]);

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
            retry: 1,
          },
        },
      }),
  );

  React.useEffect(() => {
    client.setDefaultOptions({
      queries: {
        staleTime: 30 * 1000,
        gcTime: 5 * 60 * 1000,
        refetchOnWindowFocus: Boolean(settings?.refetchOnWindowFocus),
        retry: 1,
      },
    });
  }, [client, settings?.refetchOnWindowFocus]);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function LandingRoute() {
  const { settings } = useSettings();
  const location = useLocation();
  const target = settings?.defaultLandingPage;
  const shouldRedirect =
    !location.state?.explicitHome &&
    (target === "/conversations" || target === "/artifacts");

  if (shouldRedirect) {
    return <Navigate to={target} replace />;
  }

  return <HomePage />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route
        path="/signin"
        element={
          <React.Suspense
            fallback={
              <div className="h-screen overflow-y-auto bg-canvas p-6">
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
          <Route index element={<LandingRoute />} />
          <Route path="conversations" element={<ConversationsPage />} />
          <Route path="artifacts" element={<ArtifactsPage />} />
          <Route path="skills" element={<SkillsPage />} />
          <Route path="usage" element={<UsagePage />} />
          <Route path="conversations/:id" element={<TranscriptPage />} />
          <Route path="sync" element={<SyncPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <AppQueryProvider>
        <ToastProvider>
          <BrowserRouter>
            <ContextMenuProvider>
              <BootPreflightGate>
                <AuthProvider>
                  <AppRoutes />
                  <GravityEasterEggController />
                </AuthProvider>
              </BootPreflightGate>
            </ContextMenuProvider>
          </BrowserRouter>
        </ToastProvider>
      </AppQueryProvider>
    </ErrorBoundary>
  );
}

export default App;
