import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ALERT_FADE, EASE_OUT } from "../lib/motion";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  Lock,
  Mail,
  RefreshCw,
  Target,
  User,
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

export function SignupPage() {
  const {
    registerWithEmail,
    selectGoogleAccount,
    confirmGoogleAccount,
    cancelGoogleSelection,
    pendingGoogleAccount,
  } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    fullName: "",
    email: "",
    gradeOrMajor: "",
    learningGoal: "",
    password: "",
    confirmPassword: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const validate = () => {
    if (form.fullName.trim().length < 2) {
      return "Full name must be at least 2 characters.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      return "Please enter a valid email address.";
    }
    if (form.gradeOrMajor.trim().length < 2) {
      return "Please enter your grade level or major.";
    }
    if (form.password.length < 6) {
      return "Password must be at least 6 characters.";
    }
    if (form.password !== form.confirmPassword) {
      return "Passwords do not match.";
    }
    return "";
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationErr = validate();
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setError("");
    setLoading(true);
    try {
      const result = await registerWithEmail({
        email: form.email.trim(),
        password: form.password,
        fullName: form.fullName.trim(),
        gradeOrMajor: form.gradeOrMajor.trim(),
        learningGoal: form.learningGoal.trim() || "Master concepts step by step",
      });
      if (result?.requiresOtp) {
        navigate("/verify-otp", { replace: true });
      } else {
        navigate("/dashboard", { replace: true });
      }
    } catch (err) {
      setError(err.message || "Could not create account.");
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
      setError(err.message || "Google sign-up failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmGoogleSignup = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await confirmGoogleAccount({
        full_name: pendingGoogleAccount.displayName,
        grade_or_major: form.gradeOrMajor.trim() || undefined,
        learning_goal: form.learningGoal.trim() || undefined,
      });
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(err.message || "Could not complete Google sign-up.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-stone-50 bg-grid-pattern">
      <Navbar />

      <div className="flex-1 flex items-center justify-center px-4 py-10">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="w-full max-w-lg bg-white rounded-3xl border border-stone-200 shadow-xl shadow-stone-200/50 p-7 sm:p-9"
        >
          <div className="text-center mb-6">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-teal-700 text-white flex items-center justify-center mb-3 shadow-md shadow-teal-200">
              <GraduationCap className="w-6 h-6" />
            </div>
            <h1 className="font-display text-2xl font-bold text-stone-900">Create your SimuLearn account</h1>
            <p className="text-sm text-stone-500 mt-1">
              Personalize your AI tutor and track your study progress
            </p>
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
              <motion.form
                key="google-signup"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: EASE_OUT }}
                onSubmit={handleConfirmGoogleSignup}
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

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                  Grade / Major (Optional)
                </label>
                <div className="relative">
                  <BookOpen className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={form.gradeOrMajor}
                    onChange={(e) => setForm({ ...form, gradeOrMajor: e.target.value })}
                    placeholder="B.S. Computer Science"
                    className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                  Primary Learning Goal (Optional)
                </label>
                <div className="relative">
                  <Target className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={form.learningGoal}
                    onChange={(e) => setForm({ ...form, learningGoal: e.target.value })}
                    placeholder="Prepare for calculus & algorithms exams"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="btn-smooth w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold shadow-sm shadow-teal-200 cursor-pointer"
              >
                {loading ? "Completing Sign Up..." : `Sign Up & Continue as ${pendingGoogleAccount.email}`}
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
            </motion.form>
          ) : (
            <motion.div
              key="email-signup"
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
                Sign up with Google
              </button>

              <div className="relative my-5">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-stone-200" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-white px-3 text-stone-400 font-medium">or register with email</span>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="stagger space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1.5">Full Name *</label>
                    <div className="relative">
                      <User className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={form.fullName}
                        onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                        placeholder="Jordan Patel"
                        className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1.5">Grade / Major *</label>
                    <div className="relative">
                      <BookOpen className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={form.gradeOrMajor}
                        onChange={(e) => setForm({ ...form, gradeOrMajor: e.target.value })}
                        placeholder="B.S. Computer Science"
                        className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">Student Email *</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="jordan@university.edu"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">Primary Learning Goal</label>
                  <div className="relative">
                    <Target className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={form.learningGoal}
                      onChange={(e) => setForm({ ...form, learningGoal: e.target.value })}
                      placeholder="Prepare for calculus & algorithms exams"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1.5">Password *</label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? "text" : "password"}
                        required
                        value={form.password}
                        onChange={(e) => setForm({ ...form, password: e.target.value })}
                        placeholder="Min. 6 characters"
                        className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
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

                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1.5">Confirm Password *</label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? "text" : "password"}
                        required
                        value={form.confirmPassword}
                        onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                        placeholder="Re-enter password"
                        className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-smooth w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold shadow-sm shadow-teal-200 cursor-pointer"
                >
                  {loading ? "Creating Account..." : "Create Student Account"}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </motion.div>
          )}
          </AnimatePresence>

          <p className="mt-6 text-center text-xs sm:text-sm text-stone-500">
            Already have an account?{" "}
            <Link to="/login" className="text-teal-700 font-semibold hover:underline">
              Login here
            </Link>
          </p>
        </motion.div>
      </div>
    </div>
  );
}
