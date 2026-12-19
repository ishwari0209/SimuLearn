import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  MessageCircleQuestion,
  NotebookPen,
  Plus,
  Stethoscope,
  Trash2,
  Video,
} from "lucide-react";
import { MasteryBadge } from "./MasteryBadge";
import { TaskItem } from "./TaskItem";
import { Button } from "./ui/Button";
import { Badge } from "./ui/Badge";
import { inputCls } from "./ui/Field";
import { TASK_TYPES } from "../constants";
import { STUDY_PLAN_FLAGS } from "../flags";
import { chatbotLink, videoLink } from "../integrations/chatbotLink";
import { Link } from "react-router-dom";

const DIFF_TONE = { easy: "green", medium: "amber", hard: "red" };

/**
 * One topic card: editable title/summary, sortable task list, mastery badge,
 * and action links (quiz, notes, remedial, AI/video deep links).
 */
export function TopicCard({
  topic,
  index,
  total,
  plan,
  onToggleTask,
  onUpdateTopic,
  onAddTask,
  onRemoveTask,
  onRemoveTopic,
  onReorderTasks,
  onMoveTopic,
  onQuiz,
  onNotes,
  onRemedial,
}) {
  const { t } = useTranslation();
  const [adding, setAdding] = useState(false);
  const [newTask, setNewTask] = useState({ type: "read", title: "", est_minutes: 20 });
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: topic.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
  };

  const doneTasks = topic.tasks.filter((tk) => tk.status === "done").length;
  const pct = topic.tasks.length
    ? Math.round((doneTasks / topic.tasks.length) * 100)
    : 0;

  const submitTask = () => {
    if (!newTask.title.trim()) return;
    onAddTask(topic.id, {
      type: newTask.type,
      title: newTask.title.trim(),
      est_minutes: Number(newTask.est_minutes) || 20,
    });
    setNewTask({ type: "read", title: "", est_minutes: 20 });
    setAdding(false);
  };

  return (
    <article
      ref={setNodeRef}
      style={style}
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      aria-label={t("studyPlan.topic.card", { title: topic.title })}
    >
      <header className="mb-3 flex items-start gap-2">
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={t("studyPlan.topic.drag")}
          className="mt-1 cursor-grab rounded-md p-1 text-slate-300 hover:bg-slate-100 hover:text-slate-500 dark:hover:bg-slate-800"
        >
          <GripVertical className="h-4 w-4" />
        </button>
        <div className="min-w-0 flex-1">
          <input
            value={topic.title}
            onChange={(e) => onUpdateTopic(topic.id, { title: e.target.value })}
            aria-label={t("studyPlan.topic.titleLabel")}
            className="w-full rounded-lg bg-transparent px-1 py-0.5 text-base font-semibold text-slate-900 focus-visible:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sp-500 dark:text-slate-100 dark:focus-visible:bg-slate-800"
          />
          <textarea
            value={topic.summary}
            onChange={(e) => onUpdateTopic(topic.id, { summary: e.target.value })}
            rows={2}
            aria-label={t("studyPlan.topic.summaryLabel")}
            placeholder={t("studyPlan.topic.summaryPlaceholder")}
            className="mt-1 w-full resize-none rounded-lg bg-transparent px-1 text-sm text-slate-500 focus-visible:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sp-500 dark:focus-visible:bg-slate-800"
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge tone={DIFF_TONE[topic.difficulty] || "slate"}>
              {topic.difficulty}
            </Badge>
            <Badge tone="slate">{topic.est_minutes} min</Badge>
            <MasteryBadge level={topic.mastery} />
            {topic.source_pages?.length > 0 && (
              <Badge tone="indigo">
                {t("studyPlan.topic.pages", { pages: topic.source_pages.join(", ") })}
              </Badge>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => onMoveTopic(index, index - 1)}
            disabled={index === 0}
            aria-label={t("studyPlan.topic.moveUp")}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onMoveTopic(index, index + 1)}
            disabled={index === total - 1}
            aria-label={t("studyPlan.topic.moveDown")}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onRemoveTopic(topic.id)}
            aria-label={t("studyPlan.topic.remove")}
            className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* topic progress */}
      <div
        className="mb-2 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={t("studyPlan.topic.progress", { title: topic.title })}
      >
        <div
          className="h-full rounded-full bg-sp-500 transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>

      <ul className="space-y-0.5">
        {topic.tasks.map((task, i) => (
          <TaskItem
            key={task.id}
            task={task}
            isFirst={i === 0}
            isLast={i === topic.tasks.length - 1}
            onToggle={() => onToggleTask(topic.id, task.id)}
            onRemove={() => onRemoveTask(topic.id, task.id)}
            onMoveUp={() => onReorderTasks(topic.id, i, i - 1)}
            onMoveDown={() => onReorderTasks(topic.id, i, i + 1)}
          />
        ))}
      </ul>

      {adding ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-2 dark:bg-slate-800/50">
          <select
            value={newTask.type}
            onChange={(e) => setNewTask({ ...newTask, type: e.target.value })}
            aria-label={t("studyPlan.task.typeLabel")}
            className={inputCls + " w-auto"}
          >
            {TASK_TYPES.map((tt) => (
              <option key={tt} value={tt}>
                {tt}
              </option>
            ))}
          </select>
          <input
            value={newTask.title}
            onChange={(e) => setNewTask({ ...newTask, title: e.target.value })}
            placeholder={t("studyPlan.task.titlePlaceholder")}
            aria-label={t("studyPlan.task.titleLabel")}
            className={inputCls + " flex-1"}
          />
          <input
            type="number"
            min={5}
            max={240}
            value={newTask.est_minutes}
            onChange={(e) => setNewTask({ ...newTask, est_minutes: e.target.value })}
            aria-label={t("studyPlan.task.minutesLabel")}
            className={inputCls + " w-20"}
          />
          <Button size="sm" onClick={submitTask}>
            {t("common.add", { defaultValue: "Add" })}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setAdding(false)}>
            {t("common.cancel")}
          </Button>
        </div>
      ) : (
        <Button size="sm" variant="secondary" className="mt-2" onClick={() => setAdding(true)}>
          <Plus className="h-3.5 w-3.5" /> {t("studyPlan.task.add")}
        </Button>
      )}

      <footer className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
        <Button size="sm" variant="secondary" onClick={() => onQuiz(topic)}>
          <MessageCircleQuestion className="h-3.5 w-3.5" /> {t("studyPlan.quizzes.startTopic")}
        </Button>
        {STUDY_PLAN_FLAGS.flashcards && (
          <Button size="sm" variant="secondary" onClick={() => onNotes(topic)}>
            <NotebookPen className="h-3.5 w-3.5" /> {t("studyPlan.notes.cheatSheet")}
          </Button>
        )}
        {STUDY_PLAN_FLAGS.remedialPlan && (
          <Button size="sm" variant="secondary" onClick={() => onRemedial(topic)}>
            <Stethoscope className="h-3.5 w-3.5" /> {t("studyPlan.remedial.button")}
          </Button>
        )}
        {STUDY_PLAN_FLAGS.deepLinks && (
          <>
            <Link to={chatbotLink({ topic: topic.title, language: plan?.language })}>
              <Button size="sm" variant="ghost">
                <MessageCircleQuestion className="h-3.5 w-3.5" /> {t("studyPlan.links.askAI")}
              </Button>
            </Link>
            <Link to={videoLink({ topic: topic.title, level: plan?.level, language: plan?.language })}>
              <Button size="sm" variant="ghost">
                <Video className="h-3.5 w-3.5" /> {t("studyPlan.links.makeVideo")}
              </Button>
            </Link>
          </>
        )}
      </footer>
    </article>
  );
}
