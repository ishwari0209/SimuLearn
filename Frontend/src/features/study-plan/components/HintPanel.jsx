import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import { Lightbulb, Eye } from "lucide-react";
import { Button } from "./ui/Button";
import { COLLAPSE_PANEL } from "../../../lib/motion";

/** Progressive hints: hint1 → hint2 → reveal answer (practice mode). */
export function HintPanel({ hints = [], revealed, onReveal, onHintsUsed }) {
  const { t } = useTranslation();
  const [level, setLevelState] = useState(0); // 0 none, 1 hint1, 2 hint2
  const setLevel = (fn) =>
    setLevelState((l) => {
      const next = typeof fn === "function" ? fn(l) : fn;
      onHintsUsed?.(next);
      return next;
    });

  if (!hints.length) return null;

  return (
    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
      <div className="flex items-center gap-2 font-medium text-amber-800">
        <Lightbulb className="h-4 w-4" />
        {t("studyPlan.quizzes.hints")}
      </div>
      <AnimatePresence initial={false}>
        {level >= 1 && hints[0] && (
          <motion.p key="hint-1" {...COLLAPSE_PANEL} className="mt-1 text-amber-900">
            {hints[0]}
          </motion.p>
        )}
        {level >= 2 && hints[1] && (
          <motion.p key="hint-2" {...COLLAPSE_PANEL} className="mt-1 text-amber-900">
            {hints[1]}
          </motion.p>
        )}
      </AnimatePresence>
      <div className="mt-2 flex gap-2">
        {level < hints.length && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setLevel((l) => l + 1)}
          >
            {t("studyPlan.quizzes.nextHint")}
          </Button>
        )}
        {!revealed && (
          <Button size="sm" variant="ghost" onClick={onReveal}>
            <Eye className="h-3.5 w-3.5" /> {t("studyPlan.quizzes.reveal")}
          </Button>
        )}
      </div>
      {/* hints used is reported to the parent via onHintsUsed */}
    </div>
  );
}

/** Guess / Sure / Very sure picker used before submitting an answer. */
export function ConfidencePicker({ value, onChange }) {
  const { t } = useTranslation();
  const options = [
    { value: "guess", label: t("studyPlan.quizzes.confidence.guess", { defaultValue: "Guess" }) },
    { value: "sure", label: t("studyPlan.quizzes.confidence.sure", { defaultValue: "Sure" }) },
    { value: "very_sure", label: t("studyPlan.quizzes.confidence.verySure", { defaultValue: "Very sure" }) },
  ];
  return (
    <div className="flex items-center gap-2" role="radiogroup" aria-label={t("studyPlan.quizzes.confidence.label", { defaultValue: "Confidence" })}>
      <span className="text-xs font-medium text-[#64748B]">{t("studyPlan.quizzes.confidence.label", { defaultValue: "Confidence" })}:</span>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-full px-3 py-1 text-xs font-medium transition-all duration-200 active:scale-95 ${
            value === o.value
              ? "bg-[#0F766E] text-white shadow-sm"
              : "border border-[#E2E8F0] bg-white text-[#64748B] hover:border-[#99F6E4] hover:bg-[#F0FDFA] hover:text-[#0F766E]"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
