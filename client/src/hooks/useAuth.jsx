import * as React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchAuthConfig,
  fetchAuthSession,
  saveAuthConfig,
  signOutAuth
} from '../api/auth.js';
import {
  clearAuthToken,
  registerAuthHandlers,
  setAuthToken
} from '../api/client.js';
import { useToast } from '../components/ui/toast.jsx';

const DEFAULT_AUTH_CONTEXT = {
  authenticated: false,
  isLoading: false,
  offlineGrace: false,
  user: null,
  driveConnected: false,
  authConfig: null,
  isConfigLoading: false,
  hasActiveSyncJob: false,
  applyClaimedSession: () => {},
  saveOAuthConfig: async () => ({}),
  signOut: async () => {},
  refetchSession: async () => {}
};

const AuthContext = React.createContext(DEFAULT_AUTH_CONTEXT);

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const { showError } = useToast();

  const locationRef = React.useRef(location.pathname);
  locationRef.current = location.pathname;

  const [isOnline, setIsOnline] = React.useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );

  React.useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const sessionQuery = useQuery({
    queryKey: ['auth', 'session'],
    queryFn: fetchAuthSession,
    staleTime: 30 * 1000,
    retry: false
  });

  const configQuery = useQuery({
    queryKey: ['auth', 'config'],
    queryFn: fetchAuthConfig,
    staleTime: 60 * 1000,
    retry: false
  });

  React.useEffect(() => {
    return registerAuthHandlers({
      getCurrentPath: () => locationRef.current,
      onUnauthorized: ({ redirectUrl }) => {
        queryClient.setQueryData(['auth', 'session'], {
          authenticated: false,
          offlineGrace: false,
          user: null,
          driveConnected: false
        });
        queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
        showError('Session expired', 'Your session expired. Please sign in again.');
        navigate(redirectUrl || '/signin?error=session_expired', { replace: true });
      }
    });
  }, [navigate, queryClient, showError]);

  const applyClaimedSession = React.useCallback(
    ({ user, sessionToken }) => {
      if (typeof window !== 'undefined' && window.electronAPI?.isElectron && sessionToken) {
        setAuthToken(sessionToken);
      }
      queryClient.setQueryData(['auth', 'session'], {
        authenticated: true,
        offlineGrace: !isOnline,
        user: user ?? null,
        driveConnected: false
      });
      queryClient.invalidateQueries({ queryKey: ['auth', 'session'] });
    },
    [isOnline, queryClient]
  );

  const saveOAuthConfig = React.useCallback(
    async (payload) => {
      const updated = await saveAuthConfig(payload);
      queryClient.setQueryData(['auth', 'config'], updated);
      await queryClient.invalidateQueries({ queryKey: ['auth', 'config'] });
      return updated;
    },
    [queryClient]
  );

  const signOut = React.useCallback(async () => {
    try {
      await signOutAuth();
    } finally {
      clearAuthToken();
      queryClient.setQueryData(['auth', 'session'], {
        authenticated: false,
        offlineGrace: false,
        user: null,
        driveConnected: false
      });
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
      navigate('/signin', { replace: true });
    }
  }, [navigate, queryClient]);

  const authenticated = Boolean(sessionQuery.data?.authenticated);
  const offlineGrace = Boolean(authenticated && (!isOnline || sessionQuery.data?.offlineGrace));
  const hasActiveSyncJob = Boolean(queryClient.getQueryData(['sync', 'activeJob'])?.active);

  const value = React.useMemo(
    () => ({
      authenticated,
      isLoading: sessionQuery.isLoading,
      offlineGrace,
      user: sessionQuery.data?.user ?? null,
      driveConnected: Boolean(sessionQuery.data?.driveConnected),
      authConfig: configQuery.data ?? null,
      isConfigLoading: configQuery.isLoading,
      hasActiveSyncJob,
      applyClaimedSession,
      saveOAuthConfig,
      signOut,
      refetchSession: sessionQuery.refetch
    }),
    [
      authenticated,
      sessionQuery.isLoading,
      sessionQuery.data,
      sessionQuery.refetch,
      offlineGrace,
      configQuery.data,
      configQuery.isLoading,
      hasActiveSyncJob,
      applyClaimedSession,
      saveOAuthConfig,
      signOut
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return React.useContext(AuthContext);
}
