import * as React from "react";
import { useToast } from "../components/ui/toast.jsx";

/**
 * Custom hook for unified clipboard copying with standardized toast notifications.
 */
export function useClipboardAction() {
  const { showSuccess, showError } = useToast();

  const copy = React.useCallback(
    async (text, title = "Copied to clipboard", description) => {
      if (!text) return false;
      try {
        await navigator.clipboard.writeText(text);
        showSuccess(title, description || text);
        return true;
      } catch (err) {
        showError("Failed to copy", err.message);
        return false;
      }
    },
    [showSuccess, showError],
  );

  return copy;
}

export default useClipboardAction;
