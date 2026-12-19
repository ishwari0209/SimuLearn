import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp, Trash2, Check } from "lucide-react";

const TYPE_STYLES = {
  read: "border border-sky-200 bg-sky-50 text-sky-800",
  watch: "border border-teal-200 bg-[#F0FDFA] text-[#0F766E]",
  practice: "border border-emerald-200 bg-emerald-50 text-emerald-800",
  quiz: "border border-amber-200 bg-amber-50 text-amber-800",
  revise: "border border-rose-200 bg-rose-50 text-rose-800",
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
    <li className="group anim-fade-in flex items-start gap-3 rounded-xl px-2.5 py-2 transition-all duration-200 hover:translate-x-1 hover:bg-[#F0FDFA]/80">
      <input
        type="checkbox"
        checked={done}
        onChange={() => onToggle(task.id)}
        aria-label={t("studyPlan.task.toggle", { title: task.title })}
        className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-[#CBD5E1] text-[#0F766E] accent-[#0F766E] focus-visible:ring-2 focus-visible:ring-[#0F766E]"
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${TYPE_STYLES[task.type] || TYPE_STYLES.read}`}
          >
            {task.type}
          </span>
          <span
            className={`text-sm font-medium transition-colors duration-300 ${done ? "text-[#64748B] line-through" : "text-[#1E293B]"}`}
          >
            {task.title}
          </span>
          <span className="text-xs text-[#64748B]">
            {task.est_minutes} min
            {task.actual_minutes ? ` · ${task.actual_minutes}m done` : ""}
          </span>
          {done && <Check className="anim-pop h-3.5 w-3.5 text-emerald-600" aria-hidden />}
        </div>
        {children}
      </div>
      <div className="flex shrink-0 items-center gap-0.5 opacity-60 transition-all duration-200 focus-within:opacity-100 group-hover:opacity-100">
        <button
          type="button"
          onClick={onMoveUp}
          disabled={isFirst}
          aria-label={t("studyPlan.task.moveUp")}
          className="rounded-md p-1 text-[#64748B] transition-all duration-150 hover:scale-110 hover:bg-white hover:text-[#0F766E] active:scale-90 disabled:opacity-30"
        >
          <ArrowUp className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onMoveDown}
          disabled={isLast}
          aria-label={t("studyPlan.task.moveDown")}
          className="rounded-md p-1 text-[#64748B] transition-all duration-150 hover:scale-110 hover:bg-white hover:text-[#0F766E] active:scale-90 disabled:opacity-30"
        >
          <ArrowDown className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onRemove}
          aria-label={t("studyPlan.task.remove")}
          className="rounded-md p-1 text-[#64748B] transition-all duration-150 hover:scale-110 hover:bg-red-50 hover:text-red-600 active:scale-90"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </li>
  );
}
