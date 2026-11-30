import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth.jsx";
import { sanitizeRedirectPath } from "../../api/auth.js";
import { PageSkeleton } from "../common/PageSkeleton.jsx";

export function ProtectedRoute({ children }) {
  const { authenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div
        className="min-h-screen bg-canvas p-6"
        aria-busy="true"
        aria-label="Checking session"
      >
        <PageSkeleton />
      </div>
    );
  }

  if (!authenticated) {
    const rawTarget = `${location.pathname}${location.search || ""}${location.hash || ""}`;
    const safePath = sanitizeRedirectPath(rawTarget);
    const signinUrl =
      safePath === "/"
        ? "/signin"
        : `/signin?redirect=${encodeURIComponent(safePath)}`;
    return <Navigate to={signinUrl} replace />;
  }

  return children ?? <Outlet />;
}

export default ProtectedRoute;
