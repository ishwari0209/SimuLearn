import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Clapperboard, GraduationCap, Video } from "lucide-react";
import { ExplainerVideoView } from "../components/video/ExplainerVideoView";
import { VirtualTeacherView } from "../components/video/VirtualTeacherView";
import { EASE_OUT } from "../lib/motion";

const FEATURE_CARDS = [
  {
    id: "explainer",
    title: "AI Explainer Video",
    subtitle: "Animated Narrated Lessons",
    description:
      "Turn any topic into a structured animated explainer with narrated slides, diagrams, and embedded SimuLearn playback.",
    icon: Clapperboard,
  },
  {
    id: "teacher",
    title: "AI Virtual Teacher",
    subtitle: "Interactive Live Classroom",
    description:
      "Learn with an AI classroom teacher that explains diagrams and examples, pauses when you interrupt by voice or text, answers doubts, and resumes.",
    icon: GraduationCap,
  },
];

export function CreateVideoPage() {
  const [searchParams] = useSearchParams();
  const [activeFeature, setActiveFeature] = useState("explainer");

  useEffect(() => {
    const mode = searchParams.get("mode");
    if (mode === "teacher" || mode === "explainer") {
      setActiveFeature(mode);
    }
  }, [searchParams]);

  const prefill = {
    topic: searchParams.get("topic") || "",
    level: searchParams.get("level") || "",
    lang: searchParams.get("lang") || "",
  };

  return (
    <div className="w-full space-y-6">
      {/* Full-Width Header */}
      <div className="rounded-3xl bg-gradient-to-br from-teal-700 via-teal-800 to-teal-900 text-white p-6 sm:p-7 shadow-lg shadow-teal-200/50 relative overflow-hidden">
        <div className="absolute -right-10 -top-10 w-56 h-56 rounded-full bg-white/10 blur-2xl pointer-events-none" />
        <div className="relative space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-xs font-semibold">
            <Video className="w-3.5 h-3.5" />
            SimuLearn Video Workspace
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
            Create Educational Videos &amp; Live Lessons
          </h1>
          <p className="text-teal-100 text-xs sm:text-sm max-w-3xl leading-relaxed">
            Choose between narrated AI Explainer Videos or a live interactive AI Virtual Teacher classroom tailored to your difficulty, duration, and language.
          </p>
        </div>
      </div>

      {/* Two Independent Feature Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full">
        {FEATURE_CARDS.map((card) => {
          const Icon = card.icon;
          const selected = activeFeature === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setActiveFeature(card.id)}
              className={`card-interactive text-left p-5 rounded-2xl border transition-all duration-200 cursor-pointer ${
                selected
                  ? "bg-white border-teal-600 ring-2 ring-teal-600/15 shadow-md"
                  : "bg-white/90 border-stone-200 hover:border-teal-300 shadow-sm"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                      selected
                        ? "bg-teal-700 text-white shadow-sm"
                        : "bg-teal-50 text-teal-700 border border-teal-100"
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
                      {card.subtitle}
                    </p>
                    <h2 className="font-display text-lg font-bold text-stone-900">{card.title}</h2>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                    selected
                      ? "bg-teal-700 text-white"
                      : "bg-stone-100 text-stone-600"
                  }`}
                >
                  {selected ? "Active" : "Select"}
                </span>
              </div>
              <p className="mt-3 text-xs sm:text-sm text-stone-600 leading-relaxed">
                {card.description}
              </p>
            </button>
          );
        })}
      </div>

      {/* Active Feature Workspace */}
      <AnimatePresence mode="wait">
        {activeFeature === "explainer" ? (
          <motion.div
            key="feature-explainer"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: EASE_OUT }}
          >
            <ExplainerVideoView prefill={prefill} />
          </motion.div>
        ) : (
          <motion.div
            key="feature-teacher"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: EASE_OUT }}
          >
            <VirtualTeacherView prefill={prefill} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
