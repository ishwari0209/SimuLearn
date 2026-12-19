import { useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Mail,
  MailCheck,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { Navbar } from "../components/Navbar";
import { ALERT_FADE, EASE_OUT } from "../lib/motion";

export function ForgotPasswordPage() {
  const { sendPasswordReset } = useAuth();
  const [email, setEmail] = useState("");
  const [sentToEmail, setSentToEmail] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    const cleaned = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      setError("Please enter a valid registered email address.");
      return;
    }

    setLoading(true);
    try {
      await sendPasswordReset(cleaned);
      setSentToEmail(cleaned);
    } catch (err) {
      setError(err.message || "Unable to send password reset email.");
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
          transition={{ duration: 0.35, ease: EASE_OUT }}
          className="w-full max-w-md bg-white rounded-3xl border border-stone-200 shadow-xl shadow-stone-200/50 p-7 sm:p-9"
        >
          <AnimatePresence mode="wait">
            {sentToEmail ? (
              <motion.div
                key="reset-sent-success"
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.28, ease: EASE_OUT }}
                className="text-center space-y-5"
              >
                <motion.div
                  initial={{ scale: 0.75, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.3, delay: 0.05, ease: EASE_OUT }}
                  className="w-16 h-16 mx-auto rounded-2xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center shadow-sm"
                >
                  <MailCheck className="w-8 h-8" />
                </motion.div>

                <div className="space-y-2">
                  <h1 className="font-display text-2xl font-bold text-stone-900">
                    Reset link sent!
                  </h1>
                  <p className="text-sm text-stone-600 leading-relaxed">
                    We sent a password reset email to{" "}
                    <strong className="text-stone-900">{sentToEmail}</strong>. Open the link in
                    your inbox to choose a new password, then sign in again.
                  </p>
                </div>

                <div className="rounded-xl border border-teal-100 bg-teal-50/70 px-4 py-3 text-xs text-teal-900 flex items-start gap-2 text-left">
                  <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                  <span>
                    Didn&apos;t receive it? Check your spam folder or try again with your registered
                    email.
                  </span>
                </div>

                <div className="space-y-2.5 pt-1">
                  <Link
                    to="/login"
                    className="btn-smooth w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold shadow-sm shadow-teal-200"
                  >
                    Return to Login
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setSentToEmail("");
                      setError("");
                    }}
                    className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold text-stone-600 hover:text-stone-900 hover:bg-stone-100 transition-colors cursor-pointer"
                  >
                    Try a different email
                  </button>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="reset-request-form"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.24, ease: EASE_OUT }}
              >
                <div className="text-center mb-7">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-teal-700 text-white flex items-center justify-center mb-3 shadow-md shadow-teal-200">
                    <KeyRound className="w-6 h-6" />
                  </div>
                  <h1 className="font-display text-2xl font-bold text-stone-900">
                    Forgot password?
                  </h1>
                  <p className="text-sm text-stone-500 mt-1.5 leading-relaxed">
                    Enter your registered email and we&apos;ll send you a Firebase password reset
                    link.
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

                <form onSubmit={handleSubmit} className="stagger space-y-4">
                  <div>
                    <label
                      htmlFor="reset-email"
                      className="block text-xs font-semibold text-stone-700 mb-1.5"
                    >
                      Registered Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="reset-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="student@university.edu"
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="btn-smooth w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold shadow-sm shadow-teal-200 cursor-pointer"
                  >
                    {loading ? "Sending Reset Email..." : "Send Reset Link"}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>

                <div className="mt-6 text-center">
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-teal-700 hover:underline"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back to Login
                  </Link>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>
    </div>
  );
}
