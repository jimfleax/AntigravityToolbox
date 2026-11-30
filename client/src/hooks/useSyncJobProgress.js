import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getApiBaseUrl, getAuthToken } from "../api/client.js";
import { fetchSyncJob, getSyncJobEventsUrl } from "../api/sync.js";

const TERMINAL_STATUSES = new Set(["completed", "failed", "cancelled"]);

function isCrossOriginApi() {
  if (typeof window === "undefined") return false;
  const apiBase = getApiBaseUrl();
  if (!apiBase) return false;
  try {
    return (
      new URL(apiBase, window.location.origin).origin !== window.location.origin
    );
  } catch {
    return false;
  }
}

export function useSyncJobProgress({
  jobId,
  type = "backup",
  restoreId = null,
  onTerminal,
  onIntegrationError,
} = {}) {
  const queryClient = useQueryClient();
  const [job, setJob] = React.useState(null);
  const [transport, setTransport] = React.useState("idle");
  const [pollError, setPollError] = React.useState(null);

  const onTerminalRef = React.useRef(onTerminal);
  onTerminalRef.current = onTerminal;
  const onIntegrationErrorRef = React.useRef(onIntegrationError);
  onIntegrationErrorRef.current = onIntegrationError;

  React.useEffect(() => {
    if (!jobId) {
      setJob(null);
      setTransport("idle");
      setPollError(null);
      return undefined;
    }

    let cancelled = false;
    let terminalHandled = false;
    let eventSource = null;
    let pollTimer = null;

    queryClient.setQueryData(["sync", "activeJob"], {
      active: true,
      jobId,
      type,
      restoreId,
    });

    function handleJobPayload(payload) {
      if (cancelled || !payload) return;
      setJob(payload);
      if (TERMINAL_STATUSES.has(payload.status) && !terminalHandled) {
        terminalHandled = true;
        queryClient.setQueryData(["sync", "activeJob"], { active: false });
        if (payload.error?.code === "INTEGRATION_ERROR") {
          onIntegrationErrorRef.current?.(payload.error);
        }
        onTerminalRef.current?.(payload);
      }
    }

    function startPolling() {
      if (cancelled || terminalHandled) return;
      setTransport("polling");

      const pollOnce = async () => {
        if (cancelled || terminalHandled) return;
        try {
          const data = await fetchSyncJob(jobId);
          if (cancelled) return;
          setPollError(null);
          handleJobPayload(data);
          if (!TERMINAL_STATUSES.has(data?.status) && !cancelled) {
            pollTimer = setTimeout(pollOnce, 500);
          }
        } catch (err) {
          if (cancelled) return;
          if (err?.code === "INTEGRATION_ERROR") {
            terminalHandled = true;
            queryClient.setQueryData(["sync", "activeJob"], { active: false });
            onIntegrationErrorRef.current?.(err);
            return;
          }
          setPollError(err);
          pollTimer = setTimeout(pollOnce, 500);
        }
      };

      pollOnce();
    }

    const usePollingOnly =
      typeof EventSource === "undefined" ||
      Boolean(getAuthToken() && isCrossOriginApi());

    if (usePollingOnly) {
      startPolling();
    } else {
      setTransport("sse");
      try {
        eventSource = new EventSource(getSyncJobEventsUrl(jobId), {
          withCredentials: true,
        });
        const handleEvent = (e) => {
          if (cancelled) return;
          try {
            const parsed = JSON.parse(e.data);
            handleJobPayload(parsed);
            if (TERMINAL_STATUSES.has(parsed?.status)) {
              eventSource?.close();
              eventSource = null;
            }
          } catch {
            // ignore malformed frame
          }
        };

        eventSource.addEventListener("progress", handleEvent);
        eventSource.addEventListener("completed", handleEvent);
        eventSource.addEventListener("failed", handleEvent);
        eventSource.addEventListener("cancelled", handleEvent);
        eventSource.addEventListener("error", () => {
          if (cancelled || terminalHandled) return;
          if (eventSource) {
            eventSource.close();
            eventSource = null;
          }
          startPolling();
        });
      } catch {
        startPolling();
      }
    }

    return () => {
      cancelled = true;
      if (eventSource) {
        eventSource.close();
        eventSource = null;
      }
      if (pollTimer) {
        clearTimeout(pollTimer);
        pollTimer = null;
      }
      if (!terminalHandled) {
        queryClient.setQueryData(["sync", "activeJob"], { active: false });
      }
    };
  }, [jobId, type, restoreId, queryClient]);

  return { job, transport, pollError };
}
