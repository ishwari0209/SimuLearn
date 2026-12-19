import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  CheckCircle2,
  Clapperboard,
  Clock,
  FileText,
  Globe,
  Layers,
  Loader2,
  PlayCircle,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { videoApi } from "../../lib/api";
import { ALERT_FADE, COLLAPSE_PANEL, EASE_OUT } from "../../lib/motion";

const DIFFICULTIES = [
  { id: "beginner", label: "Beginner" },
  { id: "intermediate", label: "Intermediate" },
  { id: "advanced", label: "Advanced" },
];

const DURATIONS = [
  { id: "short", label: "Short", hint: "1–2 min" },
  { id: "medium", label: "Medium", hint: "3–5 min" },
  { id: "long", label: "Detailed", hint: "6–8 min" },
];

const ASPECT_MODES = [
  { id: "landscape", label: "16:9 Landscape" },
  { id: "portrait", label: "9:16 Portrait" },
  { id: "square", label: "1:1 Square" },
];

export const VIDEO_LANGUAGES = [
  { code: "en", label: "English" },
  { code: "hi", label: "Hindi (हिन्दी)" },
  { code: "mr", label: "Marathi (मराठी)" },
  { code: "es", label: "Spanish" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "pt-BR", label: "Portuguese (Brazil)" },
  { code: "ja", label: "Japanese" },
  { code: "ko", label: "Korean" },
  { code: "zh", label: "Chinese" },
  { code: "ar", label: "Arabic" },
  { code: "it", label: "Italian" },
  { code: "nl", label: "Dutch" },
  { code: "tr", label: "Turkish" },
  { code: "pl", label: "Polish" },
  { code: "vi", label: "Vietnamese" },
  { code: "id", label: "Indonesian" },
];

const STARTER_TOPICS = [
  "How HTTP caching headers decide what a browser keeps",
  "Binary Search and O(log n) time complexity with visual trace",
  "Derivatives and the Chain Rule explained intuitively",
  "How Photosynthesis converts light energy into ATP",
];

function formatDurationMs(ms) {
  if (!ms || ms <= 0) return "";
  const totalSec = Math.round(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function formatDate(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    });
  } catch {
    return "";
  }
}

function StatusBadge({ status }) {
  if (status === "ready") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <CheckCircle2 className="w-3 h-3" />
        Ready
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
        <AlertCircle className="w-3 h-3" />
        Failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-teal-50 text-teal-800 border border-teal-200">
      <Loader2 className="w-3 h-3 animate-spin" />
      Generating
    </span>
  );
}

