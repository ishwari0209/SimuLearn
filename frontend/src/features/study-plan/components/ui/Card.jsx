import { cn } from "../../../../lib/utils";

export function Card({ className = "", interactive = false, ...props }) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-[#E2E8F0] bg-white text-[#1E293B] shadow-sm transition-[box-shadow,border-color,transform] duration-300",
        interactive && "card-interactive",
        className,
      )}
      {...props}
    />
  );
}
