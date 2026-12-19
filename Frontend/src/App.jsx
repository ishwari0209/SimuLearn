import { Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Toaster } from "sonner";
import { AuthProvider } from "./context/AuthContext";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { PublicOnlyRoute } from "./components/PublicOnlyRoute";
import { DashboardLayout } from "./components/DashboardLayout";
import { LandingPage } from "./pages/LandingPage";
import { LoginPage } from "./pages/LoginPage";
import { SignupPage } from "./pages/SignupPage";
import { VerifyOtpPage } from "./pages/VerifyOtpPage";
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage";
import { DashboardOverviewPage } from "./pages/DashboardOverviewPage";
import { ChatbotPage } from "./pages/ChatbotPage";
import { CreateVideoPage } from "./pages/CreateVideoPage";
import { SettingsPage } from "./pages/SettingsPage";
import { studyPlanRoutes } from "./features/study-plan";
import { EASE_OUT } from "./lib/motion";

function AnimatedRoutes() {
  const location = useLocation();
  // Keep /dashboard shell mounted across dashboard child navigation;
  // DashboardLayout handles inner child page transitions cleanly.
  const topKey = location.pathname.startsWith("/dashboard")
    ? "dashboard-shell"
    : location.pathname;

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={topKey}
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -10 }}
        transition={{ duration: 0.32, ease: EASE_OUT }}
        className="min-h-screen"
      >
        <Routes location={location}>
          <Route path="/" element={<LandingPage />} />

          <Route
            path="/login"
            element={
              <PublicOnlyRoute>
                <LoginPage />
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/signup"
            element={
              <PublicOnlyRoute>
                <SignupPage />
              </PublicOnlyRoute>
            }
          />
          <Route path="/verify-otp" element={<VerifyOtpPage />} />
          <Route
            path="/forgot-password"
            element={
              <PublicOnlyRoute>
                <ForgotPasswordPage />
              </PublicOnlyRoute>
            }
          />

          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardOverviewPage />} />
            <Route path="chat" element={<ChatbotPage />} />
            <Route path="chatbot" element={<ChatbotPage />} />
            <Route path="create-video" element={<CreateVideoPage />} />
            <Route path="videos" element={<CreateVideoPage />} />
            <Route path="settings" element={<SettingsPage />} />
            {studyPlanRoutes.map((route) => (
              <Route key={route.path} path={route.path} element={route.element} />
            ))}
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </motion.div>
    </AnimatePresence>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <Toaster richColors position="top-right" />
        <BrowserRouter>
          <Suspense
            fallback={
              <div className="min-h-screen flex items-center justify-center bg-stone-50 text-sm text-stone-500">
                Loading...
              </div>
            }
          >
            <AnimatedRoutes />
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </MotionConfig>
  );
}