export function ExplainerVideoView({ prefill }) {
  const prefillAppliedRef = useRef(false);

  const [form, setForm] = useState({
    topic: "",
    difficulty: "beginner",
    language: "en",
    duration: "medium",
    aspect_mode: "landscape",
    notes: "",
  });

  const [videos, setVideos] = useState([]);
  const [activeVideo, setActiveVideo] = useState(null);
  const [transcript, setTranscript] = useState([]);
  const [showTranscript, setShowTranscript] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (prefillAppliedRef.current) return;
    if (prefill?.topic || prefill?.level || prefill?.lang) {
      prefillAppliedRef.current = true;
      setForm((prev) => ({
        ...prev,
        topic: prefill.topic || prev.topic,
        difficulty: ["beginner", "intermediate", "advanced"].includes(prefill.level || "")
          ? prefill.level
          : prev.difficulty,
        language: prefill.lang || prev.language,
      }));
    }
  }, [prefill]);

  const loadVideos = useCallback(async () => {
    const list = await videoApi.list();
    setVideos(list);
    return list;
  }, []);

  useEffect(() => {
    let active = true;
    loadVideos()
      .then((list) => {
        if (!active) return;
        if (list.length > 0 && !prefill?.topic) {
          setActiveVideo((prev) => prev || list[0]);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, [loadVideos, prefill?.topic]);

  const syncSingleVideo = useCallback(async (videoId) => {
    const updated = await videoApi.get(videoId);
    setActiveVideo((prev) => (prev?.id === updated.id ? updated : prev));
    setVideos((prev) => {
      const exists = prev.some((v) => v.id === updated.id);
      if (!exists) return [updated, ...prev];
      return prev.map((v) => (v.id === updated.id ? updated : v));
    });
    return updated;
  }, []);

  useEffect(() => {
    if (!activeVideo || activeVideo.status !== "generating") return undefined;

    let cancelled = false;
    const interval = setInterval(async () => {
      if (cancelled) return;
      try {
        await syncSingleVideo(activeVideo.id);
      } catch (err) {
        if (!cancelled) {
          setError(err.response?.data?.detail || "Unable to refresh explainer generation status.");
        }
      }
    }, 3500);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [activeVideo?.id, activeVideo?.status, syncSingleVideo]);

  useEffect(() => {
    setTranscript([]);
    setShowTranscript(false);
    if (!activeVideo || activeVideo.status !== "ready") return undefined;

    let active = true;
    videoApi
      .getTranscript(activeVideo.id)
      .then((res) => {
        if (active) setTranscript(res?.entries || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeVideo?.id, activeVideo?.status]);

  const handleGenerate = async (e) => {
    e.preventDefault();
    setError("");

    if (form.topic.trim().length < 3) {
      setError("Please enter an educational topic (at least 3 characters).");
      return;
    }

    setSubmitting(true);
    try {
      const created = await videoApi.generate({
        topic: form.topic.trim(),
        video_type: "animated",
        difficulty: form.difficulty,
        language: form.language,
        duration: form.duration,
        aspect_mode: form.aspect_mode,
        notes: form.notes.trim() || null,
      });
      setVideos((prev) => [created, ...prev]);
      setActiveVideo(created);
    } catch (err) {
      setError(err.response?.data?.detail || "Could not start explainer video generation.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualRefresh = async () => {
    if (!activeVideo || refreshing) return;
    setError("");
    setRefreshing(true);
    try {
      await syncSingleVideo(activeVideo.id);
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to check video status.");
    } finally {
      setRefreshing(false);
    }
  };

  const handleDeleteVideo = async (e, videoId) => {
    e.stopPropagation();
    try {
      await videoApi.delete(videoId);
      setVideos((prev) => prev.filter((v) => v.id !== videoId));
      if (activeVideo?.id === videoId) {
        setActiveVideo(null);
      }
    } catch {
      setError("Could not delete video entry.");
    }
  };

  const languageLabel = useMemo(() => {
    if (!activeVideo) return "English";
    const found = VIDEO_LANGUAGES.find(
      (l) => l.code.toLowerCase() === String(activeVideo.language).toLowerCase()
    );
    return found ? found.label : activeVideo.language;
  }, [activeVideo]);

  const playerFrameClass =
    activeVideo?.aspect_mode === "portrait"
      ? "mx-auto w-full max-w-md aspect-[9/16]"
      : activeVideo?.aspect_mode === "square"
        ? "mx-auto w-full max-w-2xl aspect-square"
        : "w-full aspect-video";

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start w-full">
      {/* Main Creation + Embedded Playback Area */}
      <div className="xl:col-span-8 2xl:col-span-9 space-y-6 min-w-0">
        <form
          onSubmit={handleGenerate}
          className="bg-white rounded-2xl border border-stone-200/90 p-5 sm:p-6 shadow-sm space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-100">
            <div>
              <h2 className="font-display font-bold text-lg text-stone-900">
                AI Explainer Video Generator
              </h2>
              <p className="text-xs text-stone-500">
                Create narrated animated lessons with visual slides, diagrams, and code walkthroughs directly inside SimuLearn.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-xs font-semibold">
              <Clapperboard className="w-3.5 h-3.5" />
              SimuLearn Explainer
            </span>
          </div>

          <div>
            <label htmlFor="explainer-topic" className="block text-xs font-semibold text-stone-700 mb-1.5">
              Educational Topic or Concept
            </label>
            <textarea
              id="explainer-topic"
              rows={2}
              required
              value={form.topic}
              onChange={(e) => setForm({ ...form, topic: e.target.value })}
              placeholder="e.g., Explain how neural network backpropagation updates weights step by step"
              className="w-full px-4 py-3 rounded-xl border border-stone-200 bg-stone-50/40 focus:bg-white text-sm text-stone-900 focus:outline-none focus:ring-2 focus:ring-teal-600/25 focus:border-teal-600 resize-none transition-colors"
            />
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {STARTER_TOPICS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setForm({ ...form, topic: sample })}
                  className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-stone-100 hover:bg-teal-50 text-stone-600 hover:text-teal-800 border border-transparent hover:border-teal-200 transition-colors cursor-pointer"
                >
                  + {sample}
                </button>
              ))}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                Difficulty Level
              </label>
              <div className="flex gap-1 p-1 rounded-xl border border-stone-200 bg-stone-50">
                {DIFFICULTIES.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setForm({ ...form, difficulty: d.id })}
                    className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold transition-all duration-200 cursor-pointer ${
                      form.difficulty === d.id
                        ? "bg-teal-700 text-white shadow-xs"
                        : "text-stone-600 hover:text-stone-900 hover:bg-white"
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                Target Duration
              </label>
              <div className="flex gap-1 p-1 rounded-xl border border-stone-200 bg-stone-50">
                {DURATIONS.map((dur) => (
                  <button
                    key={dur.id}
                    type="button"
                    onClick={() => setForm({ ...form, duration: dur.id })}
                    title={dur.hint}
                    className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold transition-all duration-200 cursor-pointer ${
                      form.duration === dur.id
                        ? "bg-teal-700 text-white shadow-xs"
                        : "text-stone-600 hover:text-stone-900 hover:bg-white"
                    }`}
                  >
                    {dur.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="explainer-language" className="block text-xs font-semibold text-stone-700 mb-1.5">
                Narration Language
              </label>
              <div className="relative">
                <Globe className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  id="explainer-language"
                  value={form.language}
                  onChange={(e) => setForm({ ...form, language: e.target.value })}
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-200 bg-white text-xs sm:text-sm text-stone-800 focus:outline-none focus:ring-2 focus:ring-teal-600/25 focus:border-teal-600"
                >
                  {VIDEO_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="explainer-aspect" className="block text-xs font-semibold text-stone-700 mb-1.5">
                Aspect Ratio
              </label>
              <div className="relative">
                <Layers className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  id="explainer-aspect"
                  value={form.aspect_mode}
                  onChange={(e) => setForm({ ...form, aspect_mode: e.target.value })}
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-200 bg-white text-xs sm:text-sm text-stone-800 focus:outline-none focus:ring-2 focus:ring-teal-600/25 focus:border-teal-600"
                >
                  {ASPECT_MODES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="explainer-notes" className="block text-xs font-semibold text-stone-700 mb-1.5">
              Optional Focus Notes
            </label>
            <input
              id="explainer-notes"
              type="text"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="e.g., Include a Python code snippet and compare edge cases"
              className="w-full px-4 py-2 rounded-xl border border-stone-200 text-xs sm:text-sm text-stone-800 focus:outline-none focus:ring-2 focus:ring-teal-600/25 focus:border-teal-600"
            />
          </div>

          <AnimatePresence>
            {error && (
              <motion.div
                {...ALERT_FADE}
                className="flex items-start gap-2.5 px-3.5 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="btn-smooth inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-55 text-white text-sm font-semibold shadow-sm shadow-teal-200 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Starting Generation...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Generate Explainer Video
                </>
              )}
            </button>
          </div>
        </form>

        {/* Embedded Playback Area */}
        <AnimatePresence mode="wait">
          {activeVideo && (
            <motion.div
              key={`${activeVideo.id}-${activeVideo.status}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24, ease: EASE_OUT }}
              className="bg-white rounded-2xl border border-stone-200/90 p-5 sm:p-6 shadow-sm space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={activeVideo.status} />
                    <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-700 capitalize">
                      {activeVideo.difficulty}
                    </span>
                    <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-700">
                      {languageLabel}
                    </span>
                    {activeVideo.duration_ms > 0 && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500">
                        <Clock className="w-3 h-3 text-teal-700" />
                        {formatDurationMs(activeVideo.duration_ms)}
                      </span>
                    )}
                  </div>
                  <h3 className="font-display text-lg font-bold text-stone-900">
                    {activeVideo.title}
                  </h3>
                  {activeVideo.description && (
                    <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                      {activeVideo.description}
                    </p>
                  )}
                </div>

                {activeVideo.status === "generating" && (
                  <button
                    type="button"
                    onClick={handleManualRefresh}
                    disabled={refreshing}
                    className="btn-smooth inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-200 hover:bg-stone-50 text-xs font-semibold text-stone-700 cursor-pointer shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
                    Refresh Status
                  </button>
                )}
              </div>

              {activeVideo.status === "generating" ? (
                <div className="rounded-2xl border border-teal-100 bg-teal-50/60 p-8 text-center space-y-3">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-teal-700 text-white flex items-center justify-center shadow-sm">
                    <Loader2 className="w-6 h-6 animate-spin" />
                  </div>
                  <div className="space-y-1">
                    <p className="font-display font-bold text-base text-stone-900">
                      Generating your narrated SimuLearn explainer...
                    </p>
                    <p className="text-xs text-stone-600 max-w-md mx-auto">
                      Synthesizing animated slides, diagrams, and narration in{" "}
                      <strong>{languageLabel}</strong>. Status updates automatically when ready.
                    </p>
                  </div>
                  <div className="max-w-xs mx-auto h-1.5 rounded-full bg-teal-100 overflow-hidden">
                    <motion.div
                      className="h-full w-1/2 rounded-full bg-teal-700"
                      animate={{ x: ["-100%", "200%"] }}
                      transition={{ repeat: Infinity, duration: 1.5, ease: "easeInOut" }}
                    />
                  </div>
                </div>
              ) : activeVideo.status === "failed" ? (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center space-y-2">
                  <AlertCircle className="w-7 h-7 text-rose-600 mx-auto" />
                  <p className="text-sm font-semibold text-rose-800">Video generation failed</p>
                  <p className="text-xs text-rose-700">
                    {activeVideo.error_message ||
                      "An error occurred generating this explainer video. Please try again."}
                  </p>
                </div>
              ) : activeVideo.embed_url ? (
                <div
                  className={`${playerFrameClass} rounded-2xl overflow-hidden border border-stone-200 bg-stone-950 shadow-inner`}
                >
                  <iframe
                    src={activeVideo.embed_url}
                    title={activeVideo.title}
                    className="w-full h-full border-0"
                    allow="autoplay; fullscreen"
                    allowFullScreen
                  />
                </div>
              ) : activeVideo.video_url ? (
                <div
                  className={`${playerFrameClass} rounded-2xl overflow-hidden border border-stone-200 bg-black`}
                >
                  <video src={activeVideo.video_url} controls className="w-full h-full" />
                </div>
              ) : (
                <div className="rounded-2xl border border-stone-200 bg-stone-50 p-6 text-center text-sm text-stone-600">
                  Embedded playback URL is unavailable for this item. Please try refreshing status.
                </div>
              )}

              {activeVideo.status === "ready" && transcript.length > 0 && (
                <div className="border-t border-stone-100 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowTranscript((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    {showTranscript ? "Hide Narration Transcript" : "Show Narration Transcript"}
                  </button>
                  <AnimatePresence initial={false}>
                    {showTranscript && (
                      <motion.div
                        {...COLLAPSE_PANEL}
                        className="mt-3 max-h-60 overflow-y-auto space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-4 text-xs text-stone-700"
                      >
                        {transcript.map((entry, idx) => (
                          <p key={idx} className="leading-relaxed">
                            {entry.text || entry.content || JSON.stringify(entry)}
                          </p>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Video History Sidebar */}
      <aside className="xl:col-span-4 2xl:col-span-3 bg-white rounded-2xl border border-stone-200/90 p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-base text-stone-900 flex items-center gap-2">
            <PlayCircle className="w-4 h-4 text-teal-700" />
            Explainer Library
          </h3>
          <span className="text-[11px] font-medium text-stone-400">{videos.length} saved</span>
        </div>

        {loadingHistory ? (
          <div className="space-y-2.5">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-xl border border-stone-100 bg-stone-50/70 space-y-2 animate-pulse"
              >
                <div className="h-3 w-16 bg-stone-200 rounded" />
                <div className="h-4 w-4/5 bg-stone-200 rounded" />
                <div className="h-3 w-1/2 bg-stone-100 rounded" />
              </div>
            ))}
          </div>
        ) : videos.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50/60 p-6 text-center space-y-1.5">
            <Clapperboard className="w-7 h-7 text-teal-700 mx-auto opacity-80" />
            <p className="text-xs font-semibold text-stone-700">No explainer videos yet</p>
            <p className="text-[11px] text-stone-500">
              Generate an explainer on the left to watch and save it here.
            </p>
          </div>
        ) : (
          <div className="space-y-2 max-h-[640px] overflow-y-auto pr-0.5">
            <AnimatePresence initial={false}>
              {videos.map((vid) => {
                const isActive = activeVideo?.id === vid.id;
                return (
                  <motion.div
                    key={vid.id}
                    layout="position"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2, ease: EASE_OUT }}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setError("");
                      setActiveVideo(vid);
                    }}
                    onKeyDown={(e) => e.key === "Enter" && setActiveVideo(vid)}
                    className={`group p-3.5 rounded-xl border transition-all duration-200 cursor-pointer ${
                      isActive
                        ? "bg-teal-50/80 border-teal-300 shadow-xs"
                        : "bg-stone-50/60 border-stone-200/80 hover:border-teal-200 hover:bg-teal-50/30"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <StatusBadge status={vid.status} />
                      <button
                        type="button"
                        onClick={(e) => handleDeleteVideo(e, vid.id)}
                        aria-label="Delete explainer video"
                        className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-all"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="mt-2 text-xs font-semibold text-stone-900 line-clamp-2">
                      {vid.title || vid.topic}
                    </p>
                    <p className="mt-1 text-[11px] text-stone-500 capitalize">
                      {vid.difficulty} · {vid.language}
                      {vid.created_at ? ` · ${formatDate(vid.created_at)}` : ""}
                    </p>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </aside>
    </div>
  );
}
