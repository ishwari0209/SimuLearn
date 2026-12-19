import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { RotateCcw } from "lucide-react";
import { studyPlanApi } from "../api/studyPlanApi";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";

/** Review-mistakes page: all wrong answers across attempts + retry-weak. */
export default function MistakesPage() {
  const { planId } = useParams();
  const { t } = useTranslation();
  const [, setAttempts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [wrong, setWrong] = useState([]);

  useEffect(() => {
    (async () => {
      try {
        // attempts list doesn't include results; fetch each attempt detail
        const { data: list } = await studyPlanApi.listAttempts(planId);
        setAttempts(list);
        const details = await Promise.all(
          list.slice(0, 10).map((a) => studyPlanApi.getAttempt(a.id).then((r) => r.data).catch(() => null)),
        );
        const mistakes = [];
        for (const att of details) {
          for (const res of att?.results || []) {
            if (res.correct === false) mistakes.push({ attemptId: att.attempt_id, ...res });
          }
        }
        setWrong(mistakes);
      } finally {
        setLoading(false);
      }
    })();
  }, [planId]);

  const retryWrong = async () => {
    // start a fresh quiz on the first topic — server generates from weak concepts
    try {
      const { data: plan } = await studyPlanApi.getPlan(planId);
      const topic = plan.topics?.[0];
      if (!topic) return;
      const { data } = await studyPlanApi.startTopicQuiz(planId, topic.id, { mode: "practice", count: 7 });
      window.location.assign(`/dashboard/study-plans/${planId}/quiz/${data.attempt_id}`);
    } catch { /* toast-less fallback */ }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t("studyPlan.mistakes.title")}</h1>
        <div className="flex gap-2">
          <Link to={`/dashboard/study-plans/${planId}`}>
            <Button variant="ghost" size="sm">{t("common.back", { defaultValue: "Back" })}</Button>
          </Link>
          {wrong.length > 0 && (
            <Button size="sm" onClick={retryWrong}>
              <RotateCcw className="h-4 w-4" /> {t("studyPlan.mistakes.retryWrong")}
            </Button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />)}</div>
      ) : wrong.length === 0 ? (
        <Card className="p-10 text-center">
          <p className="font-medium">{t("studyPlan.mistakes.emptyTitle")}</p>
          <p className="mt-1 text-sm text-slate-500">{t("studyPlan.mistakes.emptyBody")}</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {wrong.map((m, i) => (
            <Card key={i} className="p-4">
              <div className="flex items-start gap-3">
                <Badge tone="red">✗</Badge>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{m.question?.prompt}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {t("studyPlan.results.yourAnswer", { defaultValue: "Your answer" })}:{" "}
                    {JSON.stringify(m.chosen)} → {t("studyPlan.results.correctAnswer", { defaultValue: "Correct" })}:{" "}
                    {JSON.stringify(m.correct_answer)}
                  </p>
                  {m.explanation && <p className="mt-1 text-xs text-slate-500">{m.explanation}</p>}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
