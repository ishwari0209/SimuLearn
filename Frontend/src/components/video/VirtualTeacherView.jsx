import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  CornerDownRight,
  Globe,
  GraduationCap,
  GripHorizontal,
  Hand,
  History,
  Loader2,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  UserCheck,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Room } from "livekit-client";
import { teacherApi } from "../../lib/api";
import {
  AVATAR_STATUS_LABELS,
  classifyAvatarFailure,
  connectAvatarStream,
} from "../../lib/teacherAvatarManager";
import {
  PIP_CORNERS,
  cyclePipCorner,
  inferSpeakerGender,
  resolveSpeechLocale,
  selectMatchingSpeechVoice,
  splitTeachingSentences,
} from "../../lib/teachingBoardSync";
import { ALERT_FADE, EASE_OUT } from "../../lib/motion";
import { DynamicTeachingBoard } from "./DynamicTeachingBoard";
import { VIDEO_LANGUAGES } from "./ExplainerVideoView";

const DIFFICULTIES = [
  { id: "beginner", label: "Beginner" },
  { id: "intermediate", label: "Intermediate" },
  { id: "advanced", label: "Advanced" },
];

const DURATIONS = [
  { id: "short", label: "Short", hint: "3 parts" },
  { id: "medium", label: "Medium", hint: "5 parts" },
  { id: "long", label: "Deep Dive", hint: "7 parts" },
];

const DEFAULT_AVATARS = [
  {
    avatar_id: "e0e84faea390465896db75a83be45085",
    name: "Annie",
    gender: "female",
    role: "Female · Clear & Structured Mentor",
    accent: "from-teal-700 to-teal-900",
    initials: "AN",
    default_voice: "de5574fc-009e-4a01-a881-9919ef8f5a0c",
  },
  {
    avatar_id: "d088cabc97cf4c7aaeb3f2e8a23df4bb",
    name: "Marieke",
    gender: "female",
    role: "Female · Visual & Conceptual Coach",
    accent: "from-emerald-700 to-teal-800",
    initials: "MA",
    default_voice: "",
  },
  {
    avatar_id: "05f88a5681a14c868d26c4acebc72423",
    name: "Sawyer",
    gender: "male",
    role: "Male · Practical Coding Instructor",
    accent: "from-cyan-700 to-teal-900",
    initials: "SA",
    default_voice: "",
  },
];

const STARTER_TOPICS = [
  "Recursion and Call Stack Visualization",
  "How Gradient Descent Optimizes Neural Networks",
  "ACID Transactions & Indexing in Databases",
  "Quantum Superposition & Measurement Intuition",
];

