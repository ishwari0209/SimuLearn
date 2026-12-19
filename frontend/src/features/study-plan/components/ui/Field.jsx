import { cn } from "../../../../lib/utils";

export function Field({ label, hint, error, children, className = "" }) {
  return (
    <label className={cn("block", className)}>
      {label && (
        <span className="mb-1.5 block text-sm font-medium text-[#1E293B]">
          {label}
        </span>
      )}
      {children}
      {hint && !error && (
        <span className="mt-1 block text-xs text-[#64748B]">{hint}</span>
      )}
      {error && (
        <span className="anim-fade-up anim-shake mt-1 block text-xs text-red-600" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}

export const inputCls =
  "w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#1E293B] transition-[border-color,box-shadow] duration-200 hover:border-[#99F6E4] " +
  "placeholder:text-[#64748B]/70 focus-visible:border-[#0F766E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/25";
