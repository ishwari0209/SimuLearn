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
      <div className="card-interactive rounded-2xl border border-[#E2E8F0] bg-white p-4 text-[#1E293B] shadow-sm">
        <h4 className="mb-2 text-sm font-semibold text-[#1E293B]">{t("studyPlan.results.perConcept", { defaultValue: "Per-concept score" })}</h4>
        {conceptData.length ? (
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={conceptData}>
              <XAxis dataKey="concept" tick={{ fontSize: 11, fill: "#64748B" }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#64748B" }} />
              <Tooltip />
              <Bar dataKey="score" fill="#0F766E" radius={[6, 6, 0, 0]} animationDuration={550} animationEasing="ease-out" />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <p className="text-sm text-[#64748B]">{t("studyPlan.results.noData", { defaultValue: "No data" })}</p>
        )}
      </div>
      <div className="card-interactive rounded-2xl border border-[#E2E8F0] bg-white p-4 text-[#1E293B] shadow-sm">
        <h4 className="mb-2 text-sm font-semibold text-[#1E293B]">{t("studyPlan.results.confidence", { defaultValue: "Confidence insight" })}</h4>
        <p className="text-sm text-[#1E293B]">
          {confidentWrong > 0
            ? t("studyPlan.results.confidentWrong", {
                defaultValue: `${confidentWrong} confidently-wrong answer(s) — review those concepts.`,
                count: confidentWrong,
              })
            : t("studyPlan.results.noConfidentWrong", { defaultValue: "No confidently-wrong answers — great calibration!" })}
        </p>
        {guessedRight > 0 && (
          <p className="mt-1 text-sm text-[#64748B]">
            {t("studyPlan.results.guessedRight", { defaultValue: `${guessedRight} correct by guessing — worth revising.`, count: guessedRight })}
          </p>
        )}
        {conceptData.length > 2 && (
          <ResponsiveContainer width="100%" height={160}>
            <RadarChart data={conceptData}>
              <PolarGrid stroke="#E2E8F0" />
              <PolarAngleAxis dataKey="concept" tick={{ fontSize: 10, fill: "#64748B" }} />
              <Radar dataKey="score" stroke="#0F766E" fill="#0F766E" fillOpacity={0.28} animationDuration={550} animationEasing="ease-out" />
            </RadarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
