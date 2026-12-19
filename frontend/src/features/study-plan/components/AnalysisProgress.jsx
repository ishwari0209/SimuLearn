import { useTranslation } from "react-i18next";
import { Check, Loader2, XCircle } from "lucide-react";
import { JOB_STAGES, STAGE_LABELS } from "../constants";
import { Card } from "./ui/Card";
import { Button } from "./ui/Button";

/** Live AI-analysis screen driven by job polling stages. */
export function AnalysisProgress({ stage, status, error, onRetry }) {
  const { t } = useTranslation();
  const currentIdx = JOB_STAGES.indexOf(stage);
  const failed = status === "failed";

  return (
    <Card className="mx-auto max-w-lg p-8 text-center">
      {failed ? (
        <>
          <XCircle className="mx-auto mb-3 h-10 w-10 text-red-500" />
          <h2 className="text-lg font-semibold">{t("studyPlan.progress.failedTitle")}</h2>
          <p className="mt-1 text-sm text-slate-500">{error || t("studyPlan.progress.failedBody")}</p>
          <Button className="mt-4" onClick={onRetry}>
            {t("studyPlan.progress.retry")}
          </Button>
        </>
      ) : (
        <>
          <Loader2 className="mx-auto mb-4 h-10 w-10 animate-spin text-sp-500" />
          <h2 className="text-lg font-semibold">{t("studyPlan.progress.title")}</h2>
          <p className="mt-1 text-sm text-slate-500">
            {t("studyPlan.progress.subtitle", { defaultValue: "This usually takes 20–60 seconds" })}
          </p>
          <ol className="mt-6 space-y-2 text-left">
            {JOB_STAGES.map((s, i) => {
              const done = i < currentIdx || status === "succeeded";
              const active = i === currentIdx && !done;
              return (
                <li key={s} className="flex items-center gap-3 text-sm">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full ${
                      done
                        ? "bg-emerald-100 text-emerald-600 dark:bg-emerald-950"
                        : active
                          ? "bg-sp-100 text-sp-600 dark:bg-sp-950"
                          : "bg-slate-100 text-slate-400 dark:bg-slate-800"
                    }`}
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : active ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : i + 1}
                  </span>
                  <span className={done || active ? "font-medium" : "text-slate-400"}>
                    {t(`studyPlan.stages.${s}`, { defaultValue: STAGE_LABELS[s] || s })}
                  </span>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </Card>
  );
}
