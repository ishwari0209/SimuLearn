import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { EASE_OUT, STAGGER_CONTAINER, STAGGER_ITEM } from "../lib/motion";
import {
  ArrowRight,
  BookOpen,
  BookOpenCheck,
  Bot,
  Clock,
  Compass,
  Flame,
  MessageSquare,
  Plus,
  Sparkles,
  Video,
} from "lucide-react";
import { dashboardApi } from "../lib/api";
import { studyPlanApi } from "../features/study-plan/api/studyPlanApi";
import { useAuth } from "../context/AuthContext";

function formatRelativeTime(iso) {
  if (!iso) return "";
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function DashboardOverviewPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [todayTasks, setTodayTasks] = useState([]);
  const [gamification, setGamification] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      dashboardApi.getOverview().catch(() => null),
      studyPlanApi.todayTasks().then((r) => r.data?.items || []).catch(() => []),
      studyPlanApi.getGamification().then((r) => r.data).catch(() => null),
    ])
      .then(([res, tasks, gam]) => {
        if (active) {
          setData(res);
          setTodayTasks(tasks);
          setGamification(gam);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-7 animate-pulse">
        <div className="h-44 rounded-3xl bg-stone-200/80" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="h-28 rounded-2xl bg-white border border-stone-200/80 p-5" />
          ))}
        </div>
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 h-72 rounded-2xl bg-white border border-stone-200/80" />
          <div className="lg:col-span-5 h-72 rounded-2xl bg-white border border-stone-200/80" />
        </div>
      </div>
    );
  }

  const profile = data?.user || user;
  const firstName = (profile?.full_name || "Student").split(" ")[0];
  const stats = data?.stats || {
    total_questions: 0,
    total_conversations: 0,
    subjects_explored: 0,
    weekly_goal_progress: 10,
  };

  const statCards = [
    {
      label: "Questions Asked",
      value: stats.total_questions,
      icon: MessageSquare,
      color: "bg-teal-50 text-teal-700",
    },
    {
      label: "Study Sessions",
      value: stats.total_conversations,
      icon: BookOpen,
      color: "bg-amber-50 text-teal-900",
    },
    {
      label: "Subjects Explored",
      value: stats.subjects_explored,
      icon: Compass,
      color: "bg-amber-50 text-amber-600",
    },
    {
      label: "Weekly Goal",
      value: `${stats.weekly_goal_progress}%`,
      icon: Flame,
      color: "bg-emerald-50 text-emerald-600",
    },
  ];

  const startPromptInChat = (promptText) => {
    navigate("/dashboard/chat", { state: { initialPrompt: promptText } });
  };

  return (
    <motion.div
      variants={STAGGER_CONTAINER}
      initial="hidden"
      animate="visible"
      className="space-y-7"
    >
      {/* Welcome Banner + Quick Access to AI Chatbot */}
      <motion.div
        variants={STAGGER_ITEM}
        className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-teal-700 via-teal-800 to-teal-900 text-white p-7 sm:p-9 shadow-lg shadow-teal-200/60"
      >
        <div className="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-white/10 blur-2xl pointer-events-none" />
        <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              {profile?.grade_or_major || "Student Workspace"}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              Welcome back, {firstName}!
            </h1>
            <p className="text-teal-100 text-sm sm:text-base leading-relaxed">
              Current goal: <span className="text-white font-medium">{profile?.learning_goal}</span>.
              Ready to explore a tough topic with your AI tutor?
            </p>
          </div>

          <div className="flex flex-wrap gap-3 shrink-0">
            <Link
              to="/dashboard/study-plans/new"
              className="btn-smooth inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-teal-950/40 hover:bg-teal-950/60 border border-white/25 text-white font-semibold text-sm"
            >
              <BookOpenCheck className="w-5 h-5" />
              Create Study Plan
            </Link>
            <Link
              to="/dashboard/create-video"
              className="btn-smooth inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-teal-950/40 hover:bg-teal-950/60 border border-white/25 text-white font-semibold text-sm"
            >
              <Video className="w-5 h-5" />
              Create AI Video
            </Link>
            <Link
              to="/dashboard/chat"
              className="btn-smooth inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-2xl bg-white text-teal-800 hover:bg-teal-50 font-semibold text-sm shadow-md"
            >
              <Bot className="w-5 h-5" />
              Open AI Chatbot
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </motion.div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((card, idx) => {
          const Icon = card.icon;
          return (
            <motion.div
              key={card.label}
              variants={STAGGER_ITEM}
              transition={{ duration: 0.25, delay: idx * 0.04, ease: EASE_OUT }}
              className="group card-interactive bg-white rounded-2xl border border-stone-200/80 p-5 shadow-sm"
            >
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center mb-3 transition-transform duration-300 group-hover:scale-110 group-hover:rotate-6 ${card.color}`}>
                <Icon className="w-5 h-5" />
              </div>
              <p className="font-display text-2xl font-bold text-stone-900">{card.value}</p>
              <p className="text-xs font-medium text-stone-500 mt-0.5">{card.label}</p>
            </motion.div>
          );
        })}
      </div>

      {/* Two-column Content: Recent Activity & Quick Starters */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Recent Learning Activity */}
        <motion.section
          variants={STAGGER_ITEM}
          className="lg:col-span-7 bg-white rounded-2xl border border-stone-200/80 p-6 shadow-sm"
        >
          <div className="flex items-center justify-between mb-5">
            <h2 className="font-display font-bold text-lg text-stone-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-teal-700" />
              Recent Learning Activity
            </h2>
            <Link to="/dashboard/chat" className="text-xs font-semibold text-teal-700 hover:underline">
              View all chats →
            </Link>
          </div>

          {data?.recent_activities?.length ? (
            <div className="space-y-3">
              {data.recent_activities.map((act) => (
                <div
                  key={act.id}
                  className="flex items-start justify-between gap-4 p-3.5 rounded-xl bg-stone-50 border border-stone-100 hover:border-stone-200 hover:bg-stone-100/60 transition-colors duration-200"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-teal-100 text-teal-800">
                        {act.subject}
                      </span>
                      <p className="text-sm font-semibold text-stone-900 truncate">{act.title}</p>
                    </div>
                    <p className="text-xs text-stone-600 mt-1 line-clamp-1">{act.summary}</p>
                  </div>
                  <span className="text-[11px] text-stone-400 shrink-0 whitespace-nowrap">
                    {formatRelativeTime(act.created_at)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-10 text-sm text-stone-500">
              No study activity yet. Start your first AI chat session!
            </div>
          )}
        </motion.section>

        {/* Quick AI Prompts + Study Plans + Recent Conversations */}
        <motion.section variants={STAGGER_ITEM} className="lg:col-span-5 space-y-6">
          <div className="card-interactive bg-white rounded-2xl border border-stone-200/80 p-6 shadow-sm">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="font-display font-bold text-lg text-stone-900 flex items-center gap-2">
                <BookOpenCheck className="w-4 h-4 text-teal-700" />
                Study Plans &amp; Today&apos;s Tasks
              </h2>
              {gamification && (
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                  {gamification.xp ?? 0} XP · {gamification.streak ?? 0}d streak
                </span>
              )}
            </div>

            {todayTasks.length > 0 ? (
              <div className="space-y-2 mb-4">
                {todayTasks.slice(0, 3).map((item) => (
                  <Link
                    key={item.task_id || item.id}
                    to={`/dashboard/study-plans/${item.plan_id}`}
                    className="block p-3 rounded-xl bg-stone-50 hover:bg-teal-50/70 hover:translate-x-0.5 border border-stone-100 hover:border-teal-200 transition-all duration-200"
                  >
                    <p className="text-xs font-semibold text-stone-900 truncate">
                      {item.task_title || item.title}
                    </p>
                    <p className="text-[11px] text-stone-500 truncate mt-0.5">
                      {item.plan_title} · {item.est_minutes} min
                    </p>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-xs text-stone-500 mb-4 leading-relaxed">
                Generate a personalized AI study roadmap from any topic, PDF, DOCX, or PPTX with
                schedules, quizzes, and flashcards.
              </p>
            )}

            <div className="flex gap-2.5">
              <Link
                to="/dashboard/study-plans/new"
                className="btn-smooth flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                New Plan
              </Link>
              <Link
                to="/dashboard/study-plans"
                className="btn-smooth inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-stone-200 hover:bg-stone-50 text-stone-700 text-xs font-semibold"
              >
                All Plans
              </Link>
            </div>
          </div>

          <div className="card-interactive bg-white rounded-2xl border border-stone-200/80 p-6 shadow-sm">
            <h2 className="font-display font-bold text-lg text-stone-900 mb-3">
              Quick Study Starters
            </h2>
            <p className="text-xs text-stone-500 mb-4">
              Click any topic to jump straight into a guided AI conversation:
            </p>
            <div className="space-y-2.5">
              {(data?.suggested_prompts || []).map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => startPromptInChat(prompt)}
                  className="btn-smooth w-full text-left px-4 py-3 rounded-xl bg-stone-50 hover:bg-teal-50 hover:translate-x-0.5 border border-stone-200/70 hover:border-teal-200 text-xs sm:text-sm font-medium text-stone-700 hover:text-teal-800 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="line-clamp-1">{prompt}</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              ))}
            </div>
          </div>

          {data?.recent_conversations?.length > 0 && (
            <div className="card-interactive bg-white rounded-2xl border border-stone-200/80 p-6 shadow-sm">
              <h2 className="font-display font-bold text-base text-stone-900 mb-3">
                Continue Recent Conversations
              </h2>
              <div className="space-y-2">
                {data.recent_conversations.map((conv) => (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => navigate("/dashboard/chat", { state: { conversationId: conv.id } })}
                    className="w-full text-left p-3 rounded-xl hover:bg-stone-50 hover:translate-x-0.5 border border-transparent hover:border-stone-200 transition-all duration-200 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-stone-900 truncate">{conv.title}</p>
                      <span className="text-[11px] text-stone-400 shrink-0">
                        {conv.message_count} msgs
                      </span>
                    </div>
                    <p className="text-xs text-stone-500 truncate mt-0.5">{conv.last_message_preview}</p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </motion.section>
      </div>
    </motion.div>
  );
}
