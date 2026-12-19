import { cn } from "../../../lib/utils";

/** Circular progress ring with ARIA attributes. */
export function ProgressRing({
  percent = 0,
  size = 120,
  stroke = 10,
  label,
  className = "",
}) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.min(100, Math.max(0, percent)) / 100);
  return (
    <div
      className={cn("relative inline-flex items-center justify-center", className)}
      role="progressbar"
      aria-valuenow={Math.round(percent)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label || "Progress"}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          className="stroke-slate-200 dark:stroke-slate-700"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="stroke-sp-600 transition-all duration-700 dark:stroke-sp-400"
        />
      </svg>
      <div className="absolute text-center">
        <div className="text-xl font-bold">{Math.round(percent)}%</div>
        {label && <div className="text-xs text-slate-500">{label}</div>}
      </div>
    </div>
  );
}
