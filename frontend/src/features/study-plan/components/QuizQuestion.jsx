import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, XCircle, ChevronRight, Flag, Bookmark } from "lucide-react";
import { HintPanel, ConfidencePicker } from "./HintPanel";
import { Button } from "./ui/Button";
import { Badge } from "./ui/Badge";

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
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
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
          className="ml-auto rounded-md p-1 text-slate-400 hover:text-amber-500"
        >
          <Bookmark className={`h-4 w-4 ${bookmarked ? "fill-amber-400 text-amber-400" : ""}`} />
        </button>
      </div>

      <p className="text-base font-medium text-slate-900 dark:text-slate-100">{question.prompt}</p>
      {question.code && (
        <pre className="mt-2 overflow-x-auto rounded-xl bg-slate-900 p-3 text-sm text-slate-100">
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
                className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm transition-colors ${
                  selected
                    ? "border-sp-500 bg-sp-50 dark:bg-sp-950"
                    : "border-slate-200 hover:border-slate-300 dark:border-slate-700"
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
                  className="h-4 w-4 accent-sp-600"
                />
                {opt}
              </label>
            );
          })
        ) : question.type === "true_false" ? (
          [true, false].map((v) => (
            <label
              key={String(v)}
              className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm ${
                value === v
                  ? "border-sp-500 bg-sp-50 dark:bg-sp-950"
                  : "border-slate-200 dark:border-slate-700"
              }`}
            >
              <input
                type="radio"
                name={`q-${question.id}`}
                checked={value === v}
                onChange={() => setValue(v)}
                className="h-4 w-4 accent-sp-600"
              />
              {v ? "True" : "False"}
            </label>
          ))
        ) : question.type === "match" ? (
          <p className="text-sm text-slate-500">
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
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sp-500 dark:border-slate-700 dark:bg-slate-950"
          />
        )}
        {question.type === "match" && (
          <input
            value={typeof value === "string" ? value : ""}
            onChange={(e) => setValue(e.target.value)}
            placeholder="a=1, b=2"
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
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

      {shownFeedback && (
        <div
          className={`mt-4 rounded-xl p-3 text-sm ${
            shownFeedback.correct
              ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
              : "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200"
          }`}
          role="status"
        >
          <div className="flex items-center gap-2 font-medium">
            {shownFeedback.correct ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : (
              <XCircle className="h-4 w-4" />
            )}
            {shownFeedback.correct ? t("studyPlan.quizzes.correct") : t("studyPlan.quizzes.incorrect")}
          </div>
          <p className="mt-1">{shownFeedback.explanation}</p>
          {!shownFeedback.correct && shownFeedback.correct_answer != null && (
            <p className="mt-1 font-medium">
              {t("studyPlan.quizzes.correctAnswer")}: {String(shownFeedback.correct_answer)}
            </p>
          )}
        </div>
      )}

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
          <span className="text-xs text-slate-400">
            {t("studyPlan.quizzes.testHint", { defaultValue: "Answers are graded at the end" })}
          </span>
        )}
      </div>
      {/* report bad question (P2-ish, UI only) */}
      <button
        type="button"
        className="mt-2 flex items-center gap-1 text-xs text-slate-400 hover:text-red-500"
      >
        <Flag className="h-3 w-3" /> {t("studyPlan.quizzes.report", { defaultValue: "Report bad question" })}
      </button>
    </div>
  );
}

