import * as React from "react";
import {
  Cloud,
  CloudOff,
  Copy,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  Unplug,
} from "lucide-react";
import { useContextMenu } from "../ui/context-menu.jsx";
import { useToast } from "../ui/toast.jsx";
import { Card, CardContent } from "../ui/card.jsx";
import { Button } from "../ui/button.jsx";
import { Skeleton } from "../ui/skeleton.jsx";
import { Badge } from "../ui/badge.jsx";
import { Progress } from "../ui/progress.jsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog.jsx";
import { formatFileSize } from "../../lib/formatters.js";
import {
  cancelElectronAuthTx,
  pollElectronAuthTx,
  redirectBrowserTo,
} from "../../api/auth.js";
import {
  createElectronDriveTx,
  disconnectDrive,
  getDriveConnectUrl,
} from "../../api/sync.js";

export const DRIVE_ERROR_MESSAGES = {
  oauth_not_configured:
    "Google OAuth credentials are not configured in the server environment.",
  drive_failed_state:
    "Drive authorization state could not be verified. Please try connecting again.",
  drive_tx_expired:
    "The Drive authorization session expired. Please start again.",
  drive_cancelled: "Google Drive connection was cancelled.",
  drive_oauth_error:
    "Google returned an authorization error while connecting Drive.",
  drive_missing_code: "Google did not return an authorization code.",
  drive_exchange_failed:
    "Failed to exchange the Google Drive authorization code.",
  drive_scope_missing:
    "Required Google Drive permission (drive.file) was not granted. Please approve file access.",
  drive_token_missing:
    "Google did not issue a refresh token. Please reconnect and approve access.",
  integration_revoked:
    "Drive connection revoked or expired. Please reconnect Google Drive.",
};

const OPAQUE_DRIVE_ERROR =
  "Google Drive connection could not be completed. Please try again.";

export function getSafeDriveErrorMessage(code) {
  if (typeof code === "string" && Object.hasOwn(DRIVE_ERROR_MESSAGES, code)) {
    return DRIVE_ERROR_MESSAGES[code];
  }
  return OPAQUE_DRIVE_ERROR;
}

function isSafeDriveFolderUrl(url) {
  return typeof url === "string" && url.startsWith("https://drive.google.com/");
}

function isSafeGoogleAccountsUrl(url) {
  try {
    return new URL(url).origin === "https://accounts.google.com";
  } catch {
    return false;
  }
}

