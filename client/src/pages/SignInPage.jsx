import * as React from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle, ExternalLink, Loader2, LogIn, X } from "lucide-react";
import {
  cancelElectronAuthTx,
  claimElectronAuthTx,
  createElectronAuthTx,
  getGoogleAuthStartUrl,
  pollElectronAuthTx,
  redirectBrowserTo,
  sanitizeRedirectPath,
} from "../api/auth.js";
import { useAuth } from "../hooks/useAuth.jsx";
import { TitleBar } from "../components/layout/TitleBar.jsx";
import { useGlobalContextMenu } from "../components/layout/useGlobalContextMenu.js";
import { Card } from "../components/ui/card.jsx";
import { Badge } from "../components/ui/badge.jsx";
import { Button } from "../components/ui/button.jsx";

export const SIGNIN_ERROR_MESSAGES = Object.freeze({
  auth_failed_missing_params:
    "Sign-in could not be completed because Google omitted required authorization parameters.",
  auth_failed_state:
    "Security verification failed (expired or mismatched sign-in state). Please try again.",
  auth_failed_token:
    "Could not exchange authorization code with Google. Check network connectivity or OAuth credentials.",
  auth_failed_userinfo:
    "Signed in with Google, but failed to retrieve your Google profile details.",
  auth_cancelled: "Google sign-in was cancelled before completion.",
  session_expired: "Your session expired. Please sign in again.",
  oauth_not_configured: "Google OAuth client credentials are not configured.",
});

const GENERIC_SIGNIN_ERROR =
  "Unable to complete Google sign-in. Please try again.";
const POLL_INTERVAL_MS = 750;
const MAX_POLL_WAIT_MS = 180_000;

function isAllowedGoogleAuthUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return false;
  try {
    return new URL(rawUrl).origin === "https://accounts.google.com";
  } catch {
    return false;
  }
}

function isOpenExternalFailure(res) {
  return (
    res === false ||
    (res !== null && typeof res === "object" && res.success === false)
  );
}

function GoogleLogoIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3.01h3.88c2.27-2.09 3.54-5.17 3.54-8.88Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.88-3.01c-1.08.72-2.46 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.11A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.27A7.2 7.2 0 0 1 4.89 12c0-.79.14-1.56.38-2.27V6.62H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.38l4-3.11Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0A12 12 0 0 0 1.27 6.62l4 3.11c.95-2.85 3.6-4.96 6.73-4.96Z"
      />
    </svg>
  );
}

