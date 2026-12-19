import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ALERT_FADE, EASE_OUT } from "../lib/motion";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  Lock,
  Mail,
  RefreshCw,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { Navbar } from "../components/Navbar";

function GoogleIcon() {
  return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.24 1.25-.96 2.31-2.04 3.02l3.3 2.56c1.92-1.77 3.04-4.38 3.04-7.48 0-.72-.06-1.41-.19-2.08H12z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.7 0 4.96-.9 6.61-2.42l-3.3-2.56c-.91.61-2.08.97-3.31.97-2.54 0-4.7-1.72-5.47-4.03H3.12v2.64C4.76 19.86 8.12 22 12 22z"
      />
      <path
        fill="#FBBC05"
        d="M6.53 13.96A5.95 5.95 0 0 1 6.2 12c0-.68.12-1.34.33-1.96V7.4H3.12A9.97 9.97 0 0 0 2 12c0 1.61.39 3.14 1.12 4.6l3.41-2.64z"
      />
      <path
        fill="#4285F4"
        d="M12 6.01c1.47 0 2.79.51 3.83 1.5l2.87-2.87C16.95 3.01 14.7 2 12 2 8.12 2 4.76 4.14 3.12 7.4l3.41 2.64C7.3 7.73 9.46 6.01 12 6.01z"
      />
    </svg>
  );
}

export function LoginPage() {
  const {
    loginWithEmail,
    selectGoogleAccount,
    confirmGoogleAccount,
    cancelGoogleSelection,
    pendingGoogleAccount,
  } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!email.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setLoading(true);
    try {
      await loginWithEmail({ email: email.trim(), password });
      navigate("/dashboard", { replace: true });
    } catch (err) {
      if (err?.code === "EMAIL_NOT_VERIFIED") {
        navigate("/verify-otp", { replace: true });
        return;
      }
      setError(err.message || "Unable to sign in. Please check your credentials.");
    } finally {
      setLoading(false);
    }
  };

  const handleChooseGoogleAccount = async () => {
    setError("");
    setLoading(true);
    try {
      await selectGoogleAccount();
    } catch (err) {
      setError(err.message || "Google sign-in failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmGoogle = async () => {
    setError("");
    setLoading(true);
    try {
      await confirmGoogleAccount({});
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(err.message || "Could not complete Google sign-in.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-stone-50 bg-grid-pattern">
      <Navbar />

      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="w-full max-w-md bg-white rounded-3xl border border-stone-200 shadow-xl shadow-stone-200/50 p-7 sm:p-9"
        >
          <div className="text-center mb-7">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-teal-700 text-white flex items-center justify-center mb-3 shadow-md shadow-teal-200">
              <GraduationCap className="w-6 h-6" />
            </div>
            <h1 className="font-display text-2xl font-bold text-stone-900">Welcome back</h1>
            <p className="text-sm text-stone-500 mt-1">Sign in to continue your SimuLearn sessions</p>
          </div>

          <AnimatePresence>
            {error && (
              <motion.div
                {...ALERT_FADE}
                className="mb-5 flex items-start gap-2.5 px-3.5 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence mode="wait">
            {pendingGoogleAccount ? (
              <motion.div
                key="google-confirm"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: EASE_OUT }}
                className="space-y-4"
              >
              <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-teal-800">
                  <CheckCircle2 className="w-4 h-4 text-teal-700" />
                  Selected Google Account
                </div>

                <div className="flex items-center gap-3 bg-white rounded-xl border border-stone-200 p-3">
                  {pendingGoogleAccount.photoURL ? (
                    <img
                      src={pendingGoogleAccount.photoURL}
                      alt={pendingGoogleAccount.displayName}
                      className="w-10 h-10 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-teal-100 text-teal-800 font-bold text-sm flex items-center justify-center shrink-0">
                      {(pendingGoogleAccount.displayName || "S")[0].toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-stone-900 truncate">
                      {pendingGoogleAccount.displayName}
                    </p>
                    <p className="text-xs text-stone-600 truncate">
                      {pendingGoogleAccount.email}
                    </p>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleConfirmGoogle}
                disabled={loading}
                className="btn-smooth w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold shadow-sm shadow-teal-200 cursor-pointer"
              >
                {loading ? "Signing in..." : `Continue as ${pendingGoogleAccount.email}`}
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleChooseGoogleAccount}
                  disabled={loading}
                  className="btn-smooth flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Switch Google Account
                </button>
                <button
                  type="button"
                  onClick={cancelGoogleSelection}
                  disabled={loading}
                  className="px-3 py-2.5 rounded-xl text-xs font-semibold text-stone-500 hover:text-stone-800 hover:bg-stone-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="email-login"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: EASE_OUT }}
            >
              <button
                type="button"
                onClick={handleChooseGoogleAccount}
                disabled={loading}
                className="btn-smooth w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                <GoogleIcon />
                Continue with Google
              </button>

              <div className="relative my-6">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-stone-200" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-white px-3 text-stone-400 font-medium">or sign in with email</span>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="stagger space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">Email Address</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="student@university.edu"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-stone-700">Password</label>
                    <Link
                      to="/forgot-password"
                      className="text-xs font-semibold text-teal-700 hover:underline"
                    >
                      Forgot Password?
                    </Link>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600"
                      aria-label="Toggle password visibility"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-smooth w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold shadow-sm shadow-teal-200 cursor-pointer"
                >
                  {loading ? "Signing in..." : "Login"}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </motion.div>
          )}
          </AnimatePresence>

          <p className="mt-6 text-center text-xs sm:text-sm text-stone-500">
            New to SimuLearn?{" "}
            <Link to="/signup" className="text-teal-700 font-semibold hover:underline">
              Create a student account
            </Link>
          </p>
        </motion.div>
      </div>
    </div>
  );
}