export function DriveStatusCard({
  user,
  driveStatus,
  isLoading,
  isError = false,
  error = null,
  onRetry = null,
  driveErrorCode,
  integrationRevoked,
  onClearDriveError,
  onRefreshStatus,
  onConnected,
  onDisconnected,
}) {
  const { openContextMenu } = useContextMenu();
  const { showSuccess } = useToast();
  const [connecting, setConnecting] = React.useState(false);
  const [electronTx, setElectronTx] = React.useState(null);
  const [connectError, setConnectError] = React.useState(null);
  const [disconnectOpen, setDisconnectOpen] = React.useState(false);
  const [disconnecting, setDisconnecting] = React.useState(false);
  const pollAbortRef = React.useRef(null);

  React.useEffect(() => {
    return () => {
      pollAbortRef.current?.abort();
    };
  }, []);

  const isElectron =
    typeof window !== "undefined" && Boolean(window.electronAPI?.isElectron);

  async function handleConnect() {
    setConnectError(null);
    onClearDriveError?.();

    if (!isElectron) {
      redirectBrowserTo(getDriveConnectUrl("/sync"));
      return;
    }

    setConnecting(true);
    pollAbortRef.current?.abort();
    const controller = new AbortController();
    pollAbortRef.current = controller;

    try {
      const tx = await createElectronDriveTx();
      if (!isSafeGoogleAccountsUrl(tx.authUrl)) {
        throw new Error("Unexpected Google authorization URL");
      }
      setElectronTx(tx);
      await window.electronAPI.openExternal(tx.authUrl);

      // Poll GET /api/auth/tx/:txId (Drive connect never calls /claim)
      while (!controller.signal.aborted) {
        const status = await pollElectronAuthTx(tx.txId, tx.txSecret, {
          signal: controller.signal,
        });
        if (status.status === "completed") {
          await window.electronAPI.focusWindow?.();
          setElectronTx(null);
          setConnecting(false);
          await onConnected?.();
          return;
        }
        if (
          status.status === "failed" ||
          status.status === "expired" ||
          status.status === "cancelled"
        ) {
          setConnectError(getSafeDriveErrorMessage(status.errorCode));
          setElectronTx(null);
          setConnecting(false);
          return;
        }
        await new Promise((r) => setTimeout(r, 800));
      }
    } catch (err) {
      if (err?.name !== "AbortError") {
        setConnectError(
          err?.code === "OAUTH_NOT_CONFIGURED"
            ? getSafeDriveErrorMessage("oauth_not_configured")
            : err?.message || OPAQUE_DRIVE_ERROR,
        );
        setElectronTx(null);
        setConnecting(false);
      }
    }
  }

  async function handleCancelElectronTx() {
    pollAbortRef.current?.abort();
    if (electronTx) {
      try {
        await cancelElectronAuthTx(electronTx.txId, electronTx.txSecret);
      } catch {
        // ignore cancel errors
      }
    }
    setElectronTx(null);
    setConnecting(false);
  }

  async function handleDisconnect() {
    setDisconnecting(true);
    try {
      await disconnectDrive();
      setDisconnectOpen(false);
      await onDisconnected?.();
    } catch (err) {
      setConnectError(err?.message || "Failed to disconnect Google Drive");
    } finally {
      setDisconnecting(false);
    }
  }

  const connected = Boolean(driveStatus?.connected) && !integrationRevoked;
  const quota = driveStatus?.quota || null;
  const hasNumericLimit =
    quota && typeof quota.limit === "number" && quota.limit > 0;
  const quotaPct = hasNumericLimit
    ? Math.min(100, Math.round((quota.usedInDrive / quota.limit) * 100))
    : 0;

  const handleContextMenu = (e) => {
    openContextMenu(
      e,
      [
        !connected && {
          id: "drive-connect",
          label: integrationRevoked
            ? "Reconnect Google Drive"
            : "Connect Google Drive",
          icon: Cloud,
          variant: "accent",
          disabled: connecting || isLoading,
          onSelect: handleConnect,
        },
        connected &&
          isSafeDriveFolderUrl(driveStatus?.folderUrl) && {
            id: "drive-open-folder",
            label: "Open Drive Folder",
            icon: ExternalLink,
            variant: "accent",
            onSelect: () => {
              if (window.electronAPI?.openExternal) {
                window.electronAPI.openExternal(driveStatus.folderUrl);
              } else {
                window.open(
                  driveStatus.folderUrl,
                  "_blank",
                  "noopener,noreferrer",
                );
              }
            },
          },
        connected && {
          id: "drive-refresh-quota",
          label: "Refresh Drive Quota",
          icon: RefreshCw,
          disabled: isLoading,
          onSelect: () => onRefreshStatus?.(),
        },
        user?.email && {
          id: "drive-copy-email",
          label: "Copy Connected Email",
          icon: Copy,
          onSelect: async () => {
            try {
              await navigator.clipboard?.writeText?.(user.email);
              showSuccess("Email copied", user.email);
            } catch {
              // Ignore clipboard errors
            }
          },
        },
        connected && { type: "separator" },
        connected && {
          id: "drive-disconnect",
          label: "Disconnect Google Drive",
          icon: Unplug,
          variant: "destructive",
          onSelect: () => setDisconnectOpen(true),
        },
      ],
      { label: "Google Drive status menu" },
    );
  };

  return (
    <Card
      accent={integrationRevoked ? "red" : connected ? "green" : "blue"}
      onContextMenu={handleContextMenu}
      className="shadow-xs"
    >
      <CardContent className="p-3.5 sm:px-4 sm:py-3 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Left: Drive Identity + Scope Trust Line */}
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                integrationRevoked
                  ? "border-presence-destructive-border bg-presence-destructive-surface text-presence-destructive"
                  : connected
                    ? "border-presence-active-border bg-presence-active-surface text-presence-active"
                    : "border-accent-blue-border bg-accent-blue-surface text-accent-blue"
              }`}
            >
              {integrationRevoked ? (
                <ShieldAlert className="h-4 w-4" />
              ) : connected ? (
                <Cloud className="h-4 w-4" />
              ) : (
                <CloudOff className="h-4 w-4" />
              )}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-text-main">
                  Google Drive Backup Storage
                </span>
                {isLoading && !driveStatus ? (
                  <Skeleton className="h-5 w-24 rounded-full" />
                ) : integrationRevoked ? (
                  <Badge variant="destructive" className="text-[11px] h-5">
                    Revoked
                  </Badge>
                ) : connected ? (
                  <Badge
                    variant="outline"
                    className="h-5 text-[11px] border-presence-active-border bg-presence-active-surface text-presence-active font-medium"
                  >
                    Connected
                  </Badge>
                ) : (
                  <Badge variant="secondary" className="h-5 text-[11px]">
                    Not Connected
                  </Badge>
                )}
                {user?.email && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-blue-border bg-accent-blue-surface/55 px-2.5 py-0.5 text-[11px] text-accent-blue font-medium">
                    <span className="h-1.5 w-1.5 rounded-full bg-google-blue" />
                    <span className="truncate max-w-[180px]">{user.email}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Compact Connected Quota Meter + Actions OR Connect Action */}
          {isLoading && !driveStatus ? (
            <div
              className="flex flex-wrap items-center gap-3 lg:justify-end"
              aria-hidden="true"
            >
              <Skeleton className="h-10 w-52 rounded-lg" />
              <Skeleton className="h-8 w-28 rounded-md" />
            </div>
          ) : (
            connected && (
              <div className="w-full lg:w-auto flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-3 lg:justify-end">
                <div className="flex flex-col gap-1 w-full sm:w-auto sm:min-w-[210px] rounded-lg border border-accent-blue-border/80 bg-accent-blue-surface/40 px-3 py-1.5">
                  <div className="flex items-center justify-between gap-3 text-[11px]">
                    <span className="font-medium text-text-main">
                      {quota
                        ? hasNumericLimit
                          ? `Drive Quota: ${formatFileSize(quota.usedInDrive)} of ${formatFileSize(quota.limit)} used (${quotaPct}%)`
                          : "Unlimited workspace quota"
                        : "Quota unavailable"}
                    </span>
                  </div>
                  {hasNumericLimit && (
                    <Progress value={quotaPct} max={100} className="h-1.5" />
                  )}
                  {quota && (
                    <span className="text-[10px] text-text-muted font-mono">
                      App backups: {formatFileSize(quota.usedByApp || 0)}
                      {hasNumericLimit && quota.remaining !== null
                        ? ` · ${formatFileSize(quota.remaining)} free`
                        : ""}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
                  {isSafeDriveFolderUrl(driveStatus?.folderUrl) && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs flex-1 sm:flex-initial justify-center whitespace-nowrap"
                      asChild
                    >
                      <a
                        href={driveStatus.folderUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Open Drive Folder
                        <ExternalLink className="ml-1.5 h-3.5 w-3.5 shrink-0" />
                      </a>
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs flex-1 sm:flex-initial justify-center whitespace-nowrap"
                    onClick={() => onRefreshStatus?.()}
                    disabled={isLoading}
                  >
                    <RefreshCw
                      className={`mr-1.5 h-3.5 w-3.5 shrink-0 ${isLoading ? "animate-spin" : ""}`}
                    />
                    Refresh Quota
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 text-xs flex-1 sm:flex-initial justify-center whitespace-nowrap text-presence-destructive hover:text-presence-destructive hover:bg-presence-destructive-surface/60"
                    onClick={() => setDisconnectOpen(true)}
                  >
                    <Unplug className="mr-1.5 h-3.5 w-3.5 shrink-0" />
                    Disconnect
                  </Button>
                </div>
              </div>
            )
          )}
        </div>

        {integrationRevoked && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-presence-destructive-border bg-presence-destructive-surface p-3 text-sm text-presence-destructive"
          >
            <div>
              <p className="font-medium">Drive connection revoked or expired</p>
              <p className="text-xs opacity-90">
                Your local Hub session is still active. Reconnect Google Drive
                to resume backups and restores.
              </p>
            </div>
            <Button
              size="sm"
              variant="destructive"
              onClick={handleConnect}
              disabled={connecting}
            >
              Reconnect Google Drive
            </Button>
          </div>
        )}

        {(driveErrorCode || connectError || (isError && !driveStatus)) && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-presence-destructive-border bg-presence-destructive-surface px-3 py-2 text-xs text-presence-destructive"
          >
            <span>
              {driveErrorCode
                ? getSafeDriveErrorMessage(driveErrorCode)
                : connectError ||
                  error?.message ||
                  "Failed to check Google Drive status."}
            </span>
            {isError && !driveStatus && onRetry && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-6 px-2 text-[11px]"
                onClick={onRetry}
              >
                Retry
              </Button>
            )}
          </div>
        )}

        {!isLoading &&
          !connected &&
          !integrationRevoked &&
          !(isError && !driveStatus) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-accent-blue-border/80 bg-accent-blue-surface/40 px-3.5 py-2.5">
              <p className="text-xs text-text-muted max-w-xl">
                Connect your Google Drive account to store encrypted or standard
                snapshots of your conversations, artifacts, and custom skills.
              </p>
              <div className="flex items-center gap-2">
                {connecting && electronTx ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        window.electronAPI?.openExternal(electronTx.authUrl)
                      }
                    >
                      Re-open Browser
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={handleCancelElectronTx}
                    >
                      Cancel
                    </Button>
                  </>
                ) : (
                  <Button
                    size="sm"
                    onClick={handleConnect}
                    disabled={connecting || isLoading}
                  >
                    {connecting ? "Connecting..." : "Connect Google Drive"}
                  </Button>
                )}
              </div>
            </div>
          )}
      </CardContent>

      <Dialog open={disconnectOpen} onOpenChange={setDisconnectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Disconnect Google Drive?</DialogTitle>
            <DialogDescription>
              This revokes the Drive refresh token stored in your local Hub.
              Existing snapshots on Google Drive will remain untouched, and you
              can reconnect anytime.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDisconnectOpen(false)}
              disabled={disconnecting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDisconnect}
              disabled={disconnecting}
            >
              {disconnecting ? "Disconnecting..." : "Disconnect Drive"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
