import { useCallback, useState } from "react";
import { studyPlanApi } from "../api/studyPlanApi";

/**
 * Quiz session state machine.
 * mode "practice": per-question instant feedback via /answer.
 * mode "test": answers collected locally, graded on /submit.
 */
export function useQuiz() {
  const [attempt, setAttempt] = useState(null); // {attempt_id, mode, questions}
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState({}); // question_id -> AnswerIn-ish
  const [feedback, setFeedback] = useState(null); // practice-mode last result
  const [result, setResult] = useState(null); // submit response
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const start = useCallback(async (startFn, body) => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await startFn(body);
      setAttempt(data);
      setIndex(0);
      setAnswers({});
      setFeedback(null);
      setResult(null);
      return data;
    } catch (e) {
      setError(e?.response?.data?.detail?.message || "Could not start quiz");
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const answerPractice = useCallback(
    async (questionId, answer, confidence, hintsUsed) => {
      const payload = {
        question_id: questionId,
        answer,
        confidence,
        hints_used: hintsUsed,
        time_ms: 0,
      };
      const { data } = await studyPlanApi.practiceAnswer(attempt.attempt_id, payload);
      setFeedback(data);
      setAnswers((prev) => ({ ...prev, [questionId]: payload }));
      return data;
    },
    [attempt],
  );

  const recordAnswer = useCallback(
    (questionId, answer, confidence, hintsUsed) => {
      setAnswers((prev) => ({
        ...prev,
        [questionId]: {
          question_id: questionId,
          answer,
          confidence,
          hints_used: hintsUsed,
          time_ms: 0,
        },
      }));
    },
    [],
  );

  const submit = useCallback(async () => {
    setLoading(true);
    try {
      const list = Object.values(answers);
      const { data } = await studyPlanApi.submitQuiz(attempt.attempt_id, list);
      setResult(data);
      return data;
    } catch (e) {
      setError(e?.response?.data?.detail?.message || "Submit failed");
      return null;
    } finally {
      setLoading(false);
    }
  }, [answers, attempt]);

  const question = attempt?.questions?.[index] || null;
  const total = attempt?.questions?.length || 0;
  const answeredCount = Object.keys(answers).length;

  return {
    attempt,
    index,
    setIndex,
    answers,
    feedback,
    setFeedback,
    result,
    loading,
    error,
    question,
    total,
    answeredCount,
    start,
    answerPractice,
    recordAnswer,
    submit,
  };
}
