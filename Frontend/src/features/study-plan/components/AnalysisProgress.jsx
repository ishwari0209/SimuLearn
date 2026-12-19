import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { Check, Loader2, XCircle } from "lucide-react";
import { JOB_STAGES, STAGE_LABELS } from "../constants";
import { Card } from "./ui/Card";
import { Button } from "./ui/Button";
import { EASE_OUT } from "../../../lib/motion";

/** Live AI-analysis screen driven by job polling stages. */
export function AnalysisProgress({ stage, status, error, onRetry }) {
  const { t } = useTranslation();
  const currentIdx = JOB_STAGES.indexOf(stage);
  const failed = status === "failed";

  return (
    <Card className="anim-scale-in w-full p-6 sm:p-8 text-center">
      {failed ? (
        <>
          <XCircle className="mx-auto mb-3 h-10 w-10 text-red-500" />
          <h2 className="text-lg font-semibold text-[#1E293B]">{t("studyPlan.progress.failedTitle")}</h2>
          <p className="mt-1 text-sm text-[#64748B]">{error || t("studyPlan.progress.failedBody")}</p>
          <Button className="mt-4" onClick={onRetry}>
            {t("studyPlan.progress.retry")}
          </Button>
        </>
      ) : (
        <>
          <Loader2 className="mx-auto mb-4 h-10 w-10 animate-spin text-[#0F766E]" />
          <h2 className="text-lg font-semibold text-[#1E293B]">{t("studyPlan.progress.title")}</h2>
          <p className="mt-1 text-sm text-[#64748B]">
            {t("studyPlan.progress.subtitle", { defaultValue: "This usually takes 20–60 seconds" })}
          </p>
          <ol className="mx-auto mt-6 max-w-xl space-y-2 text-left">
            {JOB_STAGES.map((s, i) => {
              const done = i < currentIdx || status === "succeeded";
              const active = i === currentIdx && !done;
              return (
                <motion.li
                  key={s}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.22, delay: i * 0.04, ease: EASE_OUT }}
                  className="flex items-center gap-3 text-sm"
                >
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full transition-all duration-300 ${
                      active ? "scale-110 anim-pulse-ring" : ""
                    } ${
                      done
                        ? "bg-emerald-100 text-emerald-700"
                        : active
                          ? "bg-[#CCFBF1] text-[#0F766E]"
                          : "border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]"
                    }`}
                  >
                    {done ? <Check className="anim-pop h-3.5 w-3.5" /> : active ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : i + 1}
                  </span>
                  <span
                    className={`transition-colors duration-200 ${
                      done || active ? "font-medium text-[#1E293B]" : "text-[#64748B]"
                    }`}
                  >
                    {t(`studyPlan.stages.${s}`, { defaultValue: STAGE_LABELS[s] || s })}
                  </span>
                </motion.li>
              );
            })}
          </ol>
        </>
      )}
    </Card>
  );
}
