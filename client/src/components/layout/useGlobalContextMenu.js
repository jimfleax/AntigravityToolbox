import * as React from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { QueryClientContext } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Cloud,
  Copy,
  Layers,
  LayoutDashboard,
  Maximize2,
  MessageSquare,
  Minus,
  RefreshCw,
  RotateCw,
  Search,
  Settings,
  Sparkles,
} from "lucide-react";
import { useContextMenu } from "../ui/context-menu.jsx";
import { useToast } from "../ui/toast.jsx";

export function useGlobalContextMenu({
  onOpenSearch,
  scrollContainerRef,
  includeNavigation = true,
  extraItemsBefore = [],
} = {}) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = React.useContext(QueryClientContext);
  const { openContextMenu } = useContextMenu();
  const { showSuccess } = useToast();

  return React.useCallback(
    (event) => {
      const isElectron =
        typeof window !== "undefined" && Boolean(window.electronAPI?.isElectron);
      const scrollEl =
        scrollContainerRef?.current ||
        (typeof document !== "undefined"
          ? document.getElementById("app-main-scroll")
          : null);
      const pathname = location.pathname;
      const routeText = `${pathname}${location.search || ""}`;

      const copyRoute = async () => {
        try {
          await navigator.clipboard?.writeText?.(routeText);
          showSuccess("Route copied", routeText);
        } catch {
          // Ignore clipboard write restrictions
        }
      };

      const items = [
        ...(Array.isArray(extraItemsBefore) ? extraItemsBefore : []),
        ...(extraItemsBefore?.length
          ? [{ type: "separator", id: "global-extra-sep" }]
          : []),
        ...(includeNavigation
          ? [
              {
                id: "global-back",
                label: "Back",
                icon: ArrowLeft,
                shortcut: "Alt+←",
                onSelect: () => navigate(-1),
              },
              {
                id: "global-forward",
                label: "Forward",
                icon: ArrowRight,
                shortcut: "Alt+→",
                onSelect: () => navigate(1),
              },
              { type: "separator", id: "global-hist-sep" },
            ]
          : []),
        ...(queryClient
          ? [
              {
                id: "global-refresh-data",
                label: "Refresh Data",
                icon: RefreshCw,
                onSelect: () => queryClient.invalidateQueries(),
              },
            ]
          : []),
        {
          id: "global-hard-reload",
          label: "Reload Window",
          icon: RotateCw,
          shortcut: "Ctrl+R",
          onSelect: () => {
            if (window.electronAPI?.reload) {
              window.electronAPI.reload();
            } else {
              window.location.reload();
            }
          },
        },
        ...(includeNavigation
          ? [
              { type: "separator", id: "global-nav-sep" },
              { type: "label", id: "global-nav-label", label: "Navigate" },
              {
                id: "global-nav-home",
                label: "Home",
                icon: LayoutDashboard,
                checked: pathname === "/",
                onSelect: () =>
                  navigate("/", { state: { explicitHome: true } }),
              },
              {
                id: "global-nav-conversations",
                label: "Conversations",
                icon: MessageSquare,
                checked: pathname.startsWith("/conversations"),
                onSelect: () => navigate("/conversations"),
              },
              {
                id: "global-nav-artifacts",
                label: "Artifacts",
                icon: Layers,
                checked: pathname.startsWith("/artifacts"),
                onSelect: () => navigate("/artifacts"),
              },
              {
                id: "global-nav-skills",
                label: "Skills",
                icon: Sparkles,
                checked: pathname.startsWith("/skills"),
                onSelect: () => navigate("/skills"),
              },
              {
                id: "global-nav-sync",
                label: "Cloud Sync",
                icon: Cloud,
                checked: pathname.startsWith("/sync"),
                onSelect: () => navigate("/sync"),
              },
              {
                id: "global-nav-settings",
                label: "Settings",
                icon: Settings,
                checked: pathname.startsWith("/settings"),
                onSelect: () => navigate("/settings"),
              },
            ]
          : []),
        { type: "separator", id: "global-utils-sep" },
        ...(onOpenSearch
          ? [
              {
                id: "global-search",
                label: "Global Search",
                icon: Search,
                shortcut: "⌘K",
                variant: "accent",
                onSelect: onOpenSearch,
              },
            ]
          : []),
        ...(scrollEl
          ? [
              {
                id: "global-scroll-top",
                label: "Scroll to Top",
                icon: ArrowUp,
                onSelect: () =>
                  scrollEl.scrollTo?.({ top: 0, behavior: "smooth" }),
              },
              {
                id: "global-scroll-bottom",
                label: "Scroll to Bottom",
                icon: ArrowDown,
                onSelect: () =>
                  scrollEl.scrollTo?.({
                    top: scrollEl.scrollHeight,
                    behavior: "smooth",
                  }),
              },
            ]
          : []),
        {
          id: "global-copy-route",
          label: "Copy Current Route",
          icon: Copy,
          onSelect: copyRoute,
        },
        ...(isElectron
          ? [
              { type: "separator", id: "global-win-sep" },
              {
                id: "global-win-minimize",
                label: "Minimize Window",
                icon: Minus,
                onSelect: () => window.electronAPI?.minimize?.(),
              },
              {
                id: "global-win-maximize",
                label: "Maximize / Restore",
                icon: Maximize2,
                onSelect: () => window.electronAPI?.maximize?.(),
              },
            ]
          : []),
      ];

      openContextMenu(event, items, { label: "Global navigation menu" });
    },
    [
      extraItemsBefore,
      includeNavigation,
      location.pathname,
      location.search,
      navigate,
      onOpenSearch,
      openContextMenu,
      queryClient,
      scrollContainerRef,
      showSuccess,
    ],
  );
}
