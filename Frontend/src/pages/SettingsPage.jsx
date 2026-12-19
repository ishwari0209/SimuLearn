import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Save, Shield, UserCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { authApi } from "../lib/api";
import { ALERT_FADE, EASE_OUT } from "../lib/motion";

const TUTOR_STYLES = [
  "Step-by-step explanations",
  "Visual analogies",
  "Concise exam prep",
  "Socratic guided practice",
];

export function SettingsPage() {
  const { user, setUser } = useAuth();

  const [form, setForm] = useState({
    full_name: user?.full_name || "",
    grade_or_major: user?.grade_or_major || "",
    learning_goal: user?.learning_goal || "",
    preferred_style: user?.preferred_style || TUTOR_STYLES[0],
  });
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState({ type: "", text: "" });

  const handleSave = async (e) => {
    e.preventDefault();
    setStatus({ type: "", text: "" });

    if (form.full_name.trim().length < 2) {
      setStatus({ type: "error", text: "Full name must be at least 2 characters." });
      return;
    }

    setSaving(true);
    try {
      const updated = await authApi.updateProfile({
        full_name: form.full_name.trim(),
        grade_or_major: form.grade_or_major.trim(),
        learning_goal: form.learning_goal.trim(),
        preferred_style: form.preferred_style,
      });
      setUser(updated);
      setStatus({ type: "success", text: "Profile and AI tutor preferences updated!" });
    } catch (err) {
      setStatus({
        type: "error",
        text: err.response?.data?.detail || "Could not update settings.",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="max-w-3xl space-y-6"
    >
      <div>
        <h1 className="font-display text-2xl font-bold text-stone-900">Profile & Settings</h1>
        <p className="text-sm text-stone-500 mt-1">
          Customize your academic profile and how SimuLearn AI formats explanations for you.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl border border-stone-200/80 shadow-sm p-6 sm:p-8 space-y-5"
      >
        <div className="flex items-center gap-3 pb-4 border-b border-stone-100">
          <div className="w-11 h-11 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <p className="font-display font-bold text-stone-900">{user?.full_name}</p>
            <p className="text-xs text-stone-500">{user?.email}</p>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1.5">Full Name</label>
            <input
              type="text"
              required
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/25 focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1.5">Grade Level / Major</label>
            <input
              type="text"
              required
              value={form.grade_or_major}
              onChange={(e) => setForm({ ...form, grade_or_major: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/25 focus:border-teal-600"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-stone-700 mb-1.5">Primary Learning Goal</label>
          <input
            type="text"
            required
            value={form.learning_goal}
            onChange={(e) => setForm({ ...form, learning_goal: e.target.value })}
            className="w-full px-4 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/25 focus:border-teal-600"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-stone-700 mb-2">
            Preferred AI Explanation Style
          </label>
          <div className="grid sm:grid-cols-2 gap-2.5">
            {TUTOR_STYLES.map((style) => {
              const selected = form.preferred_style === style;
              return (
                <motion.button
                  key={style}
                  type="button"
                  whileTap={{ scale: 0.985 }}
                  transition={{ duration: 0.16, ease: EASE_OUT }}
                  onClick={() => setForm({ ...form, preferred_style: style })}
                  className={`text-left px-4 py-3 rounded-xl border text-xs sm:text-sm font-medium transition-all duration-200 cursor-pointer ${
                    selected
                      ? "bg-teal-50 border-teal-600 text-teal-900 shadow-xs"
                      : "bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100 hover:border-stone-300"
                  }`}
                >
                  {style}
                </motion.button>
              );
            })}
          </div>
        </div>

        <AnimatePresence>
          {status.text && (
            <motion.div
              {...ALERT_FADE}
              className={`flex items-center gap-2 text-xs sm:text-sm px-4 py-3 rounded-xl border ${
                status.type === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-rose-50 border-rose-200 text-rose-700"
              }`}
            >
              {status.type === "success" && <CheckCircle2 className="w-4 h-4 shrink-0" />}
              {status.text}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="btn-smooth inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </form>

      <div className="card-interactive bg-white rounded-2xl border border-stone-200/80 p-6 flex items-start gap-3.5">
        <div className="w-9 h-9 rounded-xl bg-stone-100 text-stone-600 flex items-center justify-center shrink-0">
          <Shield className="w-4 h-4" />
        </div>
        <div className="text-xs sm:text-sm text-stone-600 space-y-1">
          <p className="font-semibold text-stone-900">Account Sign-In</p>
          <p>
            Signed in with{" "}
            <strong className="text-stone-800">
              {user?.auth_provider === "google" ? "Google" : "Email & Password"}
            </strong>{" "}
            ({user?.email}).
          </p>
        </div>
      </div>
    </motion.div>
  );
}
