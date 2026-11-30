import * as React from "react";
import { Lock } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog.jsx";
import { Button } from "../ui/button.jsx";
import { Input } from "../ui/input.jsx";
import { Switch } from "../ui/switch.jsx";

function getPassphraseStrength(value) {
  if (!value) return { label: "Empty", score: 0 };
  let score = 0;
  if (value.length >= 8) score += 1;
  if (value.length >= 12) score += 1;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score += 1;
  if (/[0-9]/.test(value) && /[^A-Za-z0-9]/.test(value)) score += 1;
  const labels = ["Weak", "Fair", "Good", "Strong", "Very Strong"];
  return { label: labels[score] || "Weak", score };
}

export function PassphraseDialog({
  open,
  onOpenChange,
  mode = "setup",
  errorMessage = null,
  isSubmitting = false,
  onClearError,
  onSubmit,
}) {
  const [passphrase, setPassphrase] = React.useState("");
  const [confirmPassphrase, setConfirmPassphrase] = React.useState("");
  const [rememberPassphrase, setRememberPassphrase] = React.useState(false);
  const [localError, setLocalError] = React.useState(null);

  React.useEffect(() => {
    if (!open) {
      setPassphrase("");
      setConfirmPassphrase("");
      setLocalError(null);
    }
  }, [open]);

  const isSetup = mode === "setup";
  const strength = getPassphraseStrength(passphrase);
  const activeError = errorMessage || localError;

  function handlePassphraseChange(e) {
    setPassphrase(e.target.value);
    setLocalError(null);
    onClearError?.();
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    if (!passphrase) {
      setLocalError("Passphrase is required.");
      return;
    }
    if (isSetup) {
      if (passphrase.length < 8) {
        setLocalError("Passphrase must be at least 8 characters long.");
        return;
      }
      if (passphrase !== confirmPassphrase) {
        setLocalError("Passphrases do not match.");
        return;
      }
    }
    await onSubmit?.({ passphrase, rememberPassphrase });
  }

  const title = isSetup
    ? "Set Encryption Passphrase"
    : mode === "unlock_backup"
      ? "Enter Backup Passphrase"
      : "Unlock Encrypted Snapshot";

  const description = isSetup
    ? "Your passphrase derives an AES-256-GCM key locally. Store it safely — it cannot be recovered if lost."
    : "Enter the passphrase used to encrypt this backup.";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={handleFormSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-accent-blue" />
              {title}
            </DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>

          {activeError && (
            <div
              role="alert"
              className="rounded-md border border-presence-destructive-border bg-presence-destructive-surface px-3 py-2 text-xs text-presence-destructive"
            >
              {activeError}
            </div>
          )}

          <div className="space-y-3">
            <div className="space-y-1.5">
              <label
                htmlFor="sync-passphrase-input"
                className="text-xs font-medium text-text-main"
              >
                {isSetup ? "New Passphrase" : "Decryption Passphrase"}
              </label>
              <Input
                id="sync-passphrase-input"
                type="password"
                autoComplete="new-password"
                value={passphrase}
                onChange={handlePassphraseChange}
                placeholder="Enter passphrase"
                disabled={isSubmitting}
              />
              {isSetup && passphrase && (
                <p className="text-[11px] text-text-muted">
                  Strength:{" "}
                  <span className="font-medium text-text-main">
                    {strength.label}
                  </span>
                </p>
              )}
            </div>

            {isSetup && (
              <>
                <div className="space-y-1.5">
                  <label
                    htmlFor="sync-passphrase-confirm"
                    className="text-xs font-medium text-text-main"
                  >
                    Confirm Passphrase
                  </label>
                  <Input
                    id="sync-passphrase-confirm"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassphrase}
                    onChange={(e) => {
                      setConfirmPassphrase(e.target.value);
                      setLocalError(null);
                    }}
                    placeholder="Re-enter passphrase"
                    disabled={isSubmitting}
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg border border-border-subtle bg-surface-hover/40 px-3 py-2">
                  <label
                    htmlFor="remember-passphrase-switch"
                    className="text-xs text-text-muted"
                  >
                    Remember passphrase securely on this device
                  </label>
                  <Switch
                    id="remember-passphrase-switch"
                    checked={rememberPassphrase}
                    onCheckedChange={setRememberPassphrase}
                    disabled={isSubmitting}
                  />
                </div>
              </>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting
                ? "Verifying..."
                : isSetup
                  ? "Save Passphrase"
                  : "Unlock"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
