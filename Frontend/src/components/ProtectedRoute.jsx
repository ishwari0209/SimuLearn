import { Navigate, useLocation } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export function ProtectedRoute({ children }) {
  const { user, loading, pendingVerification } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-stone-50 gap-3 text-stone-600">
        <Loader2 className="w-8 h-8 animate-spin text-teal-700" />
        <p className="text-sm font-medium">Loading your SimuLearn workspace...</p>
      </div>
    );
  }

  if (!user) {
    if (pendingVerification) {
      return <Navigate to="/verify-otp" replace />;
    }
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return children;
}
