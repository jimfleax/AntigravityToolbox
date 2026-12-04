import * as React from "react";

export const ROUTES = Object.freeze({
  HOME: "/",
  PRIVACY: "/privacy",
  TERMS: "/terms",
});

const ROUTE_ALIASES = Object.freeze({
  "/": ROUTES.HOME,
  "/index.html": ROUTES.HOME,
  "/privacy": ROUTES.PRIVACY,
  "/privacy-policy": ROUTES.PRIVACY,
  "/terms": ROUTES.TERMS,
  "/terms-and-conditions": ROUTES.TERMS,
  "/terms-of-service": ROUTES.TERMS,
});

const ROUTE_CHANGE_EVENT = "showcase:navigate";

export function normalizePathname(rawPath = "/") {
  if (typeof rawPath !== "string" || !rawPath.trim()) {
    return ROUTES.HOME;
  }
  const pathOnly = rawPath.split(/[?#]/)[0] || "/";
  const trimmed =
    pathOnly.length > 1 ? pathOnly.replace(/\/+$/, "").toLowerCase() : "/";
  return ROUTE_ALIASES[trimmed] || ROUTES.HOME;
}

export function getCurrentPathname() {
  if (typeof window === "undefined") return ROUTES.HOME;
  return normalizePathname(window.location.pathname);
}

export function navigateTo(to, { replace = false } = {}) {
  if (typeof window === "undefined") return;
  const target = typeof to === "string" && to.startsWith("/") ? to : ROUTES.HOME;
  const currentFull = `${window.location.pathname}${window.location.search}${window.location.hash}`;

  if (currentFull !== target) {
    if (replace) {
      window.history.replaceState({}, "", target);
    } else {
      window.history.pushState({}, "", target);
    }
  }

  window.dispatchEvent(new CustomEvent(ROUTE_CHANGE_EVENT));
}

export function useShowcaseRoute() {
  const [pathname, setPathname] = React.useState(getCurrentPathname);

  React.useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const syncRoute = () => {
      setPathname(getCurrentPathname());
    };

    window.addEventListener("popstate", syncRoute);
    window.addEventListener(ROUTE_CHANGE_EVENT, syncRoute);
    return () => {
      window.removeEventListener("popstate", syncRoute);
      window.removeEventListener(ROUTE_CHANGE_EVENT, syncRoute);
    };
  }, []);

  return pathname;
}

function isModifiedClick(event) {
  return (
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    event.button !== 0
  );
}

export function ShowcaseLink({ to, onClick, children, ...props }) {
  const handleClick = React.useCallback(
    (event) => {
      onClick?.(event);
      if (event.defaultPrevented || isModifiedClick(event)) {
        return;
      }
      if (typeof to === "string" && to.startsWith("/")) {
        event.preventDefault();
        navigateTo(to);
      }
    },
    [onClick, to],
  );

  return (
    <a href={to} onClick={handleClick} {...props}>
      {children}
    </a>
  );
}
