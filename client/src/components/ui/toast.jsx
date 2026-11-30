import * as React from "react";
import { cn } from "../../lib/utils.js";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

const ToastContext = React.createContext({
  showToast: () => {},
  showSuccess: () => {},
  showError: () => {},
});

export const ToastProviderMarkerContext = React.createContext(false);

export function ToastProvider({ children }) {
  const hasParentProvider = React.useContext(ToastProviderMarkerContext);
  const [toasts, setToasts] = React.useState([]);

  const removeToast = React.useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = React.useCallback(
    ({ title, description, variant = "default", duration = 3500 }) => {
      const id = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      const newToast = { id, title, description, variant };

      setToasts((prev) => [...prev, newToast]);

      if (duration > 0) {
        setTimeout(() => {
          removeToast(id);
        }, duration);
      }
    },
    [removeToast],
  );

  const showSuccess = React.useCallback(
    (title, description) => {
      showToast({ title, description, variant: "success" });
    },
    [showToast],
  );

  const showError = React.useCallback(
    (title, description) => {
      showToast({ title, description, variant: "destructive" });
    },
    [showToast],
  );

  const contextValue = React.useMemo(
    () => ({ showToast, showSuccess, showError }),
    [showToast, showSuccess, showError],
  );

  if (hasParentProvider) {
    return children;
  }

  return (
    <ToastProviderMarkerContext.Provider value={true}>
      <ToastContext.Provider value={contextValue}>
        {children}
        <div
          role="region"
          aria-live="polite"
          aria-label="Notifications"
          className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={cn(
                "pointer-events-auto flex items-start gap-3 rounded-lg border p-3.5 shadow-xl transition-all duration-200 animate-in slide-in-from-bottom-3",
                t.variant === "success" &&
                  "bg-presence-active-surface border-presence-active-border text-presence-active",
                t.variant === "destructive" &&
                  "bg-presence-destructive-surface border-presence-destructive-border text-presence-destructive",
                t.variant === "default" &&
                  "bg-card border-border-subtle text-text-main shadow-md",
              )}
            >
              {t.variant === "success" && (
                <CheckCircle2 className="h-5 w-5 text-presence-active shrink-0 mt-0.5" />
              )}
              {t.variant === "destructive" && (
                <AlertCircle className="h-5 w-5 text-presence-destructive shrink-0 mt-0.5" />
              )}
              {t.variant === "default" && (
                <Info className="h-5 w-5 text-accent-blue shrink-0 mt-0.5" />
              )}

              <div className="flex-1">
                <h5 className="text-xs font-semibold">{t.title}</h5>
                {t.description && (
                  <p className="text-xs opacity-90 mt-0.5">{t.description}</p>
                )}
              </div>

              <button
                onClick={() => removeToast(t.id)}
                aria-label="Dismiss notification"
                className="text-text-muted hover:text-text-main p-1 rounded-md transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </ToastContext.Provider>
    </ToastProviderMarkerContext.Provider>
  );
}

export function useToast() {
  const context = React.useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return context;
}
