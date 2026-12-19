const TONES = {
  not_started: "slate",
  learning: "amber",
  practicing: "indigo",
  mastered: "green",
};

const LABELS = {
  not_started: "Not started",
  learning: "Learning",
  practicing: "Practicing",
  mastered: "Mastered",
};

export function MasteryBadge({ level = "not_started" }) {
  const tone = TONES[level] || "slate";
  const cls = {
    slate: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
    amber: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
    indigo: "bg-sp-100 text-sp-700 dark:bg-sp-950 dark:text-sp-300",
    green: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  }[tone];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}
      title={`Mastery: ${LABELS[level] || level}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          level === "mastered"
            ? "bg-emerald-500"
            : level === "practicing"
              ? "bg-sp-500"
              : level === "learning"
                ? "bg-amber-500"
                : "bg-slate-400"
        }`}
      />
      {LABELS[level] || level}
    </span>
  );
}
