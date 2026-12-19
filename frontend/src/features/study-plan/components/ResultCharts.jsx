import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, RadarChart, PolarGrid, PolarAngleAxis, Radar } from "recharts";
import { useTranslation } from "react-i18next";

/** Per-concept score breakdown + confidence-vs-correctness insight. */
export function ResultCharts({ perTopic = {}, results = [] }) {
  const { t } = useTranslation();
  const conceptData = Object.entries(perTopic).map(([name, score]) => ({
    concept: name.length > 18 ? name.slice(0, 18) + "…" : name,
    score: Math.round(score * 100),
  }));

  const confidentWrong = results.filter(
    (r) => !r.correct && (r.confidence === "sure" || r.confidence === "very_sure"),
  ).length;
  const guessedRight = results.filter(
    (r) => r.correct && r.confidence === "guess",
  ).length;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h4 className="mb-2 text-sm font-semibold">{t("studyPlan.results.perConcept", { defaultValue: "Per-concept score" })}</h4>
        {conceptData.length ? (
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={conceptData}>
              <XAxis dataKey="concept" tick={{ fontSize: 11 }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="score" fill="#6366f1" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <p className="text-sm text-slate-500">{t("studyPlan.results.noData", { defaultValue: "No data" })}</p>
        )}
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h4 className="mb-2 text-sm font-semibold">{t("studyPlan.results.confidence", { defaultValue: "Confidence insight" })}</h4>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {confidentWrong > 0
            ? t("studyPlan.results.confidentWrong", {
                defaultValue: `${confidentWrong} confidently-wrong answer(s) — review those concepts.`,
                count: confidentWrong,
              })
            : t("studyPlan.results.noConfidentWrong", { defaultValue: "No confidently-wrong answers — great calibration!" })}
        </p>
        {guessedRight > 0 && (
          <p className="mt-1 text-sm text-slate-500">
            {t("studyPlan.results.guessedRight", { defaultValue: `${guessedRight} correct by guessing — worth revising.`, count: guessedRight })}
          </p>
        )}
        {conceptData.length > 2 && (
          <ResponsiveContainer width="100%" height={160}>
            <RadarChart data={conceptData}>
              <PolarGrid />
              <PolarAngleAxis dataKey="concept" tick={{ fontSize: 10 }} />
              <Radar dataKey="score" stroke="#6366f1" fill="#6366f1" fillOpacity={0.4} />
            </RadarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
