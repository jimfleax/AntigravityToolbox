import * as React from "react";
import { fetchSystemPreflight } from "../../api/system.js";
import { BootScreen } from "./BootScreen.jsx";
import { BootUnavailableScreen } from "./BootUnavailableScreen.jsx";

const SERVICE_ERROR_ISSUE = Object.freeze({
  reason: "SERVICE_UNREACHABLE",
  severity: "error",
  title: "Workspace check could not complete",
  message:
    "Antigravity Toolbox couldn't verify your local workspace files because its background service didn't respond in time.",
  tip: "Wait a moment and click Check Again. If you are running from a desktop window, you can also reload the window from the top bar.",
  missingLabels: [],
});

/**
 * Gates application startup on /api/system/preflight.
 * Keeps the dashboard and auth routes unmounted when crucial local paths or files are missing.
 */
export function BootPreflightGate({ children, checkFn = fetchSystemPreflight }) {
  const [status, setStatus] = React.useState("checking"); // 'checking' | 'ready' | 'unready'
  const [issue, setIssue] = React.useState(null);
  const [isRetrying, setIsRetrying] = React.useState(false);
  const [bootOverlayActive, setBootOverlayActive] = React.useState(true);
  const mountedRef = React.useRef(true);
  const abortRef = React.useRef(null);

  const runPreflight = React.useCallback(
    async ({ isRetry = false } = {}) => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      if (isRetry) {
        setIsRetrying(true);
      }

      try {
        const res = await checkFn({ signal: controller.signal });
        if (!mountedRef.current || controller.signal.aborted) return;

        if (res && res.ready === true) {
          setIssue(null);
          setStatus("ready");
        } else {
          setIssue({
            reason: res?.reason || "DATA_DIR_MISSING",
            severity: res?.severity || "warning",
            title: res?.title || "Antigravity workspace data wasn't found",
            message:
              res?.message ||
              "Antigravity Toolbox couldn't locate your local Antigravity data folder on this device.",
            tip:
              res?.tip ||
              "Open Antigravity (IDE or CLI) once so it creates your local workspace files, then check again.",
            missingLabels: Array.isArray(res?.missingLabels)
              ? res.missingLabels
              : [],
          });
          setStatus("unready");
        }
      } catch (err) {
        if (err?.name === "AbortError" || !mountedRef.current) return;
        setIssue(SERVICE_ERROR_ISSUE);
        setStatus("unready");
      } finally {
        if (mountedRef.current && abortRef.current === controller) {
          setIsRetrying(false);
        }
      }
    },
    [checkFn],
  );

  React.useEffect(() => {
    mountedRef.current = true;
    runPreflight();
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, [runPreflight]);

  const handleRetry = React.useCallback(() => {
    runPreflight({ isRetry: true });
  }, [runPreflight]);

  const handleBootDismissed = React.useCallback(() => {
    setBootOverlayActive(false);
  }, []);

  const isChecking = status === "checking";
  const isUnready = status === "unready";

  return (
    <>
      {bootOverlayActive && (
        <BootScreen
          holdOpen={isChecking}
          skipHold={isUnready}
          onDismissed={handleBootDismissed}
        />
      )}

      {isUnready ? (
        <BootUnavailableScreen
          issue={issue}
          isRetrying={isRetrying}
          onRetry={handleRetry}
        />
      ) : status === "ready" ? (
        children
      ) : null}
    </>
  );
}

export default BootPreflightGate;
