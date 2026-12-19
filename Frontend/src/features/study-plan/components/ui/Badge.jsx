import { cn } from "../../../../lib/utils";

const TONES = {
  slate: "border border-[#E2E8F0] bg-[#F8FAFC] text-[#1E293B]",
  indigo: "border border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E]",
  green: "border border-emerald-200 bg-emerald-50 text-emerald-700",
  amber: "border border-amber-200 bg-amber-50 text-amber-800",
  red: "border border-red-200 bg-red-50 text-red-700",
};

export function Badge({ tone = "slate", className = "", ...props }) {
  return (
    <span
      className={cn(
        "anim-pop inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors duration-200",
        TONES[tone] || TONES.slate,
        className,
      )}
      {...props}
    />
  );
}
