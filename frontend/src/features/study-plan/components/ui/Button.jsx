import { motion } from "framer-motion";
import { cn } from "../../../../lib/utils";
import { BUTTON_MOTION } from "../../../../lib/motion";

const VARIANTS = {
  primary:
    "bg-[#0F766E] text-white hover:bg-[#115E59] hover:shadow-lg hover:shadow-teal-700/30 focus-visible:ring-[#0F766E] shadow-sm",
  secondary:
    "border border-[#E2E8F0] bg-white text-[#1E293B] hover:border-[#99F6E4] hover:bg-[#F0FDFA] hover:text-[#0F766E] focus-visible:ring-[#0F766E]",
  ghost:
    "text-[#1E293B] hover:bg-[#F0FDFA] hover:text-[#0F766E] focus-visible:ring-[#0F766E]",
  danger:
    "border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 focus-visible:ring-red-500",
};

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  disabled,
  ...props
}) {
  const sizes = {
    sm: "px-3 py-1.5 text-xs",
    md: "px-4 py-2 text-sm",
    lg: "px-5 py-2.5 text-base",
  };
  return (
    <motion.button
      {...(disabled ? {} : BUTTON_MOTION)}
      disabled={disabled}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-[background-color,border-color,color,box-shadow,opacity] duration-200 ease-out",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-white",
        "disabled:cursor-not-allowed disabled:opacity-50",
        VARIANTS[variant] || VARIANTS.primary,
        sizes[size],
        className,
      )}
      {...props}
    />
  );
}
