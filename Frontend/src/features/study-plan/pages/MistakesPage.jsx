import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { RotateCcw } from "lucide-react";
import { studyPlanApi } from "../api/studyPlanApi";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";
import { PAGE_ENTER, STAGGER_CONTAINER, STAGGER_ITEM } from "../../../lib/motion";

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
    <motion.div {...PAGE_ENTER} className="w-full min-w-0 rounded-3xl border border-[#E2E8F0] bg-[#F0FDFA] p-5 text-[#1E293B] sm:p-7">
      <div className="anim-fade-up mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-[#1E293B]">{t("studyPlan.mistakes.title")}</h1>
        <div className="flex gap-2">
          <Link to={`/dashboard/study-plans/${planId}`}>
            <Button variant="ghost" size="sm">{t("common.back", { defaultValue: "Back" })}</Button>
          </Link>
          {wrong.length > 0 && (
            <Button size="sm" className="group" onClick={retryWrong}>
              <RotateCcw className="h-4 w-4 transition-transform duration-500 group-hover:-rotate-180" /> {t("studyPlan.mistakes.retryWrong")}
            </Button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="shimmer h-20 animate-pulse rounded-2xl border border-[#E2E8F0] bg-white" />)}</div>
      ) : wrong.length === 0 ? (
        <Card className="anim-scale-in p-10 text-center">
          <p className="font-medium text-[#1E293B]">{t("studyPlan.mistakes.emptyTitle")}</p>
          <p className="mt-1 text-sm text-[#64748B]">{t("studyPlan.mistakes.emptyBody")}</p>
        </Card>
      ) : (
        <motion.div
          variants={STAGGER_CONTAINER}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-1 gap-4 lg:grid-cols-2"
        >
          {wrong.map((m, i) => (
            <motion.div key={i} variants={STAGGER_ITEM}>
            <Card interactive className="p-4">
              <div className="flex items-start gap-3">
                <Badge tone="red">✗</Badge>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-[#1E293B]">{m.question?.prompt}</p>
                  <p className="mt-1 text-xs text-[#64748B]">
                    {t("studyPlan.results.yourAnswer", { defaultValue: "Your answer" })}:{" "}
                    {JSON.stringify(m.chosen)} → {t("studyPlan.results.correctAnswer", { defaultValue: "Correct" })}:{" "}
                    {JSON.stringify(m.correct_answer)}
                  </p>
                  {m.explanation && <p className="mt-1 text-xs text-[#64748B]">{m.explanation}</p>}
                </div>
              </div>
            </Card>
            </motion.div>
          ))}
        </motion.div>
      )}
    </motion.div>
  );
}
