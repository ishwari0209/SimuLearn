import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Lightbulb, Eye } from "lucide-react";
import { Button } from "./ui/Button";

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
    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/40">
      <div className="flex items-center gap-2 font-medium text-amber-800 dark:text-amber-300">
        <Lightbulb className="h-4 w-4" />
        {t("studyPlan.quizzes.hints")}
      </div>
      {level >= 1 && hints[0] && (
        <p className="mt-1 text-amber-900 dark:text-amber-200">{hints[0]}</p>
      )}
      {level >= 2 && hints[1] && (
        <p className="mt-1 text-amber-900 dark:text-amber-200">{hints[1]}</p>
      )}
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
      <span className="text-xs text-slate-500">{t("studyPlan.quizzes.confidence.label", { defaultValue: "Confidence" })}:</span>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
            value === o.value
              ? "bg-sp-600 text-white"
              : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