export function SignInPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { authenticated, authConfig, applyClaimedSession } = useAuth();

  const rawError = searchParams.get("error");
  const safeRedirect = sanitizeRedirectPath(searchParams.get("redirect"));

  const [isWebRedirecting, setIsWebRedirecting] = React.useState(false);
  const [isCreatingElectronTx, setIsCreatingElectronTx] = React.useState(false);
  const [electronTx, setElectronTx] = React.useState(null);
  const [localErrorCode, setLocalErrorCode] = React.useState(null);
  const [localErrorMessage, setLocalErrorMessage] = React.useState("");

  const pollTimerRef = React.useRef(null);
  const timeoutTimerRef = React.useRef(null);
  const abortControllerRef = React.useRef(null);

  const clearElectronTimers = React.useCallback(() => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (timeoutTimerRef.current) {
      clearTimeout(timeoutTimerRef.current);
      timeoutTimerRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    return () => {
      clearElectronTimers();
    };
  }, [clearElectronTimers]);

  const isElectron =
    typeof window !== "undefined" && Boolean(window.electronAPI?.isElectron);
  const isBusy =
    isWebRedirecting || isCreatingElectronTx || Boolean(electronTx);

  const handleCancelElectron = () => {
    const activeTx = electronTx;
    clearElectronTimers();
    setElectronTx(null);
    if (activeTx) {
      cancelElectronAuthTx(activeTx.txId, activeTx.txSecret).catch(() => {});
    }
  };

  const handleReopenBrowser = async () => {
    if (!electronTx?.authUrl || !window.electronAPI?.openExternal) return;
    if (!isAllowedGoogleAuthUrl(electronTx.authUrl)) {
      setLocalErrorCode(null);
      setLocalErrorMessage("Blocked invalid Google authorization URL.");
      return;
    }
    try {
      const openRes = await window.electronAPI.openExternal(electronTx.authUrl);
      if (isOpenExternalFailure(openRes)) {
        setLocalErrorCode(null);
        setLocalErrorMessage(
          openRes?.error || "Could not open system browser for Google sign-in.",
        );
      }
    } catch (err) {
      setLocalErrorCode(null);
      setLocalErrorMessage(
        err?.message || "Could not open system browser for Google sign-in.",
      );
    }
  };

  const startElectronPolling = (tx) => {
    clearElectronTimers();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const expiresAtMs = tx.expiresAt ? Date.parse(tx.expiresAt) : NaN;
    const maxWaitMs = Number.isFinite(expiresAtMs)
      ? Math.max(1000, Math.min(MAX_POLL_WAIT_MS, expiresAtMs - Date.now()))
      : MAX_POLL_WAIT_MS;

    timeoutTimerRef.current = setTimeout(() => {
      clearElectronTimers();
      setElectronTx(null);
      setLocalErrorCode(null);
      setLocalErrorMessage("Google sign-in timed out. Please try again.");
    }, maxWaitMs);

    const pollOnce = async () => {
      if (controller.signal.aborted) return;
      try {
        const statusRes = await pollElectronAuthTx(tx.txId, tx.txSecret, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        if (statusRes.status === "completed") {
          clearElectronTimers();
          const claimController = new AbortController();
          abortControllerRef.current = claimController;
          const claimed = await claimElectronAuthTx(tx.txId, tx.txSecret, {
            signal: claimController.signal,
          });
          if (claimController.signal.aborted) return;
          await window.electronAPI?.focusWindow?.();
          if (claimController.signal.aborted) return;
          setElectronTx(null);
          applyClaimedSession(claimed);
          navigate(safeRedirect, { replace: true });
          return;
        }

        if (statusRes.status === "failed" || statusRes.status === "cancelled") {
          clearElectronTimers();
          setElectronTx(null);
          setLocalErrorCode(statusRes.errorCode || "auth_cancelled");
          return;
        }

        pollTimerRef.current = setTimeout(pollOnce, POLL_INTERVAL_MS);
      } catch (err) {
        if (err?.name === "AbortError" || controller.signal.aborted) return;
        clearElectronTimers();
        setElectronTx(null);
        setLocalErrorCode(null);
        setLocalErrorMessage(err?.message || GENERIC_SIGNIN_ERROR);
      }
    };

    pollTimerRef.current = setTimeout(pollOnce, POLL_INTERVAL_MS);
  };

  const handleGoogleSignIn = async () => {
    setLocalErrorCode(null);
    setLocalErrorMessage("");

    if (isElectron) {
      if (isCreatingElectronTx || electronTx) return;
      setIsCreatingElectronTx(true);
      try {
        const tx = await createElectronAuthTx({ redirectTo: safeRedirect });
        if (!isAllowedGoogleAuthUrl(tx?.authUrl)) {
          cancelElectronAuthTx(tx.txId, tx.txSecret).catch(() => {});
          setElectronTx(null);
          setLocalErrorCode(null);
          setLocalErrorMessage("Blocked invalid Google authorization URL.");
          return;
        }
        const openRes = await window.electronAPI?.openExternal?.(tx.authUrl);
        if (isOpenExternalFailure(openRes)) {
          cancelElectronAuthTx(tx.txId, tx.txSecret).catch(() => {});
          setElectronTx(null);
          setLocalErrorCode(null);
          setLocalErrorMessage(
            openRes?.error ||
              "Could not open system browser for Google sign-in.",
          );
          return;
        }
        setElectronTx(tx);
        startElectronPolling(tx);
      } catch (err) {
        setElectronTx(null);
        if (err?.code === "OAUTH_NOT_CONFIGURED") {
          setLocalErrorCode("oauth_not_configured");
          setLocalErrorMessage("");
        } else {
          setLocalErrorCode(null);
          setLocalErrorMessage(err?.message || GENERIC_SIGNIN_ERROR);
        }
      } finally {
        setIsCreatingElectronTx(false);
      }
      return;
    }

    setIsWebRedirecting(true);
    const startUrl = getGoogleAuthStartUrl(safeRedirect);
    redirectBrowserTo(startUrl);
  };

  const handleSignInContextMenu = useGlobalContextMenu({
    includeNavigation: false,
    extraItemsBefore: [
      {
        id: "signin-google",
        label: "Continue with Google",
        icon: LogIn,
        variant: "accent",
        disabled: isBusy,
        onSelect: handleGoogleSignIn,
      },
      ...(electronTx
        ? [
            {
              id: "signin-reopen",
              label: "Re-open Browser",
              icon: ExternalLink,
              onSelect: handleReopenBrowser,
            },
            {
              id: "signin-cancel",
              label: "Cancel Sign-in",
              icon: X,
              variant: "destructive",
              onSelect: handleCancelElectron,
            },
          ]
        : []),
    ],
  });

  if (authenticated) {
    return <Navigate to={safeRedirect} replace />;
  }

  const activeErrorCode = localErrorCode ?? rawError;
  const resolvedErrorMessage = localErrorMessage
    ? localErrorMessage
    : activeErrorCode
      ? Object.hasOwn(SIGNIN_ERROR_MESSAGES, activeErrorCode)
        ? SIGNIN_ERROR_MESSAGES[activeErrorCode]
        : GENERIC_SIGNIN_ERROR
      : authConfig?.configured === false
        ? SIGNIN_ERROR_MESSAGES.oauth_not_configured
        : "";

  const showOAuthSetupHint =
    activeErrorCode === "oauth_not_configured" ||
    authConfig?.configured === false;

  return (
    <div
      onContextMenu={handleSignInContextMenu}
      className="h-screen overflow-hidden flex flex-col bg-canvas text-text-main font-sans"
    >
      <TitleBar />

      <main className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex items-center justify-center p-4 bg-canvas">
        <Card
          accent="none"
          className="max-w-md w-full mx-4 my-auto rounded-2xl border-border-subtle bg-card p-8 shadow-sm space-y-6"
        >
          {/* Top: App Icon & App Name */}
          <div className="flex flex-col items-center text-center space-y-3">
            <img
              src="/icon-192x192.png"
              alt="Antigravity Toolbox"
              className="h-14 w-14 rounded-2xl shadow-xs mx-auto"
            />
            <div className="flex items-center justify-center gap-2">
              <h1 className="font-sans font-bold text-2xl tracking-tight text-text-main">
                Antigravity Toolbox
              </h1>
              <Badge variant="default">v1</Badge>
            </div>
          </div>

          {/* Middle: Login Required Message */}
          <div className="space-y-1.5 text-center">
            <h2 className="text-base font-medium text-text-main">
              Sign in to continue
            </h2>
            <p className="text-sm text-text-muted leading-relaxed text-center">
              You must sign in with your Google account before accessing your
              conversations, artifacts, skills, and Drive backups.
            </p>
          </div>

          {/* Alert Slot */}
          {resolvedErrorMessage && (
            <div
              role="alert"
              className="bg-presence-destructive-surface border border-presence-destructive-border text-presence-destructive rounded-xl p-3.5 text-xs space-y-2"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <p className="leading-relaxed">{resolvedErrorMessage}</p>
              </div>

              {showOAuthSetupHint && (
                <div className="pt-1 border-t border-presence-destructive-border/60">
                  <p className="text-[11px] opacity-90">
                    Ask the developer to configure{" "}
                    <code className="font-mono">
                      ANTIGRAVITY_GOOGLE_CLIENT_ID
                    </code>{" "}
                    in the server <code className="font-mono">.env</code>.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Bottom: Google Sign-In Button */}
          <div className="space-y-3">
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={handleGoogleSignIn}
              disabled={isBusy}
              aria-busy={isBusy}
              className="w-full h-11 justify-center gap-3 bg-white hover:bg-accent-blue-surface/65 border-accent-blue-border text-text-main font-medium shadow-xs focus-visible:ring-2"
            >
              {isWebRedirecting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                  <span>Redirecting to Google...</span>
                </>
              ) : (
                <>
                  <GoogleLogoIcon />
                  <span>Continue with Google</span>
                </>
              )}
            </Button>

            {electronTx && (
              <div className="rounded-xl border border-border-subtle bg-surface-hover/60 p-3 text-center space-y-2.5">
                <p className="text-xs text-text-muted flex items-center justify-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none text-accent-blue" />
                  <span>Waiting for Google sign-in in your browser...</span>
                </p>
                <div className="flex items-center justify-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleReopenBrowser}
                  >
                    <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
                    Re-open Browser
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleCancelElectron}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>
        </Card>
      </main>
    </div>
  );
}

export default SignInPage;
