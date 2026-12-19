import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { toast } from "sonner";
import ReactMarkdown from "react-markdown";
import {
  AlertTriangle,
  CalendarClock,
  Download,
  FileText,
  Layers,
  ListChecks,
  RefreshCcw,
  Sparkles,
} from "lucide-react";
import { studyPlanApi, downloadBlob } from "../api/studyPlanApi";
import { useStudyPlan } from "../hooks/useStudyPlan";
import { ProgressRing } from "../components/ProgressRing";
import { MasteryBadge } from "../components/MasteryBadge";
import { TopicCard } from "../components/TopicCard";
import { ScheduleView } from "../components/ScheduleView";
import { StreakCard } from "../components/StreakCard";
import { FocusTimer } from "../components/FocusTimer";

import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";
import { LANGUAGES, SM2_QUALITIES } from "../constants";
import { STUDY_PLAN_FLAGS } from "../flags";
import { ALERT_FADE, EASE_OUT, MODAL_BACKDROP, MODAL_PANEL, PAGE_ENTER, TAB_PANEL, SPRING_SNAPPY } from "../../../lib/motion";

const TABS = [
  { id: "plan", icon: ListChecks },
  { id: "schedule", icon: CalendarClock },
  { id: "quizzes", icon: Layers },
  { id: "flashcards", icon: Sparkles },
  { id: "insights", icon: FileText },
];

const SAVE_LABEL = {
  idle: "",
  dirty: "Saving…",
  saving: "Saving…",
  saved: "Saved ✓",
  error: "Save failed",
};