function formatDate(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

export function VirtualTeacherView({ prefill }) {
  const prefillAppliedRef = useRef(false);

  const [form, setForm] = useState({
    topic: "",
    instructions: "",
    difficulty: "beginner",
    language: "en",
    duration: "medium",
    avatar_id: DEFAULT_AVATARS[0].avatar_id,
    avatar_name: DEFAULT_AVATARS[0].name,
    avatar_gender: DEFAULT_AVATARS[0].gender,
    avatar_voice_id: DEFAULT_AVATARS[0].default_voice || "",
    avatar_preview_image: "",
    avatar_preview_video: "",
  });

  const [avatarConfig, setAvatarConfig] = useState({
    configured: false,
    streaming_configured: false,
    video_render_configured: false,
    credits_exhausted: false,
    streaming_notice: "",
    avatars: [],
  });
  const [renderingVideo, setRenderingVideo] = useState(false);
  const [renderFallbackNote, setRenderFallbackNote] = useState("");
  const [sessions, setSessions] = useState([]);
  const [activeSession, setActiveSession] = useState(null);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [creatingLesson, setCreatingLesson] = useState(false);
  const [error, setError] = useState("");

  // Classroom playback & interruption state
  const [segmentIndex, setSegmentIndex] = useState(0);
  const [sentenceIndex, setSentenceIndex] = useState(0);
  const [playbackState, setPlaybackState] = useState("idle"); // idle | teaching | paused | listening | thinking | answering
  const [liveSubtitle, setLiveSubtitle] = useState("");
  const [muted, setMuted] = useState(false);

  // Q&A + voice interruption state + Picture-in-Picture smartboard controls
  const [questionText, setQuestionText] = useState("");
  const [listeningMic, setListeningMic] = useState(false);
  const [qaOverlay, setQaOverlay] = useState(null);
  const [previewFullBoard, setPreviewFullBoard] = useState(false);
  const [showSetupForm, setShowSetupForm] = useState(true);
  const [showQaThread, setShowQaThread] = useState(false);
  const [pipCorner, setPipCorner] = useState("bottom-right");
  const [pipMinimized, setPipMinimized] = useState(false);
  const [pipDragKey, setPipDragKey] = useState(0);
  const boardCanvasRef = useRef(null);

  // Live Avatar stream state & automatic Classroom Voice + Board fallback refs
  const [avatarStreamState, setAvatarStreamState] = useState("fallback"); // fallback | connecting | live
  const [creditsExhausted, setCreditsExhausted] = useState(false);
  const avatarStreamModeRef = useRef("fallback");
  const avatarHandleRef = useRef(null);
  const creditsExhaustedRef = useRef(false);
  const authFailedRef = useRef(false);
  const videoRef = useRef(null);
  const audioRef = useRef(null);
  const remoteVideoTrackRef = useRef(null);
  const remoteAudioTrackRef = useRef(null);
  const remoteMediaStreamRef = useRef(null);

  // Refs for clean async playback & interruption control
  const playbackRunIdRef = useRef(0);
  const resumeCursorRef = useRef({ segmentIndex: 0, sentenceIndex: 0 });
  const recognitionRef = useRef(null);
  const activeSessionRef = useRef(null);
  activeSessionRef.current = activeSession;

  const speechSupported =
    typeof window !== "undefined" && "speechSynthesis" in window;
  const sttSupported =
    typeof window !== "undefined" &&
    ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);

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

  const activateFallback = useCallback(async ({ reason } = {}) => {
    if (reason === "insufficient_credits") {
      creditsExhaustedRef.current = true;
      setCreditsExhausted(true);
    } else if (reason === "auth_failed") {
      authFailedRef.current = true;
    }
    const handle = avatarHandleRef.current;
    avatarHandleRef.current = null;
    avatarStreamModeRef.current = "fallback";
    setAvatarStreamState("fallback");
    if (handle?.cleanup) {
      await handle.cleanup().catch(() => {});
    }
    try {
      remoteVideoTrackRef.current?.detach?.();
    } catch {}
    try {
      remoteAudioTrackRef.current?.detach?.();
    } catch {}
    remoteVideoTrackRef.current = null;
    remoteAudioTrackRef.current = null;
    remoteMediaStreamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (audioRef.current) {
      audioRef.current.srcObject = null;
    }
  }, []);

  const stopSpeech = useCallback(() => {
    playbackRunIdRef.current += 1;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    const handle = avatarHandleRef.current;
    if (handle?.sendInterrupt) {
      handle.sendInterrupt().catch(() => {});
    } else if (handle?.sessionId) {
      teacherApi.interruptAvatar({ session_id: handle.sessionId }).catch(() => {});
    }
  }, []);

  const disconnectHeyGen = useCallback(async () => {
    await activateFallback();
  }, [activateFallback]);

  useEffect(() => {
    let active = true;
    Promise.all([
      teacherApi.listLessons().catch(() => []),
      teacherApi.getAvatarConfig().catch(() => ({ configured: false, avatars: [] })),
    ])
      .then(([lessonList, avCfg]) => {
        if (!active) return;
        setSessions(lessonList || []);
        const resolvedConfig = avCfg || {
          configured: false,
          streaming_configured: false,
          video_render_configured: false,
          credits_exhausted: false,
          avatars: [],
        };
        setAvatarConfig(resolvedConfig);
        if (resolvedConfig.credits_exhausted) {
          creditsExhaustedRef.current = true;
          setCreditsExhausted(true);
        }
        if ((avCfg?.avatars || []).length > 0) {
          const first = avCfg.avatars[0];
          const gender = inferSpeakerGender(first.gender, first.name);
          setForm((prev) => ({
            ...prev,
            avatar_id: first.avatar_id,
            avatar_name: first.name || prev.avatar_name,
            avatar_gender: gender || prev.avatar_gender,
            avatar_voice_id: first.default_voice || "",
            avatar_preview_image: first.preview_image || "",
            avatar_preview_video: first.preview_video || "",
          }));
        }
        if ((lessonList || []).length > 0 && !prefill?.topic) {
          const firstSession = lessonList[0];
          setActiveSession(firstSession);
          const idx = firstSession.current_segment_index || 0;
          setSegmentIndex(idx);
          resumeCursorRef.current = { segmentIndex: idx, sentenceIndex: 0 };
          setLiveSubtitle(firstSession.segments?.[idx]?.subtitles || "");
        }
      })
      .finally(() => {
        if (active) setLoadingSessions(false);
      });

    return () => {
      active = false;
    };
  }, [prefill?.topic]);

  useEffect(() => {
    return () => {
      stopSpeech();
      disconnectHeyGen();
      try {
        recognitionRef.current?.stop();
      } catch {}
    };
  }, [stopSpeech, disconnectHeyGen]);

  const avatarChoices = useMemo(() => {
    if (avatarConfig?.avatars?.length > 0) {
      return avatarConfig.avatars.map((a, i) => {
        const gender = inferSpeakerGender(a.gender, a.name);
        const voiceBadge = gender === "female" ? "Female Voice" : gender === "male" ? "Male Voice" : "Matched Voice";
        return {
          avatar_id: a.avatar_id,
          name: a.name,
          gender,
          role: a.voice_name ? `${voiceBadge} (${a.voice_name})` : voiceBadge,
          preview_image: a.preview_image || "",
          preview_video: a.preview_video || "",
          default_voice: a.default_voice || "",
          accent: DEFAULT_AVATARS[i % DEFAULT_AVATARS.length].accent,
          initials: (a.name || "AI").slice(0, 2).toUpperCase(),
        };
      });
    }
    return DEFAULT_AVATARS;
  }, [avatarConfig]);

  // Keep live WebRTC tracks reliably bound even across corner re-docking, minimize, or state transitions
  useEffect(() => {
    if (avatarStreamState !== "live") return;
    if (videoRef.current) {
      if (remoteVideoTrackRef.current?.attach) {
        remoteVideoTrackRef.current.attach(videoRef.current);
        videoRef.current.play?.().catch(() => {});
      } else if (remoteMediaStreamRef.current) {
        videoRef.current.srcObject = remoteMediaStreamRef.current;
        videoRef.current.play?.().catch(() => {});
      }
    }
    if (audioRef.current && remoteAudioTrackRef.current?.attach) {
      remoteAudioTrackRef.current.attach(audioRef.current);
      audioRef.current.muted = muted;
      audioRef.current.play?.().catch(() => {});
    }
  }, [activeSession?.id, avatarStreamState, pipCorner, pipDragKey, pipMinimized, muted]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = muted;
    }
  }, [muted]);

  const currentSegments = activeSession?.segments || [];
  const activeSegment = currentSegments[segmentIndex] || null;

  const persistProgress = useCallback((sessionId, idx, statusValue) => {
    teacherApi
      .updateProgress(sessionId, { current_segment_index: idx, status: statusValue })
      .then((updated) => {
        setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      })
      .catch(() => {});
  }, []);

  const connectHeyGen = useCallback(
    async (avatarId, voiceId = null, language = "en") => {
      if (
        !avatarConfig.streaming_configured ||
        creditsExhaustedRef.current ||
        authFailedRef.current ||
        avatarConfig.credits_exhausted
      ) {
        await activateFallback();
        return false;
      }

      if (avatarHandleRef.current?.cleanup) {
        await avatarHandleRef.current.cleanup().catch(() => {});
        avatarHandleRef.current = null;
      }

      const result = await connectAvatarStream({
        avatarConfig,
        creditsExhausted: creditsExhaustedRef.current,
        avatarId,
        voiceId,
        language,
        createSession: (payload) => teacherApi.createAvatarSession(payload),
        startSession: (payload) => teacherApi.startAvatarSession(payload),
        sendIce: (payload) => teacherApi.sendAvatarIce(payload),
        stopSession: (payload) => teacherApi.stopAvatar(payload),
        createPeerConnection:
          typeof RTCPeerConnection !== "undefined"
            ? ({ iceServers }) => new RTCPeerConnection({ iceServers })
            : undefined,
        createLiveKitRoom: async () => new Room(),
        onMediaStream: (stream) => {
          remoteMediaStreamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            videoRef.current.play?.().catch(() => {});
          }
        },
        onTrackSubscribed: (track) => {
          if (track?.kind === "video") {
            remoteVideoTrackRef.current = track;
            if (videoRef.current) {
              track.attach?.(videoRef.current);
              videoRef.current.play?.().catch(() => {});
            }
          } else if (track?.kind === "audio") {
            remoteAudioTrackRef.current = track;
            if (audioRef.current) {
              track.attach?.(audioRef.current);
              audioRef.current.muted = muted;
              audioRef.current.play?.().catch(() => {});
            }
          }
        },
        onTrackUnsubscribed: (track) => {
          if (track?.kind === "video") {
            remoteVideoTrackRef.current = null;
          } else if (track?.kind === "audio") {
            remoteAudioTrackRef.current = null;
          }
        },
        onDataMessage: (evt) => {
          const type = evt?.event_type || evt?.event || "";
          const text = evt?.text || evt?.payload?.text || "";
          if (type === "avatar.transcription" && text) {
            setLiveSubtitle(text);
          }
        },
        onStatusChange: (nextStatus) => {
          avatarStreamModeRef.current = nextStatus;
          setAvatarStreamState(nextStatus);
        },
        onFallback: ({ reason }) => {
          if (reason === "insufficient_credits") {
            creditsExhaustedRef.current = true;
            setCreditsExhausted(true);
          } else if (reason === "auth_failed") {
            authFailedRef.current = true;
          }
          avatarHandleRef.current = null;
          avatarStreamModeRef.current = "fallback";
          setAvatarStreamState("fallback");
          remoteVideoTrackRef.current = null;
          remoteAudioTrackRef.current = null;
          remoteMediaStreamRef.current = null;
          if (videoRef.current) {
            videoRef.current.srcObject = null;
          }
          if (audioRef.current) {
            audioRef.current.srcObject = null;
          }
        },
      });

      if (result.connected) {
        avatarHandleRef.current = result;
        avatarStreamModeRef.current = "live";
        setAvatarStreamState("live");
        return true;
      }

      return false;
    },
    [activateFallback, avatarConfig]
  );

  // Poll HeyGen v3 rendered video when pending/processing
  useEffect(() => {
    if (
      !activeSession?.rendered_video_id ||
      !["pending", "processing"].includes(activeSession.rendered_video_status || "")
    ) {
      return undefined;
    }

    let cancelled = false;
    const timer = setInterval(async () => {
      if (cancelled) return;
      try {
        const updated = await teacherApi.getLessonVideoStatus(activeSession.id);
        if (!cancelled) {
          setActiveSession(updated);
          setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        }
      } catch {}
    }, 4500);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [activeSession?.id, activeSession?.rendered_video_id, activeSession?.rendered_video_status]);

  const handleRenderAvatarVideo = async () => {
    if (!activeSession || renderingVideo) return;
    if (creditsExhaustedRef.current) {
      setRenderFallbackNote("Classroom Voice + Board Active — full audio narration and visual notes ready.");
      return;
    }
    setRenderFallbackNote("");
    setRenderingVideo(true);
    try {
      const updated = await teacherApi.renderLessonVideo(activeSession.id);
      setActiveSession(updated);
      setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    } catch (err) {
      const meta = classifyAvatarFailure(err);
      if (meta.reason === "insufficient_credits") {
        creditsExhaustedRef.current = true;
        setCreditsExhausted(true);
      }
      setRenderFallbackNote("Classroom Voice + Board Active — continuing interactive voice & board mode.");
    } finally {
      setRenderingVideo(false);
    }
  };

  const speakUtterance = useCallback(
    (text, langCode, avatarGender = "", avatarName = "") =>
      new Promise((resolve) => {
        if (!text || muted || !speechSupported) {
          // Timed reading fallback when muted or speechSynthesis unavailable
          const delay = Math.min(4500, Math.max(1400, text.length * 42));
          setTimeout(resolve, delay);
          return;
        }
        try {
          window.speechSynthesis.cancel();
          const locale = resolveSpeechLocale(langCode);
          const utter = new SpeechSynthesisUtterance(text);
          utter.lang = locale;
          utter.rate = 0.98;
          const voices = window.speechSynthesis.getVoices();
          const matchedVoice = selectMatchingSpeechVoice(voices, langCode, avatarGender, avatarName);
          if (matchedVoice) utter.voice = matchedVoice;
          utter.onend = () => resolve();
          utter.onerror = () => resolve();
          window.speechSynthesis.speak(utter);
        } catch {
          resolve();
        }
      }),
    [muted, speechSupported]
  );

  const speakSentenceViaAvatar = useCallback(
    async (text, shouldAbort) => {
      const handle = avatarHandleRef.current;
      if (avatarStreamModeRef.current !== "live" || !handle || muted) {
        return false;
      }
      try {
        if (handle.speakAndWait) {
          return await handle.speakAndWait(text, shouldAbort);
        }
        if (handle.sendSpeakText) {
          const sent = await handle.sendSpeakText(text);
          if (sent) {
            const readMs = Math.min(9000, Math.max(2200, text.length * 60));
            await new Promise((r) => setTimeout(r, readMs));
            return true;
          }
          return false;
        }
        if (handle.transport === "webrtc" && handle.sessionId) {
          await teacherApi.speakAvatar({
            session_id: handle.sessionId,
            text,
            task_type: "repeat",
          });
          const readMs = Math.min(9000, Math.max(2200, text.length * 60));
          await new Promise((r) => setTimeout(r, readMs));
          return true;
        }
        return false;
      } catch (err) {
        const meta = classifyAvatarFailure(err);
        await activateFallback({ reason: meta.reason });
        return false;
      }
    },
    [activateFallback, muted]
  );

  const teachFrom = useCallback(
    async (session, startSegIdx = 0, startSentIdx = 0) => {
      if (!session?.segments?.length) return;
      stopSpeech();
      const runId = playbackRunIdRef.current;
      const shouldAbort = () => playbackRunIdRef.current !== runId;
      const matchedMeta = avatarChoices.find((a) => a.avatar_id === session.avatar_id);
      const speakerGender = session.avatar_gender || matchedMeta?.gender || "";
      setQaOverlay(null);
      setPlaybackState("teaching");

      for (let sIdx = startSegIdx; sIdx < session.segments.length; sIdx += 1) {
        if (shouldAbort()) return;
        const seg = session.segments[sIdx];
        setSegmentIndex(sIdx);
        persistProgress(session.id, sIdx, "in_progress");

        const sentences = splitTeachingSentences(seg.spoken_script);
        const firstSentence = sIdx === startSegIdx ? Math.min(startSentIdx, Math.max(0, sentences.length - 1)) : 0;

        for (let k = firstSentence; k < sentences.length; k += 1) {
          if (shouldAbort()) return;
          setSentenceIndex(k);
          resumeCursorRef.current = { segmentIndex: sIdx, sentenceIndex: k };
          setLiveSubtitle(sentences[k]);

          if (avatarStreamModeRef.current === "live" && avatarHandleRef.current && !muted) {
            const spokeLive = await speakSentenceViaAvatar(sentences[k], shouldAbort);
            if (shouldAbort()) return;
            if (!spokeLive) {
              // Automatically continue with gender-matched Classroom Voice if LiveAvatar dropped
              await speakUtterance(sentences[k], session.language, speakerGender, session.avatar_name);
            }
          } else {
            await speakUtterance(sentences[k], session.language, speakerGender, session.avatar_name);
          }
        }
      }

      if (playbackRunIdRef.current === runId) {
        setPlaybackState("idle");
        persistProgress(session.id, session.segments.length - 1, "completed");
      }
    },
    [avatarChoices, muted, persistProgress, speakSentenceViaAvatar, speakUtterance, stopSpeech]
  );

  const handlePauseLesson = () => {
    stopSpeech();
    setPlaybackState("paused");
    if (activeSession) {
      persistProgress(activeSession.id, segmentIndex, "paused");
    }
  };

  const handleResumeLesson = async () => {
    if (!activeSession) return;
    setQaOverlay(null);
    if (
      avatarStreamModeRef.current !== "live" &&
      avatarConfig.streaming_configured &&
      !creditsExhaustedRef.current &&
      !authFailedRef.current
    ) {
      const matchedAvatar = (avatarConfig.avatars || []).find(
        (a) => a.avatar_id === activeSession.avatar_id
      );
      await connectHeyGen(
        matchedAvatar ? matchedAvatar.avatar_id : form.avatar_id,
        matchedAvatar
          ? matchedAvatar.default_voice || activeSession.avatar_voice_id || null
          : form.avatar_voice_id || null,
        activeSession.language || form.language || "en"
      );
    }
    const { segmentIndex: sIdx, sentenceIndex: sentIdx } = resumeCursorRef.current;
    teachFrom(activeSession, sIdx, sentIdx);
  };

  const handleSelectSegment = (idx) => {
    if (!activeSession) return;
    const wasTeaching = playbackState === "teaching";
    stopSpeech();
    setQaOverlay(null);
    setSegmentIndex(idx);
    setSentenceIndex(0);
    resumeCursorRef.current = { segmentIndex: idx, sentenceIndex: 0 };
    setLiveSubtitle(activeSession.segments[idx]?.subtitles || "");
    if (wasTeaching) {
      teachFrom(activeSession, idx, 0);
    } else {
      setPlaybackState("paused");
    }
  };

  const handleCreateLesson = async (e) => {
    e.preventDefault();
    setError("");
    setRenderFallbackNote("");
    setQaOverlay(null);
    if (form.topic.trim().length < 3) {
      setError("Please enter a topic of at least 3 characters.");
      return;
    }

    stopSpeech();
    setCreatingLesson(true);
    try {
      const session = await teacherApi.createLesson({
        topic: form.topic.trim(),
        instructions: form.instructions.trim() || null,
        difficulty: form.difficulty,
        language: form.language,
        duration: form.duration,
        avatar_id: form.avatar_id,
        avatar_name: form.avatar_name,
        avatar_gender: form.avatar_gender || "",
        avatar_voice_id: form.avatar_voice_id || null,
        avatar_preview_image: form.avatar_preview_image || null,
        avatar_preview_video: form.avatar_preview_video || null,
      });
      setSessions((prev) => [session, ...prev]);
      setActiveSession(session);
      setSegmentIndex(0);
      setSentenceIndex(0);
      resumeCursorRef.current = { segmentIndex: 0, sentenceIndex: 0 };
      setLiveSubtitle(session.segments?.[0]?.subtitles || session.overview);
      setPlaybackState("idle");
      setShowSetupForm(false);

      if (
        avatarConfig.streaming_configured &&
        !creditsExhaustedRef.current &&
        !authFailedRef.current
      ) {
        await connectHeyGen(form.avatar_id, form.avatar_voice_id || null, form.language || "en");
      } else {
        await activateFallback();
      }
      // Auto-start teaching the generated lesson in Live Avatar or Classroom Voice + Board mode
      teachFrom(session, 0, 0);
    } catch (err) {
      setError(err.response?.data?.detail || "Could not generate virtual teacher lesson.");
    } finally {
      setCreatingLesson(false);
    }
  };

  const submitStudentQuestion = useCallback(
    async (rawQuestion) => {
      const trimmed = rawQuestion.trim();
      const session = activeSessionRef.current;
      if (!trimmed || !session) return;

      const resumeAt = { ...resumeCursorRef.current };
      stopSpeech();
      setPlaybackState("thinking");
      setError("");
      setQaOverlay({
        phase: "thinking",
        question: trimmed,
        answer: "",
        diagramNote: "",
        resumeSegmentIndex: resumeAt.segmentIndex,
        resumeSentenceIndex: resumeAt.sentenceIndex,
      });

      try {
        const res = await teacherApi.askQuestion(session.id, {
          question: trimmed,
          current_segment_index: resumeAt.segmentIndex,
        });
        setQuestionText("");
        setActiveSession((prev) =>
          prev && prev.id === session.id ? { ...prev, qa_history: res.qa_history } : prev
        );
        setSessions((prev) =>
          prev.map((s) => (s.id === session.id ? { ...s, qa_history: res.qa_history } : s))
        );

        const runId = playbackRunIdRef.current;
        setPlaybackState("answering");
        const spokenReply = `${res.entry.answer} ${res.entry.resume_line || ""}`.trim();
        setLiveSubtitle(res.entry.answer);
        setQaOverlay({
          phase: "answering",
          question: trimmed,
          answer: res.entry.answer,
          diagramNote: res.entry.diagram_note || "",
          resumeLine: res.entry.resume_line || "",
          resumeSegmentIndex: resumeAt.segmentIndex,
          resumeSentenceIndex: resumeAt.sentenceIndex,
        });

        const avatarSpoke =
          avatarStreamModeRef.current === "live" && avatarHandleRef.current && !muted
            ? await speakSentenceViaAvatar(spokenReply, () => playbackRunIdRef.current !== runId)
            : false;
        if (!avatarSpoke) {
          const matchedMeta = avatarChoices.find((a) => a.avatar_id === session.avatar_id);
          await speakUtterance(
            spokenReply,
            session.language,
            session.avatar_gender || matchedMeta?.gender || "",
            session.avatar_name
          );
        }

        if (playbackRunIdRef.current === runId) {
          // Restore previous lesson board and resume cleanly from exact paused sentence
          setQaOverlay(null);
          teachFrom(
            { ...session, qa_history: res.qa_history },
            resumeAt.segmentIndex,
            resumeAt.sentenceIndex
          );
        }
      } catch (err) {
        setQaOverlay(null);
        setPlaybackState("paused");
        setError(err.response?.data?.detail || "Teacher could not answer right now. Please try again.");
      }
    },
    [avatarChoices, muted, speakSentenceViaAvatar, speakUtterance, stopSpeech, teachFrom]
  );

  const handleVoiceInterrupt = () => {
    if (!sttSupported) {
      setError("Live voice microphone requires a Chromium/Edge/Safari browser with Web Speech API. You can also type your question below.");
      return;
    }

    if (listeningMic) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      setListeningMic(false);
      return;
    }

    // Pause teacher immediately on Raise Hand / Mic click and show temporary Doubt Board
    const resumeAt = { ...resumeCursorRef.current };
    stopSpeech();
    setPlaybackState("listening");
    setError("");
    setQaOverlay({
      phase: "listening",
      question: "",
      answer: "",
      diagramNote: "",
      resumeSegmentIndex: resumeAt.segmentIndex,
      resumeSentenceIndex: resumeAt.sentenceIndex,
    });

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new SpeechRec();
    recognitionRef.current = rec;
    rec.lang = resolveSpeechLocale(activeSession?.language || form.language || "en");
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    let finalTranscript = "";
    rec.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const txt = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += txt + " ";
        } else {
          interim += txt;
        }
      }
      const liveQ = (finalTranscript + interim).trim();
      setQuestionText(liveQ);
      setQaOverlay((prev) => (prev ? { ...prev, question: liveQ } : prev));
    };

    rec.onerror = (evt) => {
      setListeningMic(false);
      setQaOverlay(null);
      if (evt.error !== "aborted") {
        setError(`Microphone issue (${evt.error}). You can type your question directly below.`);
      }
      setPlaybackState("paused");
    };

    rec.onend = () => {
      setListeningMic(false);
      const q = finalTranscript.trim();
      if (q.length >= 2) {
        submitStudentQuestion(q);
      } else {
        setQaOverlay(null);
        setPlaybackState("paused");
      }
    };

    setListeningMic(true);
    rec.start();
  };

  const handleDeleteSession = async (e, sessionId) => {
    e.stopPropagation();
    try {
      await teacherApi.deleteLesson(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (activeSession?.id === sessionId) {
        stopSpeech();
        setQaOverlay(null);
        setActiveSession(null);
        setPlaybackState("idle");
      }
    } catch {
      setError("Could not delete classroom session.");
    }
  };

  const selectedAvatarMeta =
    avatarChoices.find((a) => a.avatar_id === (activeSession?.avatar_id || form.avatar_id)) ||
    DEFAULT_AVATARS[0];

  const isSpeakingNow = playbackState === "teaching" || playbackState === "answering";

  const pipMeta = PIP_CORNERS[pipCorner] || PIP_CORNERS["bottom-right"];

  return (
    <div className="space-y-5 w-full">
      {/* Lesson Setup Form (expanded when creating/no active lesson; toggleable once classroom opens) */}
      <AnimatePresence initial={false}>
        {(showSetupForm || !activeSession) && (
          <motion.form
            key="teacher-setup-form"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22, ease: EASE_OUT }}
            onSubmit={handleCreateLesson}
            className="bg-white rounded-2xl border border-stone-200/90 p-5 sm:p-6 shadow-sm space-y-5"
          >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-100">
            <div>
              <h2 className="font-display font-bold text-lg text-stone-900">
                AI Virtual Teacher Classroom
              </h2>
              <p className="text-xs text-stone-500">
                Generate a full structured lecture, watch &amp; listen as your AI teacher explains diagrams and examples on the digital board, and interrupt anytime by voice or text.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-xs font-semibold">
                <GraduationCap className="w-3.5 h-3.5" />
                Live Classroom
              </span>
              {activeSession && (
                <button
                  type="button"
                  onClick={() => setShowSetupForm(false)}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full border border-stone-200 text-stone-600 hover:bg-stone-50 text-xs font-semibold cursor-pointer"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                  Focus Board
                </button>
              )}
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7">
              <label htmlFor="teacher-topic" className="block text-xs font-semibold text-stone-700 mb-1.5">
                Lesson Topic
              </label>
              <input
                id="teacher-topic"
                type="text"
                required
                value={form.topic}
                onChange={(e) => setForm({ ...form, topic: e.target.value })}
                placeholder="e.g., Explain Recursion and Call Stacks with step-by-step tracing"
                className="w-full px-4 py-2.5 rounded-xl border border-stone-200 bg-stone-50/40 focus:bg-white text-sm text-stone-900 focus:outline-none focus:ring-2 focus:ring-teal-600/25 focus:border-teal-600"
              />
            </div>
            <div className="lg:col-span-5">
              <label htmlFor="teacher-instructions" className="block text-xs font-semibold text-stone-700 mb-1.5">
                Teaching Instructions (Optional)
              </label>
              <input
                id="teacher-instructions"
                type="text"
                value={form.instructions}
                onChange={(e) => setForm({ ...form, instructions: e.target.value })}
                placeholder="e.g., Focus on Python examples and exam edge cases"
                className="w-full px-4 py-2.5 rounded-xl border border-stone-200 text-sm text-stone-900 focus:outline-none focus:ring-2 focus:ring-teal-600/25 focus:border-teal-600"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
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

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">Difficulty</label>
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
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">Lesson Length</label>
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
              <label htmlFor="teacher-language" className="block text-xs font-semibold text-stone-700 mb-1.5">
                Classroom Language
              </label>
              <div className="relative">
                <Globe className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  id="teacher-language"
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
          </div>

          {/* Avatar Selector */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <label className="text-xs font-semibold text-stone-700">
                Select AI Teacher Avatar
              </label>
              <span className="text-[11px] text-stone-500">
                {avatarStreamState === "live"
                  ? AVATAR_STATUS_LABELS.live
                  : AVATAR_STATUS_LABELS.fallback}
              </span>
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              {avatarChoices.slice(0, 6).map((av) => {
                const selected = form.avatar_id === av.avatar_id;
                return (
                  <button
                    key={av.avatar_id}
                    type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          avatar_id: av.avatar_id,
                          avatar_name: av.name,
                          avatar_gender: av.gender || inferSpeakerGender("", av.name),
                          avatar_voice_id: av.default_voice || "",
                          avatar_preview_image: av.preview_image || "",
                          avatar_preview_video: av.preview_video || "",
                        })
                      }
                    className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all duration-200 cursor-pointer ${
                      selected
                        ? "bg-teal-50 border-teal-600 shadow-xs"
                        : "bg-stone-50/70 border-stone-200 hover:border-teal-300"
                    }`}
                  >
                    {av.preview_image ? (
                      <img
                        src={av.preview_image}
                        alt={av.name}
                        className="w-10 h-10 rounded-full object-cover shrink-0 border border-stone-200"
                      />
                    ) : (
                      <div
                        className={`w-10 h-10 rounded-full bg-gradient-to-br ${av.accent} text-white font-display font-bold text-xs flex items-center justify-center shrink-0`}
                      >
                        {av.initials}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-stone-900 truncate">{av.name}</p>
                      <p className="text-[11px] text-stone-500 truncate">{av.role}</p>
                    </div>
                    {selected && <UserCheck className="w-4 h-4 text-teal-700 shrink-0" />}
                  </button>
                );
              })}
            </div>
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
              disabled={creatingLesson}
              className="btn-smooth inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-55 text-white text-sm font-semibold shadow-sm shadow-teal-200 cursor-pointer"
            >
              {creatingLesson ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Preparing Lesson...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Start AI Classroom Lesson
                </>
              )}
            </button>
          </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Unified Picture-in-Picture Classroom Screen */}
      <AnimatePresence mode="wait">
        {activeSession && (
          <motion.section
            key={activeSession.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25, ease: EASE_OUT }}
            className="bg-white rounded-2xl border border-stone-200/90 p-4 sm:p-5 shadow-sm space-y-4"
          >
            {/* Slim Classroom Top Bar + Accessible Playback Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-stone-100">
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-teal-50 text-teal-800 border border-teal-200 capitalize">
                    {playbackState === "teaching"
                      ? "Teaching Live"
                      : playbackState === "answering"
                        ? "Answering Question"
                        : playbackState === "thinking"
                          ? "Thinking..."
                          : playbackState === "listening"
                            ? "Listening to You"
                            : playbackState === "paused"
                              ? "Paused"
                              : "Ready"}
                  </span>
                  <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-700 capitalize">
                    {activeSession.difficulty}
                  </span>
                  <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-700">
                    Part {segmentIndex + 1} of {currentSegments.length}
                  </span>
                  <span
                    data-testid="classroom-mode-status"
                    className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${
                      avatarStreamState === "live"
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : "bg-slate-50 text-slate-700 border-slate-200"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        avatarStreamState === "live" ? "bg-emerald-500 animate-pulse" : "bg-teal-600"
                      }`}
                    />
                    {avatarStreamState === "live"
                      ? AVATAR_STATUS_LABELS.live
                      : AVATAR_STATUS_LABELS.fallback}
                  </span>
                </div>
                <h3 className="font-display text-lg sm:text-xl font-bold text-stone-900 truncate">
                  {activeSession.title}
                </h3>
              </div>

              {/* Clean Header Action Controls */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!showSetupForm && (
                  <button
                    type="button"
                    onClick={() => setShowSetupForm(true)}
                    className="btn-smooth inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-teal-700" />
                    New Lesson
                  </button>
                )}

                {avatarConfig.video_render_configured && !creditsExhausted && !activeSession.rendered_video_url && (
                  ["pending", "processing"].includes(activeSession.rendered_video_status || "") ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-teal-50 border border-teal-200 text-xs font-medium text-teal-800">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Rendering MP4...
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRenderAvatarVideo}
                      disabled={renderingVideo}
                      className="btn-smooth inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-teal-200 bg-teal-50/70 hover:bg-teal-100 text-teal-900 text-xs font-semibold cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {renderingVideo ? "Starting..." : "Render MP4"}
                    </button>
                  )
                )}

                {isSpeakingNow ? (
                  <button
                    type="button"
                    onClick={handlePauseLesson}
                    className="btn-smooth inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleResumeLesson}
                    className="btn-smooth inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {playbackState === "paused" ? "Resume" : "Teach Lesson"}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => teachFrom(activeSession, segmentIndex, 0)}
                  title="Restart current part"
                  className="btn-smooth p-2 rounded-xl border border-stone-200 hover:bg-stone-50 text-stone-700 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextMute = !muted;
                    setMuted(nextMute);
                    if (nextMute) stopSpeech();
                  }}
                  title={muted ? "Unmute teacher voice" : "Mute teacher voice"}
                  className="btn-smooth p-2 rounded-xl border border-stone-200 hover:bg-stone-50 text-stone-700 cursor-pointer"
                >
                  {muted ? <VolumeX className="w-4 h-4 text-rose-600" /> : <Volume2 className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Segment Progress Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {currentSegments.map((seg, idx) => (
                <button
                  key={seg.index}
                  type="button"
                  onClick={() => handleSelectSegment(idx)}
                  className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all duration-200 cursor-pointer ${
                    idx === segmentIndex
                      ? "bg-teal-700 text-white border-teal-700 shadow-xs"
                      : idx < segmentIndex
                        ? "bg-teal-50 text-teal-800 border-teal-200 hover:bg-teal-100"
                        : "bg-stone-50 text-stone-600 border-stone-200 hover:border-teal-300"
                  }`}
                >
                  {idx + 1}. {seg.title}
                </button>
              ))}
            </div>

            {/* FULL-SCREEN DIGITAL BOARD + FLOATING PICTURE-IN-PICTURE AI TEACHER AVATAR */}
            <div
              ref={boardCanvasRef}
              data-testid="pip-board-stage"
              className="relative rounded-2xl border border-teal-200/90 bg-gradient-to-br from-[#ECF9F5] via-[#FAFDFC] to-white bg-grid-pattern shadow-sm overflow-hidden flex flex-col min-h-[540px] sm:min-h-[610px]"
            >
              {/* Main Smartboard Content Area (occupies the entire classroom area) */}
              <div className={`flex-1 min-w-0 transition-all duration-200 ${!pipMinimized ? pipMeta.boardPaddingClass : "sm:pb-20"}`}>
                <DynamicTeachingBoard
                  session={activeSession}
                  segment={activeSegment}
                  segmentIndex={segmentIndex}
                  totalSegments={currentSegments.length}
                  sentenceIndex={sentenceIndex}
                  playbackState={playbackState}
                  qaOverlay={qaOverlay}
                  previewFullBoard={previewFullBoard}
                  onTogglePreviewFullBoard={() => setPreviewFullBoard((prev) => !prev)}
                  onDismissQaOverlay={() => setQaOverlay(null)}
                  onSelectSegment={handleSelectSegment}
                />
              </div>

              {/* Floating Picture-in-Picture AI Teacher Avatar Window (corner-snapped & draggable) */}
              <motion.div
                key={`pip-box-${pipCorner}-${pipDragKey}`}
                drag
                dragConstraints={boardCanvasRef}
                dragMomentum={false}
                dragElastic={0.08}
                data-testid="pip-avatar-window"
                data-pip-corner={pipCorner}
                className={`mx-4 mb-3 sm:mx-0 sm:mb-0 sm:absolute ${pipMeta.positionClass} z-20 ${
                  pipMinimized ? "w-fit" : "w-auto sm:w-[320px]"
                } rounded-2xl overflow-hidden border-2 border-teal-400/75 bg-gradient-to-br from-teal-900 via-teal-950 to-slate-900 text-white shadow-2xl backdrop-blur-md`}
              >
                <audio ref={audioRef} autoPlay playsInline className="hidden" />

                {/* Compact Floating Header (drag handle + reposition + minimize) */}
                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-black/40 border-b border-white/10 cursor-grab active:cursor-grabbing select-none">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <GripHorizontal className="w-3.5 h-3.5 text-teal-300/80 shrink-0" />
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        avatarStreamState === "live"
                          ? "bg-emerald-400 animate-pulse"
                          : isSpeakingNow
                            ? "bg-teal-300 animate-pulse"
                            : "bg-teal-400/70"
                      }`}
                    />
                    <span className="text-[11px] font-semibold truncate">
                      {activeSession.avatar_name}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPipCorner((c) => cyclePipCorner(c));
                        setPipDragKey((k) => k + 1);
                      }}
                      title="Move avatar to another corner"
                      className="p-1 rounded-md hover:bg-white/15 text-teal-100 cursor-pointer"
                      aria-label="Move avatar corner"
                    >
                      <CornerDownRight className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPipMinimized((m) => !m)}
                      title={pipMinimized ? "Expand teacher window" : "Minimize teacher window"}
                      className="p-1 rounded-md hover:bg-white/15 text-teal-100 cursor-pointer"
                      aria-label={pipMinimized ? "Expand teacher window" : "Minimize teacher window"}
                    >
                      {pipMinimized ? <Maximize2 className="w-3 h-3" /> : <Minimize2 className="w-3 h-3" />}
                    </button>
                  </div>
                </div>

                {/* Video / Avatar Body (live WebRTC <video> stays mounted so TrackSubscribed always binds) */}
                <div className={pipMinimized ? "hidden" : "block"}>
                  <div
                    className={`relative ${
                      activeSession.rendered_video_url || avatarStreamState === "live"
                        ? "h-[190px] sm:h-[220px] w-full bg-black"
                        : "h-[175px] sm:h-[220px] px-4 py-3 flex sm:flex-col items-center justify-center gap-3 text-center"
                    }`}
                  >
                    {activeSession.rendered_video_url && (
                      <video
                        src={activeSession.rendered_video_url}
                        controls
                        className="w-full h-full object-cover"
                      />
                    )}

                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      data-testid="live-avatar-video"
                      className={
                        !activeSession.rendered_video_url && avatarStreamState === "live"
                          ? "w-full h-full object-cover"
                          : "hidden"
                      }
                    />

                    {!activeSession.rendered_video_url && avatarStreamState !== "live" && (
                      <>
                        {(activeSession.avatar_preview_video || selectedAvatarMeta.preview_video) && isSpeakingNow ? (
                          <div className="w-24 h-24 sm:w-32 sm:h-32 rounded-2xl overflow-hidden border border-teal-300/70 shadow bg-black shrink-0">
                            <video
                              src={activeSession.avatar_preview_video || selectedAvatarMeta.preview_video}
                              autoPlay
                              loop
                              muted
                              playsInline
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ) : (activeSession.avatar_preview_image || selectedAvatarMeta.preview_image) ? (
                          <motion.img
                            src={activeSession.avatar_preview_image || selectedAvatarMeta.preview_image}
                            alt={activeSession.avatar_name}
                            animate={
                              isSpeakingNow
                                ? {
                                    scale: [1, 1.03, 1],
                                    boxShadow: [
                                      "0 0 0 0 rgba(45,212,191,0.35)",
                                      "0 0 0 12px rgba(45,212,191,0)",
                                      "0 0 0 0 rgba(45,212,191,0)",
                                    ],
                                  }
                                : { scale: 1 }
                            }
                            transition={{ repeat: isSpeakingNow ? Infinity : 0, duration: 1.5 }}
                            className="w-20 h-20 sm:w-28 sm:h-28 rounded-2xl object-cover border border-teal-300/60 shadow shrink-0"
                          />
                        ) : (
                          <motion.div
                            animate={
                              isSpeakingNow
                                ? {
                                    scale: [1, 1.05, 1],
                                    boxShadow: [
                                      "0 0 0 0 rgba(45,212,191,0.35)",
                                      "0 0 0 14px rgba(45,212,191,0)",
                                      "0 0 0 0 rgba(45,212,191,0)",
                                    ],
                                  }
                                : { scale: 1 }
                            }
                            transition={{ repeat: isSpeakingNow ? Infinity : 0, duration: 1.5 }}
                            className={`w-16 h-16 sm:w-24 sm:h-24 rounded-full bg-gradient-to-br ${selectedAvatarMeta.accent} border border-teal-300/60 flex items-center justify-center font-display text-xl sm:text-2xl font-bold shadow shrink-0`}
                          >
                            {selectedAvatarMeta.initials}
                          </motion.div>
                        )}
                        <p className="text-xs text-teal-100/90 leading-tight">
                          {avatarStreamState === "connecting"
                            ? "Connecting Live Avatar..."
                            : isSpeakingNow
                              ? "Teaching on board..."
                              : playbackState === "listening"
                                ? "Listening to you..."
                                : playbackState === "thinking"
                                  ? "Thinking..."
                                  : "Classroom Voice"}
                        </p>
                      </>
                    )}
                  </div>
                </div>
              </motion.div>

              {/* Bottom Synchronized Subtitles Bar inside the Teaching Area (clears the 320px docked PiP corner) */}
              <div className={`px-4 pb-3.5 pt-1 ${!pipMinimized ? pipMeta.subtitleClearClass : ""}`}>
                <div
                  lang={activeSession.language || "en"}
                  data-testid="board-subtitles-bar"
                  className="rounded-xl bg-teal-950/88 backdrop-blur-md border border-teal-300/20 px-4 py-2.5 min-h-[48px] flex items-center justify-center text-center shadow-md"
                >
                  <p className="text-xs sm:text-sm text-teal-50 font-medium leading-relaxed">
                    {liveSubtitle || activeSegment?.subtitles || "Press Teach Lesson to begin."}
                  </p>
                </div>
              </div>
            </div>

            {renderFallbackNote && (
              <p className="text-[11px] text-teal-800 px-1">{renderFallbackNote}</p>
            )}

            {/* Compact Docked Doubt & Interruption Controls Bar */}
            <div className="rounded-2xl border border-teal-200/80 bg-teal-50/55 p-3 sm:p-4 space-y-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitStudentQuestion(questionText);
                }}
                className="flex flex-wrap sm:flex-nowrap items-center gap-2"
              >
                <button
                  type="button"
                  onClick={handleVoiceInterrupt}
                  className={`btn-smooth inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 cursor-pointer ${
                    listeningMic
                      ? "bg-rose-600 text-white animate-pulse"
                      : "bg-white border border-teal-200 text-teal-800 hover:bg-teal-100"
                  }`}
                >
                  {listeningMic ? (
                    <>
                      <MicOff className="w-3.5 h-3.5" />
                      Stop Mic
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5" />
                      Speak Doubt
                    </>
                  )}
                </button>

                <div className="relative flex-1 min-w-[200px]">
                  <Hand className="w-3.5 h-3.5 text-teal-700 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={questionText}
                    onChange={(e) => setQuestionText(e.target.value)}
                    onFocus={() => {
                      if (playbackState === "teaching") {
                        handlePauseLesson();
                      }
                    }}
                    placeholder="Interrupt & type a question anytime — answers appear on the board..."
                    className="w-full pl-8 pr-3.5 py-2 rounded-xl border border-stone-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/25 focus:border-teal-600"
                  />
                </div>

                <button
                  type="submit"
                  disabled={!questionText.trim() || playbackState === "thinking"}
                  className="btn-smooth inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold shrink-0 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Ask
                </button>

                {(activeSession.qa_history || []).length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowQaThread((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-stone-200 hover:border-teal-300 text-stone-700 text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-teal-700" />
                    Q&amp;A ({activeSession.qa_history.length})
                    {showQaThread ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                )}
              </form>

              <AnimatePresence>
                {showQaThread && (activeSession.qa_history || []).length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="pt-2 border-t border-teal-200/70 grid sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto">
                      {activeSession.qa_history.map((qa) => (
                        <div key={qa.id} className="rounded-xl bg-white border border-stone-200 p-3 space-y-1 text-xs">
                          <p className="font-semibold text-stone-900">You: {qa.question}</p>
                          <p className="text-stone-700 leading-relaxed">
                            <span className="font-semibold text-teal-800">{activeSession.avatar_name}:</span>{" "}
                            {qa.answer}
                          </p>
                          {qa.diagram_note && (
                            <p className="text-[11px] font-mono bg-teal-50 text-teal-900 px-2.5 py-1 rounded-lg border border-teal-100">
                              {qa.diagram_note}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Saved Classroom Lessons Strip */}
      <aside className="bg-white rounded-2xl border border-stone-200/90 p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-base text-stone-900 flex items-center gap-2">
            <History className="w-4 h-4 text-teal-700" />
            Classroom History
          </h3>
          <span className="text-[11px] font-medium text-stone-400">{sessions.length} saved</span>
        </div>

        {loadingSessions ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((idx) => (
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
        ) : sessions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50/60 p-6 text-center space-y-1.5">
            <GraduationCap className="w-7 h-7 text-teal-700 mx-auto opacity-80" />
            <p className="text-xs font-semibold text-stone-700">No classroom lessons yet</p>
            <p className="text-[11px] text-stone-500">
              Start an AI Virtual Teacher lesson to save segments, notes, and Q&amp;A history here.
            </p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {sessions.map((sess) => {
              const isActive = activeSession?.id === sess.id;
              return (
                <div
                  key={sess.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    stopSpeech();
                    setQaOverlay(null);
                    setActiveSession(sess);
                    const idx = sess.current_segment_index || 0;
                    setSegmentIndex(idx);
                    setSentenceIndex(0);
                    resumeCursorRef.current = { segmentIndex: idx, sentenceIndex: 0 };
                    setLiveSubtitle(sess.segments?.[idx]?.subtitles || "");
                    setPlaybackState("paused");
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      stopSpeech();
                      setQaOverlay(null);
                      setActiveSession(sess);
                      const idx = sess.current_segment_index || 0;
                      setSegmentIndex(idx);
                      setSentenceIndex(0);
                      resumeCursorRef.current = { segmentIndex: idx, sentenceIndex: 0 };
                      setLiveSubtitle(sess.segments?.[idx]?.subtitles || "");
                      setPlaybackState("paused");
                    }
                  }}
                  className={`group p-3.5 rounded-xl border transition-all duration-200 cursor-pointer ${
                    isActive
                      ? "bg-teal-50/80 border-teal-300 shadow-xs"
                      : "bg-stone-50/60 border-stone-200/80 hover:border-teal-200 hover:bg-teal-50/30"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wide text-teal-700">
                      Part {(sess.current_segment_index || 0) + 1}/{sess.segments?.length || 1}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteSession(e, sess.id)}
                      aria-label="Delete classroom session"
                      className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-all"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="mt-1.5 text-xs font-semibold text-stone-900 line-clamp-2">
                    {sess.title}
                  </p>
                  <p className="mt-1 text-[11px] text-stone-500 capitalize">
                    {sess.avatar_name} · {sess.difficulty}
                    {sess.created_at ? ` · ${formatDate(sess.created_at)}` : ""}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </aside>
    </div>
  );
}
