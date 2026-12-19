import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  MailCheck,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { Navbar } from "../components/Navbar";
import { ALERT_FADE, EASE_OUT } from "../lib/motion";

const OTP_LENGTH = 6;

function formatCountdown(totalSeconds) {
  const secs = Math.max(0, Number(totalSeconds) || 0);
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export function VerifyOtpPage() {
  const {
    user,
    loading: authLoading,
    pendingVerification,
    verifyEmailOtp,
    completeEmailVerification,
    resendEmailOtp,
    fetchOtpStatus,
    clearPendingVerification,
  } = useAuth();
  const navigate = useNavigate();

  const [digits, setDigits] = useState(Array(OTP_LENGTH).fill(""));
  const [expiresIn, setExpiresIn] = useState(pendingVerification?.expiresInSeconds ?? 300);
  const [cooldown, setCooldown] = useState(pendingVerification?.cooldownSeconds ?? 60);
  const [attemptsRemaining, setAttemptsRemaining] = useState(5);
  const [error, setError] = useState(pendingVerification?.sendError || "");
  const [info, setInfo] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [verifiedProfile, setVerifiedProfile] = useState(null);
  const inputRefs = useRef([]);

  useEffect(() => {
    let active = true;
    if (!pendingVerification) return undefined;

    fetchOtpStatus()
      .then((statusData) => {
        if (!active || !statusData) return;
        if (statusData.email_verified) {
          setVerifiedProfile((prev) => prev || user || { email: statusData.email });
          return;
        }
        setExpiresIn(statusData.expires_in_remaining ?? 0);
        setCooldown(statusData.cooldown_remaining ?? 0);
        setAttemptsRemaining(statusData.attempts_remaining ?? 5);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [pendingVerification?.uid, fetchOtpStatus, user]);

  useEffect(() => {
    if (verifiedProfile) return undefined;
    const timer = setInterval(() => {
      setExpiresIn((prev) => (prev > 0 ? prev - 1 : 0));
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [verifiedProfile]);

  useEffect(() => {
    if (!verifiedProfile && pendingVerification) {
      inputRefs.current[0]?.focus();
    }
  }, [verifiedProfile, pendingVerification?.uid]);

  const code = digits.join("");
  const targetEmail = verifiedProfile?.email || pendingVerification?.email || user?.email || "";

  const handleDigitChange = (index, rawValue) => {
    const cleaned = rawValue.replace(/\D/g, "");
    if (!cleaned) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      return;
    }

    if (cleaned.length > 1) {
      const next = Array(OTP_LENGTH).fill("");
      for (let i = 0; i < OTP_LENGTH; i += 1) {
        next[i] = cleaned[i] || "";
      }
      setDigits(next);
      const focusIdx = Math.min(cleaned.length, OTP_LENGTH - 1);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    setDigits((prev) => {
      const next = [...prev];
      next[index] = cleaned;
      return next;
    });
    if (index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index, e) => {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
    if (e.key === "ArrowLeft" && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
    if (e.key === "ArrowRight" && index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pasted = (e.clipboardData.getData("text") || "").replace(/\D/g, "").slice(0, OTP_LENGTH);
    if (!pasted) return;
    const next = Array(OTP_LENGTH).fill("");
    for (let i = 0; i < pasted.length; i += 1) {
      next[i] = pasted[i];
    }
    setDigits(next);
    inputRefs.current[Math.min(pasted.length, OTP_LENGTH - 1)]?.focus();
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");

    if (code.length !== OTP_LENGTH) {
      setError("Please enter the complete 6-digit verification code.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await verifyEmailOtp(code);
      setVerifiedProfile(res.user);
    } catch (err) {
      const msg = err.message || "Verification failed. Please try again.";
      setError(msg);
      const match = msg.match(/(\d+)\s+attempt\(s\)\s+remaining/i);
      if (match) {
        setAttemptsRemaining(Number(match[1]));
      } else if (msg.toLowerCase().includes("maximum")) {
        setAttemptsRemaining(0);
      }
      if (msg.toLowerCase().includes("expired")) {
        setExpiresIn(0);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || resending) return;
    setError("");
    setInfo("");
    setResending(true);
    try {
      const res = await resendEmailOtp();
      setDigits(Array(OTP_LENGTH).fill(""));
      setExpiresIn(res.expires_in_seconds ?? 300);
      setCooldown(res.cooldown_seconds ?? 60);
      setAttemptsRemaining(5);
      setInfo("A fresh 6-digit verification code has been sent to your email.");
      inputRefs.current[0]?.focus();
    } catch (err) {
      if (err.retryAfter) {
        setCooldown(err.retryAfter);
      }
      setError(err.message || "Unable to resend verification code.");
    } finally {
      setResending(false);
    }
  };

  const handleContinueDashboard = async () => {
    setSubmitting(true);
    try {
      await completeEmailVerification(verifiedProfile?.uid ? verifiedProfile : null);
      navigate("/dashboard", { replace: true });
    } catch {
      navigate("/login", { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSwitchAccount = async () => {
    await clearPendingVerification();
    navigate("/login", { replace: true });
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-50">
        <Loader2 className="w-7 h-7 animate-spin text-teal-700" />
      </div>
    );
  }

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
            {verifiedProfile || user?.email_verified ? (
              <motion.div
                key="otp-verified-success"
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
                  className="w-16 h-16 mx-auto rounded-2xl bg-emerald-50 border border-emerald-200 text-teal-700 flex items-center justify-center shadow-sm"
                >
                  <CheckCircle2 className="w-8 h-8 text-teal-700" />
                </motion.div>

                <div className="space-y-1.5">
                  <h1 className="font-display text-2xl font-bold text-stone-900">Email Verified!</h1>
                  <p className="text-sm text-stone-600 leading-relaxed">
                    Your email{" "}
                    {targetEmail && <strong className="text-stone-900">{targetEmail}</strong>} has
                    been confirmed and your SimuLearn profile is now active.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleContinueDashboard}
                  disabled={submitting}
                  className="btn-smooth w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold shadow-sm shadow-teal-200 cursor-pointer"
                >
                  {submitting ? "Opening Dashboard..." : "Continue to Dashboard"}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </motion.div>
            ) : !pendingVerification ? (
              <motion.div
                key="otp-missing-session"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: EASE_OUT }}
                className="text-center space-y-5"
              >
                <div className="w-14 h-14 mx-auto rounded-2xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center">
                  <ShieldCheck className="w-7 h-7" />
                </div>
                <div className="space-y-1.5">
                  <h1 className="font-display text-2xl font-bold text-stone-900">
                    Verification Session Needed
                  </h1>
                  <p className="text-sm text-stone-500">
                    Please sign up or log in with your email and password to receive a 6-digit
                    verification code.
                  </p>
                </div>
                <div className="flex flex-col gap-2.5">
                  <Link
                    to="/login"
                    className="btn-smooth w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold shadow-sm shadow-teal-200"
                  >
                    Go to Login
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    to="/signup"
                    className="btn-smooth w-full flex items-center justify-center py-2.5 px-4 rounded-xl border border-stone-200 hover:bg-stone-50 text-stone-700 text-sm font-semibold"
                  >
                    Create Student Account
                  </Link>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="otp-entry-form"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.24, ease: EASE_OUT }}
              >
                <div className="text-center mb-6">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-teal-700 text-white flex items-center justify-center mb-3 shadow-md shadow-teal-200">
                    <MailCheck className="w-6 h-6" />
                  </div>
                  <h1 className="font-display text-2xl font-bold text-stone-900">
                    Verify your email
                  </h1>
                  <p className="text-sm text-stone-500 mt-1.5 leading-relaxed">
                    Enter the 6-digit verification code sent to{" "}
                    <span className="font-semibold text-stone-800">{targetEmail}</span>
                  </p>
                </div>

                <AnimatePresence>
                  {error && (
                    <motion.div
                      {...ALERT_FADE}
                      className="mb-4 px-3.5 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm space-y-2"
                    >
                      <div className="flex items-start gap-2.5">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{error}</span>
                      </div>
                      {(expiresIn === 0 || attemptsRemaining === 0 || pendingVerification?.sendError) && (
                        <div className="pl-6">
                          <button
                            type="button"
                            onClick={handleResend}
                            disabled={cooldown > 0 || resending}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-800 hover:text-teal-900 underline disabled:text-stone-400 disabled:no-underline cursor-pointer"
                          >
                            <RefreshCw className={`w-3 h-3 ${resending ? "animate-spin" : ""}`} />
                            {resending
                              ? "Retrying..."
                              : cooldown > 0
                                ? `Retry available in ${cooldown}s`
                                : "Retry Sending OTP"}
                          </button>
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>

                <AnimatePresence>
                  {info && (
                    <motion.div
                      {...ALERT_FADE}
                      className="mb-4 flex items-start gap-2.5 px-3.5 py-3 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 text-xs sm:text-sm"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-teal-700" />
                      <span>{info}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                <form onSubmit={handleVerify} className="stagger space-y-5">
                  <div>
                    <div className="flex justify-center gap-2 sm:gap-2.5" onPaste={handlePaste}>
                      {digits.map((digit, index) => (
                        <input
                          key={index}
                          ref={(el) => {
                            inputRefs.current[index] = el;
                          }}
                          type="text"
                          inputMode="numeric"
                          autoComplete={index === 0 ? "one-time-code" : "off"}
                          maxLength={OTP_LENGTH}
                          value={digit}
                          onChange={(e) => handleDigitChange(index, e.target.value)}
                          onKeyDown={(e) => handleKeyDown(index, e)}
                          aria-label={`Verification digit ${index + 1}`}
                          className="w-11 h-12 sm:w-12 sm:h-13 text-center text-lg font-display font-bold rounded-xl border border-stone-200 bg-stone-50/70 text-stone-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 transition-all duration-150"
                        />
                      ))}
                    </div>

                    <div className="mt-3 flex items-center justify-between text-xs text-stone-500 px-1">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-teal-700" />
                        {expiresIn > 0 ? (
                          <>
                            Expires in{" "}
                            <strong className="text-stone-800 font-semibold">
                              {formatCountdown(expiresIn)}
                            </strong>
                          </>
                        ) : (
                          <span className="text-rose-600 font-medium">Code expired</span>
                        )}
                      </span>
                      <span className={attemptsRemaining <= 2 ? "text-amber-700 font-medium" : ""}>
                        {attemptsRemaining} attempt{attemptsRemaining === 1 ? "" : "s"} left
                      </span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || code.length !== OTP_LENGTH || expiresIn === 0 || attemptsRemaining === 0}
                    className="btn-smooth w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-55 text-white text-sm font-semibold shadow-sm shadow-teal-200 cursor-pointer"
                  >
                    {submitting ? "Verifying..." : "Verify & Activate Account"}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>

                <div className="mt-5 pt-4 border-t border-stone-100 flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={handleResend}
                    disabled={cooldown > 0 || resending}
                    className="inline-flex items-center gap-1.5 font-semibold text-teal-700 hover:text-teal-800 disabled:text-stone-400 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${resending ? "animate-spin" : ""}`} />
                    {resending
                      ? "Sending..."
                      : cooldown > 0
                        ? `Resend OTP in ${cooldown}s`
                        : "Resend OTP"}
                  </button>

                  <button
                    type="button"
                    onClick={handleSwitchAccount}
                    className="font-medium text-stone-500 hover:text-stone-800 transition-colors cursor-pointer"
                  >
                    Use another account
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>
    </div>
  );
}