export default function PlanDetailPage() {
  const { planId } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const sp = useStudyPlan(planId);
  const { plan, loading, error, saveState } = sp;
  const [tab, setTab] = useState("plan");
  const [schedule, setSchedule] = useState(null);
  const [gamification, setGamification] = useState(null);
  const [attempts, setAttempts] = useState([]);
  const [replanning, setReplanning] = useState(false);
  const [notesFor, setNotesFor] = useState(null); // {topic, markdown, loading}
  const [remedialFor, setRemedialFor] = useState(null);
  const [remedialTasks, setRemedialTasks] = useState(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const loadSchedule = useCallback(async () => {
    try {
      const { data } = await studyPlanApi.getSchedule(planId);
      setSchedule(data);
    } catch { /* schedule is optional */ }
  }, [planId]);

  useEffect(() => {
    loadSchedule();
    studyPlanApi.getGamification().then(({ data }) => setGamification(data)).catch(() => {});
    studyPlanApi.listAttempts(planId).then(({ data }) => setAttempts(data)).catch(() => {});
  }, [planId, loadSchedule]);

  const behind = schedule?.behind_days ?? plan?.behind_days ?? 0;

  const onDragEnd = (e) => {
    const { active, over } = e;
    if (!over || active.id === over.id || !plan) return;
    const oldIndex = plan.topics.findIndex((t) => t.id === active.id);
    const newIndex = plan.topics.findIndex((t) => t.id === over.id);
    if (oldIndex >= 0 && newIndex >= 0) sp.reorderTopics(oldIndex, newIndex);
  };

  const startQuiz = async (topic, mode = "practice") => {
    try {
      const { data } = await studyPlanApi.startTopicQuiz(planId, topic.id, {
        mode,
        count: 7,
      });
      navigate(`/dashboard/study-plans/${planId}/quiz/${data.attempt_id}`);
    } catch (e) {
      toast.error(e?.response?.data?.detail?.message || t("studyPlan.quizzes.startFailed"));
    }
  };

  const openNotes = async (topic) => {
    setNotesFor({ topic, markdown: null, loading: true });
    try {
      const { data } = await studyPlanApi.getNotes(planId, topic.id);
      setNotesFor({ topic, markdown: data.markdown, loading: false });
    } catch {
      setNotesFor({ topic, markdown: null, loading: false });
    }
  };

  const openRemedial = async (topic) => {
    setRemedialFor(topic);
    setRemedialTasks(null);
    try {
      const { data } = await studyPlanApi.getRemedial(planId, topic.id);
      setRemedialTasks(data.tasks);
    } catch {
      toast.error(t("studyPlan.remedial.failed"));
      setRemedialFor(null);
    }
  };

  const insertRemedial = () => {
    if (!remedialFor || !remedialTasks) return;
    sp.updateTopic(remedialFor.id, {
      tasks: [...remedialFor.tasks, ...remedialTasks.map((tk, i) => ({
        id: `rem-${Date.now()}-${i}`,
        status: "pending",
        actual_minutes: 0,
        completed_at: null,
        ...tk,
      }))],
    });
    toast.success(t("studyPlan.remedial.inserted"));
    setRemedialFor(null);
    setRemedialTasks(null);
  };

  const replan = async () => {
    setReplanning(true);
    try {
      const { data } = await studyPlanApi.replanSchedule(planId);
      setSchedule(data);
      toast.success(t("studyPlan.schedule.replanned"));
    } catch {
      toast.error(t("studyPlan.schedule.replanFailed"));
    } finally {
      setReplanning(false);
    }
  };

  const exportFile = async (kind) => {
    try {
      if (kind === "pdf") {
        const blob = await studyPlanApi.exportPdf(planId);
        downloadBlob(blob, `${plan?.title || "plan"}.pdf`);
      } else {
        const ics = await studyPlanApi.exportIcs(planId);
        const blob = new Blob([ics], { type: "text/calendar" });
        downloadBlob(blob, `${plan?.title || "plan"}.ics`);
      }
    } catch {
      toast.error(t("studyPlan.export.failed"));
    }
  };

  const daysLeft = useMemo(() => {
    if (!plan?.deadline) return null;
    return Math.ceil((new Date(plan.deadline) - Date.now()) / 864e5);
  }, [plan?.deadline]);

  if (loading) {
    return (
      <div className="w-full min-w-0 rounded-3xl border border-[#E2E8F0] bg-[#F0FDFA] p-5 sm:p-7">
        <div className="w-full animate-pulse space-y-4">
          <div className="h-8 w-64 rounded bg-[#E2E8F0]" />
          <div className="h-40 rounded-2xl bg-white border border-[#E2E8F0]" />
          <div className="h-64 rounded-2xl bg-white border border-[#E2E8F0]" />
        </div>
      </div>
    );
  }
  if (error || !plan) {
    return (
      <div className="w-full min-w-0 rounded-3xl border border-[#E2E8F0] bg-[#F0FDFA] p-5 sm:p-7">
        <Card className="mx-auto max-w-lg p-8 text-center">
          <p className="text-red-600">{error || t("studyPlan.detail.notFound")}</p>
          <Link to="/dashboard/study-plans" className="mt-3 inline-block">
            <Button variant="secondary">{t("studyPlan.detail.backToList")}</Button>
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <motion.div {...PAGE_ENTER} className="w-full min-w-0 rounded-3xl border border-[#E2E8F0] bg-[#F0FDFA] p-5 text-[#1E293B] sm:p-7">
      {/* header */}
      <header className="anim-fade-up mb-5 flex flex-wrap items-center gap-4">
        <ProgressRing percent={plan.progress?.percent ?? 0} size={84} stroke={8} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={plan.title}
              onChange={(e) => sp.renamePlan(e.target.value)}
              className="min-w-[200px] flex-1 sm:max-w-xl rounded-lg bg-transparent px-1 text-xl font-bold text-[#1E293B] focus-visible:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] sm:text-2xl"
              aria-label={t("studyPlan.detail.titleLabel")}
            />
            <Badge tone="indigo">{LANGUAGES.find((l) => l.value === plan.language)?.label || plan.language}</Badge>
            <Badge tone="slate">{plan.level}</Badge>
            {daysLeft !== null && (
              <Badge tone={daysLeft < 0 ? "red" : daysLeft <= 7 ? "amber" : "green"}>
                {daysLeft < 0
                  ? t("studyPlan.detail.overdue", { count: -daysLeft })
                  : t("studyPlan.detail.daysLeft", { count: daysLeft })}
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-[#64748B]">
            {plan.progress?.minutes_done ?? 0}/{plan.progress?.minutes_total ?? 0} {t("studyPlan.detail.minutes")}
            {" · "}
            <span aria-live="polite" className={saveState === "error" ? "text-red-600" : "text-[#64748B]"}>
              {SAVE_LABEL[saveState]}
            </span>
          </p>
        </div>
        <FocusTimer onLog={(mins) => {
          // log against the first pending task of the current topic-less plan
          const firstPending = plan.topics.flatMap((tp) => tp.tasks).find((tk) => tk.status !== "done");
          if (firstPending) sp.patchTask(firstPending.id, { actual_minutes: (firstPending.actual_minutes || 0) + mins });
        }} />
      </header>

      {/* behind-schedule banner */}
      <AnimatePresence>
        {behind > 0 && (
          <motion.div
            {...ALERT_FADE}
            className="mb-4 flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            role="alert"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
            <span className="flex-1">{t("studyPlan.schedule.behindBanner", { count: behind })}</span>
            <Button size="sm" variant="secondary" onClick={replan} disabled={replanning}>
              <RefreshCcw className={`h-3.5 w-3.5 ${replanning ? "animate-spin" : ""}`} />
              {t("studyPlan.schedule.replan")}
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* tabs */}
      <nav className="anim-fade-up mb-4 flex gap-1 overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white p-1" style={{ "--d": "120ms" }} role="tablist">
        {TABS.map(({ id, icon: Icon }) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`relative flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-all duration-200 active:scale-95 ${
              tab === id
                ? "text-white"
                : "text-[#64748B] hover:bg-[#F0FDFA] hover:text-[#1E293B]"
            }`}
          >
            {tab === id && (
              <motion.span
                layoutId="plan-detail-tab-pill"
                transition={SPRING_SNAPPY}
                className="absolute inset-0 rounded-lg bg-[#0F766E] shadow-sm"
              />
            )}
            <Icon className="relative z-10 h-4 w-4 transition-transform duration-300 group-hover:scale-110" />
            <span className="relative z-10">{t(`studyPlan.tabs.${id}`)}</span>
          </button>
        ))}
      </nav>

      <AnimatePresence mode="wait">
        {tab === "plan" && (
          <motion.div
            key="tab-plan"
            {...TAB_PANEL}
            className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12"
          >
            <div className="min-w-0 space-y-4 xl:col-span-8">
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
                <SortableContext items={plan.topics.map((t) => t.id)} strategy={verticalListSortingStrategy}>
                  {plan.topics.map((topic, i) => (
                    <TopicCard
                      key={topic.id}
                      topic={topic}
                      index={i}
                      total={plan.topics.length}
                      plan={plan}
                      onToggleTask={sp.toggleTask}
                      onUpdateTopic={sp.updateTopic}
                      onAddTask={sp.addTask}
                      onRemoveTask={sp.removeTask}
                      onRemoveTopic={sp.removeTopic}
                      onReorderTasks={sp.reorderTasks}
                      onMoveTopic={(from, to) => sp.reorderTopics(from, to)}
                      onQuiz={(tp) => startQuiz(tp, "practice")}
                      onNotes={openNotes}
                      onRemedial={openRemedial}
                    />
                  ))}
                </SortableContext>
              </DndContext>
              <Button variant="secondary" onClick={sp.addTopic}>
                + {t("studyPlan.detail.addTopic")}
              </Button>
            </div>

            <aside className="min-w-0 space-y-4 xl:col-span-4">
              <StreakCard gamification={gamification} />

              <Card className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-[#1E293B]">{t("studyPlan.schedule.today")}</h3>
                  <button
                    type="button"
                    onClick={() => setTab("schedule")}
                    className="text-xs font-semibold text-[#0F766E] hover:underline"
                  >
                    {t("studyPlan.tabs.schedule")} →
                  </button>
                </div>
                {(schedule?.today || []).length === 0 ? (
                  <p className="text-sm text-[#64748B]">{t("studyPlan.schedule.nothingToday")}</p>
                ) : (
                  <ul className="space-y-2">
                    {(schedule?.today || []).slice(0, 5).map((item) => (
                      <li key={item.task_id} className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs sm:text-sm text-[#1E293B]">
                        <p className="font-medium truncate">{item.topic}</p>
                        <p className="text-xs text-[#64748B] truncate">
                          {item.task} · {item.est_minutes} min
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card className="p-4 space-y-3">
                <h3 className="font-semibold text-[#1E293B]">{t("studyPlan.insights.mastery")}</h3>
                <div className="flex flex-wrap gap-2">
                  {plan.topics.map((tp) => (
                    <div key={tp.id} className="flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5">
                      <span className="max-w-36 truncate text-xs font-medium text-[#1E293B]">{tp.title}</span>
                      <MasteryBadge level={tp.mastery} />
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2 pt-1 border-t border-[#E2E8F0]">
                  <Button size="sm" variant="secondary" onClick={() => exportFile("pdf")}>
                    <Download className="h-3.5 w-3.5" /> PDF
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => exportFile("ics")}>
                    <Download className="h-3.5 w-3.5" /> iCal
                  </Button>
                </div>
              </Card>
            </aside>
          </motion.div>
        )}

        {tab === "schedule" && (
          <motion.div
            key="tab-schedule"
            {...TAB_PANEL}
          >
            <ScheduleView schedule={schedule} onReplan={replan} replanning={replanning} />
          </motion.div>
        )}

        {tab === "quizzes" && (
          <motion.div
            key="tab-quizzes"
            {...TAB_PANEL}
          >
            <QuizzesPanel plan={plan} attempts={attempts} onStart={startQuiz} planId={planId} />
          </motion.div>
        )}

        {tab === "flashcards" && (
          <motion.div
            key="tab-flashcards"
            {...TAB_PANEL}
          >
            <FlashcardsPanel plan={plan} planId={planId} />
          </motion.div>
        )}

        {tab === "insights" && (
          <motion.div
            key="tab-insights"
            {...TAB_PANEL}
          >
            <InsightsPanel plan={plan} planId={planId} gamification={gamification} attempts={attempts} onExport={exportFile} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* notes modal */}
      <AnimatePresence>
        {notesFor && (
          <motion.div
            key="notes-modal-backdrop"
            {...MODAL_BACKDROP}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4"
            role="dialog"
            aria-modal="true"
          >
            <motion.div {...MODAL_PANEL} className="w-full max-w-2xl">
              <Card className="max-h-[80vh] w-full overflow-y-auto p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="font-semibold text-[#1E293B]">{t("studyPlan.notes.title", { topic: notesFor.topic.title })}</h3>
                  <Button size="sm" variant="ghost" onClick={() => setNotesFor(null)}>{t("common.close", { defaultValue: "Close" })}</Button>
                </div>
                {notesFor.loading ? (
                  <p className="animate-pulse text-sm text-[#64748B]">{t("studyPlan.notes.generating")}</p>
                ) : notesFor.markdown ? (
                  <div className="prose prose-sm max-w-none text-[#1E293B] [&_code]:rounded [&_code]:bg-[#F0FDFA] [&_code]:px-1 [&_code]:text-[#0F766E]">
                    <ReactMarkdown>{notesFor.markdown}</ReactMarkdown>
                  </div>
                ) : (
                  <p className="text-sm text-[#64748B]">{t("studyPlan.notes.failed")}</p>
                )}
              </Card>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* remedial modal */}
      <AnimatePresence>
        {remedialFor && (
          <motion.div
            key="remedial-modal-backdrop"
            {...MODAL_BACKDROP}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4"
            role="dialog"
            aria-modal="true"
          >
            <motion.div {...MODAL_PANEL} className="w-full max-w-md">
              <Card className="w-full p-5">
                <h3 className="font-semibold text-[#1E293B]">{t("studyPlan.remedial.title", { topic: remedialFor.title })}</h3>
                {!remedialTasks ? (
                  <p className="mt-3 animate-pulse text-sm text-[#64748B]">{t("studyPlan.remedial.generating")}</p>
                ) : (
                  <>
                    <ul className="mt-3 space-y-2 text-sm">
                      {remedialTasks.map((tk, i) => (
                        <li key={i} className="flex items-center gap-2 text-[#1E293B]">
                          <Badge tone="indigo">{tk.type}</Badge>
                          <span className="flex-1">{tk.title}</span>
                          <span className="text-xs text-[#64748B]">{tk.est_minutes} min</span>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-4 flex gap-2">
                      <Button size="sm" onClick={insertRemedial}>{t("studyPlan.remedial.insert")}</Button>
                      <Button size="sm" variant="ghost" onClick={() => { setRemedialFor(null); setRemedialTasks(null); }}>{t("common.cancel")}</Button>
                    </div>
                  </>
                )}
              </Card>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function QuizzesPanel({ plan, attempts, onStart, planId }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [mode, setMode] = useState("practice");
  return (
    <div className="stagger space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="font-semibold text-[#1E293B]">{t("studyPlan.quizzes.newQuiz")}</h3>
          <div className="flex gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-1">
            {["practice", "test"].map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`rounded-md px-3 py-1 text-sm font-medium transition-colors ${mode === m ? "bg-[#0F766E] text-white shadow-sm" : "text-[#64748B] hover:bg-white hover:text-[#1E293B]"}`}
              >
                {t(`studyPlan.quizzes.${m}`)}
              </button>
            ))}
          </div>
          <Button
            size="sm"
            onClick={async () => {
              const { data } = await studyPlanApi.startPlanQuiz(planId, { mode, count: 10 });
              navigate(`/dashboard/study-plans/${planId}/quiz/${data.attempt_id}`);
            }}
          >
            {t("studyPlan.quizzes.wholePlan")}
          </Button>
        </div>
        <p className="mt-2 text-xs text-[#64748B]">
          {mode === "practice" ? t("studyPlan.quizzes.practiceHint") : t("studyPlan.quizzes.testHint")}
        </p>
      </Card>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {plan.topics.map((topic) => (
          <Card key={topic.id} className="flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-medium text-[#1E293B] truncate">{topic.title}</p>
              <div className="mt-1">
                <MasteryBadge level={topic.mastery} />
              </div>
            </div>
            <Button size="sm" variant="secondary" onClick={() => onStart(topic, mode)}>
              {t("studyPlan.quizzes.startTopic")}
            </Button>
          </Card>
        ))}
      </div>

      {attempts.length > 0 && (
        <Card className="p-4">
          <h3 className="mb-2 font-semibold text-[#1E293B]">{t("studyPlan.quizzes.history")}</h3>
          <ul className="stagger space-y-1.5 text-sm">
            {attempts.slice(0, 10).map((a) => (
              <li key={a.id} className="flex items-center gap-3">
                <Badge tone={a.accuracy >= 0.7 ? "green" : a.accuracy >= 0.5 ? "amber" : "red"}>
                  {Math.round(a.accuracy * 100)}%
                </Badge>
                <span className="text-[#64748B]">{a.mode}</span>
                <span className="ml-auto text-xs text-[#64748B]">
                  {a.submitted_at ? new Date(a.submitted_at).toLocaleDateString() : ""}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function FlashcardsPanel({ plan, planId }) {
  const { t } = useTranslation();
  const [cards, setCards] = useState([]);
  const [dueCount, setDueCount] = useState(null);
  const [current, setCurrent] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await studyPlanApi.listFlashcards(planId);
      setCards(data);
      const { data: due } = await studyPlanApi.dueFlashcards();
      setDueCount(due.length);
    } catch { /* ignore */ }
  }, [planId]);

  useEffect(() => { load(); }, [load]);

  const generate = async (topic) => {
    setLoading(true);
    try {
      await studyPlanApi.generateFlashcards(planId, topic.id);
      toast.success(t("studyPlan.flashcards.generated"));
      load();
    } catch {
      toast.error(t("studyPlan.flashcards.generateFailed"));
    } finally {
      setLoading(false);
    }
  };

  const review = async (quality) => {
    const card = cards[current];
    if (!card) return;
    try {
      await studyPlanApi.reviewFlashcard(card.id, quality);
      const next = cards.filter((c) => c.id !== card.id);
      setCards(next);
      setCurrent(0);
      setFlipped(false);
      setDueCount((d) => Math.max(0, (d ?? 1) - 1));
    } catch {
      toast.error(t("studyPlan.flashcards.reviewFailed"));
    }
  };

  return (
    <div className="stagger space-y-4">
      <Card className="flex items-center justify-between p-4">
        <div>
          <h3 className="font-semibold text-[#1E293B]">{t("studyPlan.flashcards.title")}</h3>
          <p className="text-sm text-[#64748B]">
            {dueCount ?? "…"} {t("studyPlan.flashcards.dueToday")}
          </p>
        </div>
      </Card>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {cards.length > 0 && (
          <Card className="w-full p-6 text-center lg:col-span-7">
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              className="min-h-48 w-full rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-6 text-[#1E293B] transition-all duration-200 hover:border-[#0F766E] hover:bg-[#F0FDFA]/60 active:scale-[0.99]"
              aria-label={t("studyPlan.flashcards.flip")}
            >
              <p className="text-base font-medium text-[#1E293B]">{cards[current]?.front}</p>
              <AnimatePresence>
                {flipped && (
                  <motion.p
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2, ease: EASE_OUT }}
                    className="mt-3 border-t border-[#E2E8F0] pt-3 text-sm text-[#64748B]"
                  >
                    {cards[current]?.back}
                  </motion.p>
                )}
              </AnimatePresence>
            </button>
            <AnimatePresence>
              {flipped && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2, ease: EASE_OUT }}
                  className="mt-4 flex flex-wrap justify-center gap-2"
                >
                  {SM2_QUALITIES.map((q) => (
                    <Button key={q.value} size="sm" variant={q.value >= 4 ? "primary" : "secondary"} onClick={() => review(q.value)}>
                      {t(`studyPlan.flashcards.${q.label.toLowerCase()}`, { defaultValue: q.label })}
                    </Button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </Card>
        )}

        <div className={`stagger grid gap-2.5 sm:grid-cols-2 ${cards.length > 0 ? "lg:col-span-5 lg:grid-cols-1" : "lg:col-span-12 md:grid-cols-2 xl:grid-cols-3"}`}>
          {plan.topics.map((topic) => (
            <Card key={topic.id} className="flex items-center justify-between gap-2 p-3.5">
              <span className="min-w-0 truncate text-sm font-medium">{topic.title}</span>
              <Button size="sm" variant="secondary" disabled={loading} onClick={() => generate(topic)}>
                {t("studyPlan.flashcards.generate")}
              </Button>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}

function InsightsPanel({ plan, planId, gamification, attempts, onExport }) {
  const { t } = useTranslation();
  const [versions, setVersions] = useState([]);

  useEffect(() => {
    if (STUDY_PLAN_FLAGS.planVersions) {
      studyPlanApi.listVersions(planId).then(({ data }) => setVersions(data)).catch(() => {});
    }
  }, [planId]);

  const lastResult = attempts[0];

  return (
    <div className="stagger grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
      <div className="min-w-0 space-y-4 lg:col-span-8">
        <StreakCard gamification={gamification} />

        <Card className="p-4">
          <h3 className="mb-3 font-semibold text-[#1E293B]">{t("studyPlan.insights.mastery")}</h3>
          <div className="flex flex-wrap gap-2">
            {plan.topics.map((tp) => (
              <div key={tp.id} className="flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                <span className="max-w-52 truncate text-sm text-[#1E293B]">{tp.title}</span>
                <MasteryBadge level={tp.mastery} />
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="min-w-0 space-y-4 lg:col-span-4">
        {lastResult && (
          <Card className="p-4">
            <h3 className="mb-2 font-semibold text-[#1E293B]">{t("studyPlan.insights.lastQuiz")}</h3>
            <p className="text-sm text-[#64748B]">
              {Math.round((lastResult.accuracy || 0) * 100)}% · {lastResult.total_questions} {t("studyPlan.insights.questions")}
            </p>
            <Link to={`/dashboard/study-plans/${planId}/mistakes`} className="mt-2 inline-block">
              <Button size="sm" variant="secondary">{t("studyPlan.insights.reviewMistakes")}</Button>
            </Link>
          </Card>
        )}

        <Card className="p-4 space-y-2.5">
          <h3 className="font-semibold text-[#1E293B]">{t("studyPlan.export.title", { defaultValue: "Export Plan" })}</h3>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => onExport("pdf")}>
              <Download className="h-3.5 w-3.5" /> PDF
            </Button>
            <Button size="sm" variant="secondary" onClick={() => onExport("ics")}>
              <Download className="h-3.5 w-3.5" /> iCal
            </Button>
          </div>
        </Card>

        {STUDY_PLAN_FLAGS.planVersions && versions.length > 1 && (
          <Card className="p-4">
            <h3 className="mb-2 font-semibold text-[#1E293B]">{t("studyPlan.insights.versions")}</h3>
            <ul className="space-y-1 text-sm">
              {versions.slice(0, 5).map((v) => (
                <li key={v.version} className="flex items-center gap-3 text-[#1E293B]">
                  <span className="font-medium">v{v.version}</span>
                  <span className="min-w-0 flex-1 truncate text-[#64748B]">{v.title}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      await studyPlanApi.restoreVersion(planId, v.version);
                      toast.success(t("studyPlan.insights.restored"));
                      window.location.reload();
                    }}
                  >
                    {t("studyPlan.insights.restore")}
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
