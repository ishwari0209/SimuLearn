import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp, Trash2, Check } from "lucide-react";

const TYPE_STYLES = {
  read: "bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300",
  watch: "bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300",
  practice: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  quiz: "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
  revise: "bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300",
};

/**
 * A single task row. Checkbox toggles completion; keyboard-accessible;
 * parent supplies move up/down for accessible reordering.
 */
export function TaskItem({
  task,
  onToggle,
  onRemove,
  onMoveUp,
  onMoveDown,
  isFirst,
  isLast,
  children,
}) {
  const { t } = useTranslation();
  const done = task.status === "done";
  return (
    <li className="group flex items-start gap-3 rounded-xl px-2 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/50">
      <input
        type="checkbox"
        checked={done}
        onChange={() => onToggle(task.id)}
        aria-label={t("studyPlan.task.toggle", { title: task.title })}
        className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 text-sp-600 accent-sp-600 focus-visible:ring-2 focus-visible:ring-sp-500"
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${TYPE_STYLES[task.type] || TYPE_STYLES.read}`}
          >
            {task.type}
          </span>
          <span
            className={`text-sm ${done ? "text-slate-400 line-through" : "text-slate-800 dark:text-slate-200"}`}
          >
            {task.title}
          </span>
          <span className="text-xs text-slate-400">
            {task.est_minutes} min
            {task.actual_minutes ? ` · ${task.actual_minutes}m done` : ""}
          </span>
          {done && <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden />}
        </div>
        {children}
      </div>
      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
        <button
          type="button"
          onClick={onMoveUp}
          disabled={isFirst}
          aria-label={t("studyPlan.task.moveUp")}
          className="rounded-md p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-600 disabled:opacity-30 dark:hover:bg-slate-700"
        >
          <ArrowUp className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onMoveDown}
          disabled={isLast}
          aria-label={t("studyPlan.task.moveDown")}
          className="rounded-md p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-600 disabled:opacity-30 dark:hover:bg-slate-700"
        >
          <ArrowDown className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onRemove}
          aria-label={t("studyPlan.task.remove")}
          className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </li>
  );
}
