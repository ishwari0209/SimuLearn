import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, XCircle, ChevronRight, Flag, Bookmark } from "lucide-react";
import { HintPanel, ConfidencePicker } from "./HintPanel";
import { Button } from "./ui/Button";
import { Badge } from "./ui/Badge";
import { ALERT_FADE } from "../../../lib/motion";

/**
 * Renders one quiz question and collects the answer.
 * - practice mode: "Check" calls onPracticeAnswer → instant feedback
 * - test mode: "Next" just records the answer
 */
export function QuizQuestion({ question, mode, onPracticeAnswer, onRecord, onNext, isLast, feedback }) {
  const { t } = useTranslation();
  const [value, setValue] = useState(null);
  const [confidence, setConfidence] = useState("sure");
  const [hintsUsed, setHintsUsed] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [bookmarked, setBookmarked] = useState(false);
  const [checked, setChecked] = useState(false);
  const [localFeedback, setLocalFeedback] = useState(null);
  const shownFeedback = feedback || localFeedback;

  const submit = async () => {
    if (mode === "practice") {
      if (checked) {
        onNext?.(); // advance after feedback was shown
        return;
      }
      const res = await onPracticeAnswer(question.id, value, confidence, hintsUsed);
      if (res) setLocalFeedback(res);
      setChecked(true);
      return res;
    }
    onRecord(question.id, value, confidence, hintsUsed);
    onNext?.();
  };

  const canSubmit = value !== null && value !== "" && !checked;

  return (
    <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 text-[#1E293B] shadow-sm">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Badge tone={question.difficulty === "hard" ? "red" : question.difficulty === "easy" ? "green" : "amber"}>
          {question.difficulty}
        </Badge>
        {question.concept && <Badge tone="slate">{question.concept}</Badge>}
        {question.type !== "mcq" && <Badge tone="indigo">{question.type.replace("_", " ")}</Badge>}
        <button
          type="button"
          onClick={() => setBookmarked((b) => !b)}
          aria-label={t("studyPlan.quizzes.bookmark", { defaultValue: "Bookmark question" })}
          className="ml-auto rounded-md p-1 text-[#64748B] transition-transform duration-200 hover:scale-125 hover:bg-[#F0FDFA] hover:text-amber-600 active:scale-90"
        >
          <Bookmark className={`h-4 w-4 ${bookmarked ? "fill-amber-400 text-amber-500" : ""}`} />
        </button>
      </div>

      <p className="text-base font-medium text-[#1E293B]">{question.prompt}</p>
      {question.code && (
        <pre className="mt-2 overflow-x-auto rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-sm text-[#1E293B]">
          {question.code}
        </pre>
      )}

      <div className="mt-4 space-y-2">
        {question.type === "mcq" || question.type === "multi_select" ? (
          (question.options || []).map((opt, i) => {
            const selected = Array.isArray(value) ? value.includes(i) : value === i;
            return (
              <label
                key={i}
                className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm text-[#1E293B] transition-all duration-200 hover:translate-x-1 active:scale-[0.985] ${
                  selected
                    ? "border-[#0F766E] bg-[#F0FDFA] font-medium shadow-xs"
                    : "border-[#E2E8F0] bg-white hover:border-[#99F6E4] hover:bg-[#F0FDFA]/50"
                }`}
              >
                <input
                  type={question.type === "multi_select" ? "checkbox" : "radio"}
                  name={`q-${question.id}`}
                  checked={selected}
                  onChange={() => {
                    if (question.type === "multi_select") {
                      const cur = Array.isArray(value) ? value : [];
                      setValue(
                        cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i],
                      );
                    } else {
                      setValue(i);
                    }
                  }}
                  className="h-4 w-4 border-[#CBD5E1] accent-[#0F766E]"
                />
                {opt}
              </label>
            );
          })
        ) : question.type === "true_false" ? (
          [true, false].map((v) => (
            <label
              key={String(v)}
              className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm text-[#1E293B] transition-all duration-200 hover:translate-x-1 active:scale-[0.985] ${
                value === v
                  ? "border-[#0F766E] bg-[#F0FDFA] font-medium shadow-xs"
                  : "border-[#E2E8F0] bg-white hover:border-[#99F6E4] hover:bg-[#F0FDFA]/50"
              }`}
            >
              <input
                type="radio"
                name={`q-${question.id}`}
                checked={value === v}
                onChange={() => setValue(v)}
                className="h-4 w-4 border-[#CBD5E1] accent-[#0F766E]"
              />
              {v ? "True" : "False"}
            </label>
          ))
        ) : question.type === "match" ? (
          <p className="text-sm text-[#64748B]">
            {t("studyPlan.quizzes.matchHint", { defaultValue: "Match each item — enter 'left=right' pairs, comma separated." })}
          </p>
        ) : (
          <textarea
            value={value || ""}
            onChange={(e) => setValue(e.target.value)}
            rows={question.type === "short_answer" ? 4 : 2}
            placeholder={
              question.type === "fill_blank"
                ? t("studyPlan.quizzes.blankPlaceholder", { defaultValue: "Type the missing word(s)" })
                : question.type === "code_output"
                  ? t("studyPlan.quizzes.codePlaceholder", { defaultValue: "What does this code output?" })
                  : t("studyPlan.quizzes.answerPlaceholder", { defaultValue: "Your answer" })
            }
            className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#1E293B] placeholder:text-[#64748B]/70 focus-visible:border-[#0F766E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/25"
          />
        )}
        {question.type === "match" && (
          <input
            value={typeof value === "string" ? value : ""}
            onChange={(e) => setValue(e.target.value)}
            placeholder="a=1, b=2"
            className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#1E293B] placeholder:text-[#64748B]/70 focus-visible:border-[#0F766E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/25"
          />
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <ConfidencePicker value={confidence} onChange={setConfidence} />
        <HintPanel
          hints={question.hints || []}
          revealed={revealed}
          onReveal={() => setRevealed(true)}
          onHintsUsed={setHintsUsed}
        />
      </div>

      <AnimatePresence>
        {shownFeedback && (
          <motion.div
            {...ALERT_FADE}
            className={`mt-4 rounded-xl border p-3 text-sm ${
              shownFeedback.correct
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-800"
            }`}
            role="status"
          >
            <div className="flex items-center gap-2 font-medium">
              {shownFeedback.correct ? (
                <CheckCircle2 className="anim-pop h-4 w-4" />
              ) : (
                <XCircle className="anim-shake h-4 w-4" />
              )}
              {shownFeedback.correct ? t("studyPlan.quizzes.correct") : t("studyPlan.quizzes.incorrect")}
            </div>
            <p className="mt-1">{shownFeedback.explanation}</p>
            {!shownFeedback.correct && shownFeedback.correct_answer != null && (
              <p className="mt-1 font-medium">
                {t("studyPlan.quizzes.correctAnswer")}: {String(shownFeedback.correct_answer)}
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mt-4 flex items-center justify-between">
        <Button
          variant="secondary"
          size="sm"
          onClick={async () => {
            await submit();
          }}
          disabled={mode === "practice" ? !checked && !canSubmit : !canSubmit}
        >
          {mode === "practice"
            ? checked
              ? t("studyPlan.quizzes.next", { defaultValue: "Next" })
              : t("studyPlan.quizzes.check", { defaultValue: "Check" })
            : isLast
              ? t("studyPlan.quizzes.finish", { defaultValue: "Finish" })
              : t("studyPlan.quizzes.next", { defaultValue: "Next" })}
          <ChevronRight className="h-4 w-4" />
        </Button>
        {mode === "test" && !isLast && (
          <span className="text-xs text-[#64748B]">
            {t("studyPlan.quizzes.testHint", { defaultValue: "Answers are graded at the end" })}
          </span>
        )}
      </div>
      {/* report bad question (P2-ish, UI only) */}
      <button
        type="button"
        className="mt-2 flex items-center gap-1 text-xs text-[#64748B] hover:text-red-600"
      >
        <Flag className="h-3 w-3" /> {t("studyPlan.quizzes.report", { defaultValue: "Report bad question" })}
      </button>
    </div>
  );
}
