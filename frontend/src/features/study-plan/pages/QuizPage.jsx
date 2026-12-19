import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { studyPlanApi } from "../api/studyPlanApi";
import { QuizQuestion } from "../components/QuizQuestion";
import { ResultCharts } from "../components/ResultCharts";
import { MasteryBadge } from "../components/MasteryBadge";
import { ProgressRing } from "../components/ProgressRing";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { EASE_OUT, STAGGER_CONTAINER, STAGGER_ITEM, PAGE_ENTER, STEP_VARIANTS } from "../../../lib/motion";

/** Quiz runner: loads an attempt, walks questions, submits, shows results. */
export default function QuizPage() {
  const { planId, attemptId } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(null);
  const [booting, setBooting] = useState(true);
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await studyPlanApi.getAttempt(attemptId);
        setAttempt(data);
      } catch (e) {
        setLoadError(e?.response?.data?.detail?.message || t("studyPlan.quizzes.loadFailed"));
      } finally {
        setBooting(false);
      }
    })();
  }, [attemptId, t]);

  if (booting) {
    return (
      <div className="mx-auto max-w-3xl rounded-3xl border border-[#E2E8F0] bg-[#F0FDFA] p-5 sm:p-7">
        <div className="mx-auto max-w-2xl animate-pulse space-y-4">
          <div className="shimmer h-40 rounded-2xl border border-[#E2E8F0] bg-white" />
          <div className="shimmer h-64 rounded-2xl border border-[#E2E8F0] bg-white" />
        </div>
      </div>
    );
  }
  if (loadError) {
    return (
      <div className="mx-auto max-w-3xl rounded-3xl border border-[#E2E8F0] bg-[#F0FDFA] p-5 sm:p-7">
        <Card className="mx-auto max-w-lg p-8 text-center">
          <p className="text-red-600">{loadError}</p>
        </Card>
      </div>
    );
  }
  if (attempt?.status === "submitted" && attempt.results) {
    return (
      <div className="mx-auto max-w-3xl rounded-3xl border border-[#E2E8F0] bg-[#F0FDFA] p-5 sm:p-7">
        <QuizResults
          result={{
            results: attempt.results,
            accuracy: attempt.results.filter((r) => r.correct).length / Math.max(attempt.results.length, 1),
            correct_count: attempt.results.filter((r) => r.correct).length,
            total_questions: attempt.results.length,
          }}

          onBack={() => navigate(`/dashboard/study-plans/${planId}`)}
        />
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-3xl rounded-3xl border border-[#E2E8F0] bg-[#F0FDFA] p-5 sm:p-7">
      <QuizRunner
        attempt={attempt}

        onBack={() => navigate(`/dashboard/study-plans/${planId}`)}
      />
    </div>
  );
}

/** Inner runner — owns per-question state for a loaded attempt. */
function QuizRunner({ attempt, onBack }) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [feedback, setFeedback] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  const questions = attempt?.questions || [];
  const question = questions[index];
  const isLast = index === questions.length - 1;
  const isPractice = attempt?.mode === "practice";

  const record = (qid, answer, confidence, hintsUsed) =>
    setAnswers((prev) => ({
      ...prev,
      [qid]: { question_id: qid, answer, confidence, hints_used: hintsUsed, time_ms: 0 },
    }));

  const practiceAnswer = async (qid, answer, confidence, hintsUsed) => {
    setBusy(true);
    try {
      const { data } = await studyPlanApi.practiceAnswer(attempt.attempt_id, {
        question_id: qid, answer, confidence, hints_used: hintsUsed, time_ms: 0,
      });
      setFeedback(data);
      record(qid, answer, confidence, hintsUsed);
      return data;
    } finally {
      setBusy(false);
    }
  };

  const next = () => {
    setFeedback(null);
    if (isLast) submit();
    else setIndex((i) => i + 1);
  };

  const submit = async () => {
    setBusy(true);
    try {
      const { data } = await studyPlanApi.submitQuiz(
        attempt.attempt_id,
        Object.values(answers),
      );
      setResult(data);
    } catch {
      toast.error(t("studyPlan.quizzes.submitFailed"));
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return <QuizResults result={result} onBack={onBack} />;
  }

  if (!question) {
    return (
      <Card className="mx-auto max-w-lg p-8 text-center">
        {t("studyPlan.quizzes.empty", { defaultValue: "No questions in this attempt." })}
      </Card>
    );
  }

  return (
    <motion.div {...PAGE_ENTER} className="mx-auto max-w-2xl">
      <div className="mb-4 flex items-center justify-between">
        <Button size="sm" variant="ghost" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" /> {t("common.back", { defaultValue: "Back" })}
        </Button>
        <span className="text-sm font-medium text-[#64748B]">
          {index + 1}/{questions.length} · {attempt.mode}
        </span>
      </div>
      <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-[#E2E8F0]">
        <motion.div
          className="progress-shine h-full rounded-full bg-[#0F766E]"
          initial={false}
          animate={{ width: `${((index + 1) / questions.length) * 100}%` }}
          transition={{ duration: 0.55, ease: EASE_OUT }}
        />
      </div>
      <AnimatePresence mode="wait">
        <motion.div
          key={question.id}
          custom={1}
          variants={STEP_VARIANTS}
          initial="enter"
          animate="center"
          exit="exit"
        >
          <QuizQuestion
            question={question}
            mode={isPractice ? "practice" : "test"}
            feedback={feedback}
            onPracticeAnswer={practiceAnswer}
            onRecord={record}
            onNext={next}
            isLast={isLast}
          />
        </motion.div>
      </AnimatePresence>
      {busy && <p className="mt-2 text-center text-xs text-[#64748B]">{t("common.loading")}</p>}
    </motion.div>
  );
}

export function QuizResults({ result, onBack }) {
  const { t } = useTranslation();
  const r = result || {};
  const results = r.results || [];
  const accuracy = Math.round((r.accuracy ?? 0) * 100);

  return (
    <motion.div
      variants={STAGGER_CONTAINER}
      initial="hidden"
      animate="visible"
      className="mx-auto max-w-3xl space-y-4"
    >
      <motion.div variants={STAGGER_ITEM}>
      <Card className="p-6 text-center">
        <ProgressRing percent={accuracy} size={110} />
        <h2 className="mt-2 text-xl font-bold text-[#1E293B]">{t("studyPlan.results.title")}</h2>
        <p className="text-sm text-[#64748B]">
          {r.correct_count ?? 0}/{r.total_questions ?? results.length}{" "}
          {t("studyPlan.results.correct", { defaultValue: "correct" })}
          {" · "}
          {Math.round((r.time_ms ?? 0) / 1000)}s
          {r.xp_earned ? ` · +${r.xp_earned} XP` : ""}
        </p>
        {r.mastery && (
          <p className="mt-2 flex items-center justify-center gap-2 text-sm">
            {t("studyPlan.results.mastery", { defaultValue: "Mastery" })}{" "}
            <MasteryBadge level={r.mastery} />
          </p>
        )}
        <div className="mt-4 flex justify-center gap-2">
          <Button variant="secondary" onClick={onBack}>
            {t("studyPlan.results.backToPlan", { defaultValue: "Back to plan" })}
          </Button>
        </div>
      </Card>
      </motion.div>

      <motion.div variants={STAGGER_ITEM}>
        <ResultCharts perTopic={r.per_topic || {}} results={results} />
      </motion.div>

      <motion.div variants={STAGGER_ITEM} className="stagger space-y-2">
        {results.map((res, i) => (
          <Card
            key={i}
            interactive
            className={`p-4 ${res.correct ? "" : "border-red-200"}`}
          >
            <div className="flex items-start gap-3">
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs ${
                  res.correct ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"
                }`}
              >
                {res.correct ? "✓" : "✗"}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-[#1E293B]">{res.question?.prompt}</p>
                <p className="mt-1 text-xs text-[#64748B]">
                  {t("studyPlan.results.yourAnswer", { defaultValue: "Your answer" })}:{" "}
                  {JSON.stringify(res.chosen)}
                  {" → "}
                  {t("studyPlan.results.correctAnswer", { defaultValue: "Correct" })}:{" "}
                  {JSON.stringify(res.correct_answer)}
                </p>
                {res.explanation && (
                  <p className="mt-1 text-xs text-[#64748B]">{res.explanation}</p>
                )}
              </div>
            </div>
          </Card>
        ))}
      </motion.div>
    </motion.div>
  );
}
