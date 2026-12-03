import { motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  AlertTriangle,
  Lightbulb,
  RefreshCw,
} from "lucide-react";
import { TitleBar } from "./TitleBar.jsx";
import { AmbientBootBackdrop } from "./AmbientBootBackdrop.jsx";
import { useGlobalContextMenu } from "./useGlobalContextMenu.js";
import { Card } from "../ui/card.jsx";
import { Badge } from "../ui/badge.jsx";
import { Button } from "../ui/button.jsx";
import { useSettings } from "../../hooks/useSettings.js";

const EASE_OUT_EXPO = [0.22, 1, 0.36, 1];

const FALLBACK_ISSUE = {
  reason: "SERVICE_UNREACHABLE",
  severity: "error",
  title: "Workspace check could not complete",
  message:
    "Antigravity Toolbox couldn't verify your local workspace files because its background service didn't respond in time.",
  tip: "Wait a moment and click Check Again. If you are running from a desktop window, you can also reload the window from the top bar.",
  missingLabels: [],
};

/**
 * Full-screen startup gate displayed instead of the dashboard when crucial
 * local Antigravity paths or files are missing or unreadable.
 */
export function BootUnavailableScreen({
  issue,
  isRetrying = false,
  onRetry,
}) {
  const { settings } = useSettings();
  const prefersReducedMotion = useReducedMotion();
  const shouldReduceMotion = Boolean(
    prefersReducedMotion ||
      settings?.animationsEnabled === false ||
      (typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches),
  );

  const activeIssue = issue || FALLBACK_ISSUE;
  const isError = activeIssue.severity === "error";
  const StatusIcon = isError ? AlertCircle : AlertTriangle;
  const missingLabels = Array.isArray(activeIssue.missingLabels)
    ? activeIssue.missingLabels
    : [];

  const handleContextMenu = useGlobalContextMenu({
    includeNavigation: false,
    extraItemsBefore: [
      {
        id: "boot-recheck",
        label: "Check Again",
        icon: RefreshCw,
        variant: "accent",
        disabled: isRetrying,
        onSelect: () => onRetry?.(),
      },
    ],
  });

  const statusToneClass = isError
    ? "bg-presence-destructive-surface border-presence-destructive-border text-presence-destructive"
    : "bg-presence-warning-surface border-presence-warning-border text-presence-warning";

  const statusDotClass = isError
    ? "bg-presence-destructive"
    : "bg-presence-warning";

  return (
    <div
      onContextMenu={handleContextMenu}
      className="relative h-screen overflow-hidden flex flex-col bg-canvas text-text-main font-sans"
      role="alertdialog"
      aria-labelledby="boot-unavailable-title"
      aria-describedby="boot-unavailable-message"
    >
      <TitleBar />

      <main className="relative flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex items-center justify-center p-4 sm:p-6">
        <AmbientBootBackdrop
          shouldReduceMotion={shouldReduceMotion}
          intensity="subtle"
        />

        <motion.div
          initial={
            shouldReduceMotion ? false : { opacity: 0, y: 12, scale: 0.985 }
          }
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { duration: 0.4, ease: EASE_OUT_EXPO }
          }
          className="relative z-10 w-full max-w-lg mx-auto my-auto"
        >
          <Card
            accent="none"
            className="w-full rounded-2xl border-border-subtle bg-card/95 backdrop-blur-xs p-7 sm:p-8 shadow-sm space-y-6"
          >
            {/* Branding Header */}
            <motion.div
              initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { duration: 0.35, delay: 0.05, ease: EASE_OUT_EXPO }
              }
              className="flex flex-col items-center text-center space-y-3"
            >
              <img
                src="/icon-192x192.png"
                alt="Antigravity Toolbox"
                className="h-14 w-14 rounded-2xl shadow-xs mx-auto select-none"
                draggable={false}
              />
              <div className="flex items-center justify-center gap-2">
                <h1 className="font-sans font-bold text-2xl tracking-tight text-text-main">
                  Antigravity Toolbox
                </h1>
                <Badge variant="default">v1</Badge>
              </div>
            </motion.div>

            <div className="h-px w-full bg-border-subtle/75" aria-hidden="true" />

            {/* Centered Problem Statement */}
            <motion.div
              initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { duration: 0.35, delay: 0.11, ease: EASE_OUT_EXPO }
              }
              className="flex flex-col items-center text-center space-y-3"
            >
              <div
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${statusToneClass}`}
              >
                <span className="relative flex h-2 w-2" aria-hidden="true">
                  {!shouldReduceMotion && (
                    <span
                      className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-50 ${statusDotClass}`}
                    />
                  )}
                  <span
                    className={`relative inline-flex rounded-full h-2 w-2 ${statusDotClass}`}
                  />
                </span>
                <StatusIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Setup Required</span>
              </div>

              <h2
                id="boot-unavailable-title"
                className="text-lg font-semibold tracking-tight text-text-main"
              >
                {activeIssue.title}
              </h2>

              <p
                id="boot-unavailable-message"
                className="text-sm text-text-muted leading-relaxed max-w-md mx-auto select-text"
              >
                {activeIssue.message}
              </p>

              {missingLabels.length > 0 && (
                <div
                  className="flex flex-wrap items-center justify-center gap-1.5 pt-1"
                  aria-label="Unavailable workspace items"
                >
                  {missingLabels.map((label) => (
                    <Badge
                      key={label}
                      variant={isError ? "destructive" : "warning"}
                      className="text-[11px] font-medium"
                    >
                      {label}
                    </Badge>
                  ))}
                </div>
              )}
            </motion.div>

            {/* Solution Tip */}
            <motion.div
              initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { duration: 0.35, delay: 0.17, ease: EASE_OUT_EXPO }
              }
              className="rounded-xl border border-accent-blue-border/90 bg-accent-blue-surface/45 p-4 text-center space-y-1.5"
            >
              <div className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-accent-blue">
                <Lightbulb className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>How to fix this</span>
              </div>
              <p className="text-xs sm:text-[13px] text-text-main/90 leading-relaxed select-text">
                {activeIssue.tip}
              </p>
            </motion.div>

            {/* Action */}
            <motion.div
              initial={shouldReduceMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { duration: 0.35, delay: 0.22, ease: EASE_OUT_EXPO }
              }
              className="flex justify-center pt-1"
            >
              <Button
                type="button"
                variant="default"
                size="lg"
                onClick={() => onRetry?.()}
                disabled={isRetrying}
                aria-busy={isRetrying}
                className="min-w-[172px] h-10 gap-2 shadow-xs"
              >
                <RefreshCw
                  className={`h-4 w-4 ${isRetrying ? "animate-spin motion-reduce:animate-none" : ""}`}
                  aria-hidden="true"
                />
                <span>{isRetrying ? "Checking..." : "Check Again"}</span>
              </Button>
            </motion.div>
          </Card>
        </motion.div>
      </main>
    </div>
  );
}

export default BootUnavailableScreen;
