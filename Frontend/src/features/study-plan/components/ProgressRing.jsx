import { cn } from "../../../lib/utils";
import { CountUp } from "../../../components/CountUp";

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
          className="stroke-[#E2E8F0]"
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
          className="stroke-[#0F766E] transition-[stroke-dashoffset] duration-1000 ease-out"
        />
      </svg>
      <div className="absolute text-center">
        <div className="text-xl font-bold text-[#1E293B]"><CountUp value={Math.round(percent)} suffix="%" /></div>
        {label && <div className="text-xs text-[#64748B]">{label}</div>}
      </div>
    </div>
  );
}
