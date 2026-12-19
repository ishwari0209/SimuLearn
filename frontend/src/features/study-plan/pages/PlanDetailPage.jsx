import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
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
      <div className="mx-auto max-w-4xl animate-pulse space-y-4">
        <div className="h-8 w-64 rounded bg-slate-200 dark:bg-slate-800" />
        <div className="h-40 rounded-2xl bg-slate-100 dark:bg-slate-800" />
        <div className="h-64 rounded-2xl bg-slate-100 dark:bg-slate-800" />
      </div>
    );
  }
  if (error || !plan) {
    return (
      <Card className="mx-auto max-w-lg p-8 text-center">
        <p className="text-red-500">{error || t("studyPlan.detail.notFound")}</p>
        <Link to="/dashboard/study-plans" className="mt-3 inline-block">
          <Button variant="secondary">{t("studyPlan.detail.backToList")}</Button>
        </Link>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-5xl">
      {/* header */}
      <header className="mb-5 flex flex-wrap items-center gap-4">
        <ProgressRing percent={plan.progress?.percent ?? 0} size={84} stroke={8} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={plan.title}
              onChange={(e) => sp.renamePlan(e.target.value)}
              className="w-full max-w-md rounded-lg bg-transparent px-1 text-xl font-bold focus-visible:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sp-500 dark:focus-visible:bg-slate-800 sm:text-2xl"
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
          <p className="mt-1 text-sm text-slate-500">
            {plan.progress?.minutes_done ?? 0}/{plan.progress?.minutes_total ?? 0} {t("studyPlan.detail.minutes")}
            {" · "}
            <span aria-live="polite" className={saveState === "error" ? "text-red-500" : "text-slate-400"}>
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
      {behind > 0 && (
        <div className="mb-4 flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200" role="alert">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span className="flex-1">{t("studyPlan.schedule.behindBanner", { count: behind })}</span>
          <Button size="sm" variant="secondary" onClick={replan} disabled={replanning}>
            <RefreshCcw className={`h-3.5 w-3.5 ${replanning ? "animate-spin" : ""}`} />
            {t("studyPlan.schedule.replan")}
          </Button>
        </div>
      )}

      {/* tabs */}
      <nav className="mb-4 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="tablist">
        {TABS.map(({ id, icon: Icon }) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${
              tab === id
                ? "bg-white text-sp-700 shadow-sm dark:bg-slate-900 dark:text-sp-300"
                : "text-slate-500 hover:text-slate-700 dark:text-slate-400"
            }`}
          >
            <Icon className="h-4 w-4" /> {t(`studyPlan.tabs.${id}`)}
          </button>
        ))}
      </nav>

      {tab === "plan" && (
        <div className="space-y-4">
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
      )}

      {tab === "schedule" && (
        <ScheduleView schedule={schedule} onReplan={replan} replanning={replanning} />
      )}

      {tab === "quizzes" && <QuizzesPanel plan={plan} attempts={attempts} onStart={startQuiz} planId={planId} />}

      {tab === "flashcards" && (
        <FlashcardsPanel plan={plan} planId={planId} />
      )}

      {tab === "insights" && <InsightsPanel plan={plan} planId={planId} gamification={gamification} attempts={attempts} onExport={exportFile} />}

      {/* notes modal */}
      {notesFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <Card className="max-h-[80vh] w-full max-w-2xl overflow-y-auto p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-semibold">{t("studyPlan.notes.title", { topic: notesFor.topic.title })}</h3>
              <Button size="sm" variant="ghost" onClick={() => setNotesFor(null)}>{t("common.close", { defaultValue: "Close" })}</Button>
            </div>
            {notesFor.loading ? (
              <p className="animate-pulse text-sm text-slate-500">{t("studyPlan.notes.generating")}</p>
            ) : notesFor.markdown ? (
              <div className="prose prose-sm max-w-none dark:prose-invert">
                <ReactMarkdown>{notesFor.markdown}</ReactMarkdown>
              </div>
            ) : (
              <p className="text-sm text-slate-500">{t("studyPlan.notes.failed")}</p>
            )}
          </Card>
        </div>
      )}

      {/* remedial modal */}
      {remedialFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <Card className="w-full max-w-md p-5">
            <h3 className="font-semibold">{t("studyPlan.remedial.title", { topic: remedialFor.title })}</h3>
            {!remedialTasks ? (
              <p className="mt-3 animate-pulse text-sm text-slate-500">{t("studyPlan.remedial.generating")}</p>
            ) : (
              <>
                <ul className="mt-3 space-y-2 text-sm">
                  {remedialTasks.map((tk, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <Badge tone="indigo">{tk.type}</Badge>
                      <span className="flex-1">{tk.title}</span>
                      <span className="text-xs text-slate-400">{tk.est_minutes} min</span>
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
        </div>
      )}
    </div>
  );
}

function QuizzesPanel({ plan, attempts, onStart, planId }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [mode, setMode] = useState("practice");
  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="font-semibold">{t("studyPlan.quizzes.newQuiz")}</h3>
          <div className="flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {["practice", "test"].map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`rounded-md px-3 py-1 text-sm ${mode === m ? "bg-white font-medium shadow-sm dark:bg-slate-900" : "text-slate-500"}`}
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
        <p className="mt-2 text-xs text-slate-400">
          {mode === "practice" ? t("studyPlan.quizzes.practiceHint") : t("studyPlan.quizzes.testHint")}
        </p>
      </Card>

      {plan.topics.map((topic) => (
        <Card key={topic.id} className="flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1">
            <p className="font-medium">{topic.title}</p>
            <p className="text-xs text-slate-400">
              <MasteryBadge level={topic.mastery} />
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => onStart(topic, mode)}>
            {t("studyPlan.quizzes.startTopic")}
          </Button>
        </Card>
      ))}

      {attempts.length > 0 && (
        <Card className="p-4">
          <h3 className="mb-2 font-semibold">{t("studyPlan.quizzes.history")}</h3>
          <ul className="space-y-1 text-sm">
            {attempts.slice(0, 10).map((a) => (
              <li key={a.id} className="flex items-center gap-3">
                <Badge tone={a.accuracy >= 0.7 ? "green" : a.accuracy >= 0.5 ? "amber" : "red"}>
                  {Math.round(a.accuracy * 100)}%
                </Badge>
                <span className="text-slate-500">{a.mode}</span>
                <span className="ml-auto text-xs text-slate-400">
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
    <div className="space-y-4">
      <Card className="flex items-center justify-between p-4">
        <div>
          <h3 className="font-semibold">{t("studyPlan.flashcards.title")}</h3>
          <p className="text-sm text-slate-500">
            {dueCount ?? "…"} {t("studyPlan.flashcards.dueToday")}
          </p>
        </div>
      </Card>

      {cards.length > 0 && (
        <Card className="mx-auto max-w-xl p-6 text-center">
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            className="min-h-40 w-full rounded-2xl border border-slate-200 bg-slate-50 p-6 dark:border-slate-700 dark:bg-slate-800"
            aria-label={t("studyPlan.flashcards.flip")}
          >
            <p className="font-medium">{cards[current]?.front}</p>
            {flipped && <p className="mt-3 text-sm text-slate-500">{cards[current]?.back}</p>}
          </button>
          {flipped && (
            <div className="mt-4 flex justify-center gap-2">
              {SM2_QUALITIES.map((q) => (
                <Button key={q.value} size="sm" variant={q.value >= 4 ? "primary" : "secondary"} onClick={() => review(q.value)}>
                  {t(`studyPlan.flashcards.${q.label.toLowerCase()}`, { defaultValue: q.label })}
                </Button>
              ))}
            </div>
          )}
        </Card>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        {plan.topics.map((topic) => (
          <Card key={topic.id} className="flex items-center justify-between p-3">
            <span className="truncate text-sm font-medium">{topic.title}</span>
            <Button size="sm" variant="secondary" disabled={loading} onClick={() => generate(topic)}>
              {t("studyPlan.flashcards.generate")}
            </Button>
          </Card>
        ))}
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
    <div className="space-y-4">
      <StreakCard gamification={gamification} />

      <Card className="p-4">
        <h3 className="mb-3 font-semibold">{t("studyPlan.insights.mastery")}</h3>
        <div className="flex flex-wrap gap-2">
          {plan.topics.map((tp) => (
            <div key={tp.id} className="flex items-center gap-2 rounded-xl border border-slate-100 px-3 py-2 dark:border-slate-800">
              <span className="max-w-40 truncate text-sm">{tp.title}</span>
              <MasteryBadge level={tp.mastery} />
            </div>
          ))}
        </div>
      </Card>

      {lastResult && (
        <Card className="p-4">
          <h3 className="mb-2 font-semibold">{t("studyPlan.insights.lastQuiz")}</h3>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {Math.round((lastResult.accuracy || 0) * 100)}% · {lastResult.total_questions} {t("studyPlan.insights.questions")}
          </p>
          <Link to={`/dashboard/study-plans/${planId}/mistakes`} className="mt-2 inline-block">
            <Button size="sm" variant="secondary">{t("studyPlan.insights.reviewMistakes")}</Button>
          </Link>
        </Card>
      )}

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => onExport("pdf")}>
          <Download className="h-3.5 w-3.5" /> PDF
        </Button>
        <Button size="sm" variant="secondary" onClick={() => onExport("ics")}>
          <Download className="h-3.5 w-3.5" /> iCal
        </Button>
      </div>

      {STUDY_PLAN_FLAGS.planVersions && versions.length > 1 && (
        <Card className="p-4">
          <h3 className="mb-2 font-semibold">{t("studyPlan.insights.versions")}</h3>
          <ul className="space-y-1 text-sm">
            {versions.slice(0, 5).map((v) => (
              <li key={v.version} className="flex items-center gap-3">
                <span>v{v.version}</span>
                <span className="text-slate-400">{v.title}</span>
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
  );
}
