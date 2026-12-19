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
    slate: "border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]",
    amber: "border border-amber-200 bg-amber-50 text-amber-800",
    indigo: "border border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E]",
    green: "border border-emerald-200 bg-emerald-50 text-emerald-700",
  }[tone];
  return (
    <span
      className={`anim-pop inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}
      title={`Mastery: ${LABELS[level] || level}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          level === "mastered" || level === "learning" ? "anim-pulse-ring " : ""
        }${
          level === "mastered"
            ? "bg-emerald-600"
            : level === "practicing"
              ? "bg-[#0F766E]"
              : level === "learning"
                ? "bg-amber-500"
                : "bg-[#64748B]"
        }`}
      />
      {LABELS[level] || level}
    </span>
  );
}
