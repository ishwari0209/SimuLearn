import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Sparkles } from "lucide-react";
import { studyPlanApi } from "../api/studyPlanApi";
import { useJobPolling } from "../hooks/useJobPolling";
import { SourceStep } from "../components/SourceStep";
import { DetailsStep } from "../components/DetailsStep";
import { AnalysisProgress } from "../components/AnalysisProgress";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { ALERT_FADE, EASE_OUT, PAGE_ENTER, STEP_VARIANTS } from "../../../lib/motion";

const DEFAULTS = {
  type: "topic",
  topic: "",
  focus: "",
  material_id: null,
  level: "beginner",
  daily_minutes: 60,
  study_days: [0, 1, 2, 3, 4],
  deadline: null,
  goal_type: "none",
  language: "en",
  learning_style: "reading",
  title: "",
};

const STEPS = ["source", "details", "generate"];

export default function CreatePlanWizard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(DEFAULTS);
  const [materials, setMaterials] = useState([]);
  const [jobId, setJobId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const job = useJobPolling(jobId, { interval: 1500 });

  // Slide direction for step transitions (1 = forward, -1 = back)
  const prevStep = useRef(0);
  const dir = step >= prevStep.current ? 1 : -1;
  useEffect(() => {
    prevStep.current = step;
  }, [step]);

  useEffect(() => {
    studyPlanApi
      .listMaterials()
      .then(({ data }) => setMaterials(data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (job.status === "succeeded" && job.planId) {
      navigate(`/dashboard/study-plans/${job.planId}`, { replace: true });
    }
  }, [job.status, job.planId, navigate]);

  const preview = useMemo(() => {
    const weeks = form.deadline
      ? Math.max(1, Math.ceil((new Date(form.deadline) - Date.now()) / (7 * 864e5)))
      : 4;
    const sessions = (form.study_days?.length || 5) * weeks;
    const minutes = sessions * (form.daily_minutes || 30);
    const topics = Math.max(3, Math.min(10, Math.round(minutes / 90)));
    return { topics, hours: Math.round(minutes / 60) };
  }, [form]);

  const canContinue =
    step === 0
      ? form.type === "topic"
        ? Boolean(form.topic?.trim())
        : Boolean(form.material_id)
      : true;

  const submit = async () => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const payload = {
        source: {
          type: form.type === "topic" ? "topic" : "material",
          topic: form.topic || form.title || undefined,
          focus: form.focus || undefined,
          material_id: form.material_id || undefined,
        },
        level: form.level,
        daily_minutes: form.daily_minutes,
        study_days: form.study_days?.length ? form.study_days : [0, 1, 2, 3, 4, 5, 6],
        deadline: form.deadline || null,
        goal_type: form.goal_type,
        language: form.language,
        learning_style: form.learning_style,
        title: form.title || undefined,
      };
      const { data } = await studyPlanApi.generatePlan(payload);
      setJobId(data.job_id);
      setStep(2);
    } catch (e) {
      setSubmitError(e?.response?.data?.detail?.message || t("studyPlan.wizard.submitFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <motion.div {...PAGE_ENTER} className="w-full min-w-0 rounded-3xl border border-[#E2E8F0] bg-[#F0FDFA] p-5 text-[#1E293B] sm:p-7">
      <h1 className="anim-fade-up mb-1 flex items-center gap-2 text-2xl font-bold text-[#1E293B]">
        <Sparkles className="anim-sparkle h-6 w-6 text-[#0F766E]" /> {t("studyPlan.wizard.title")}
      </h1>
      <p className="anim-fade-up mb-6 text-sm text-[#64748B]" style={{ "--d": "80ms" }}>{t("studyPlan.wizard.subtitle")}</p>

      {/* stepper */}
      <ol className="anim-fade-up mb-6 flex flex-wrap items-center gap-2" style={{ "--d": "140ms" }}>
        {STEPS.map((s, i) => (
          <li key={s} className="flex items-center gap-2">
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-medium transition-all duration-500 ${
                i < step
                  ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                  : i === step
                    ? "scale-110 bg-[#0F766E] text-white shadow-sm ring-4 ring-[#0F766E]/15"
                    : "border border-[#E2E8F0] bg-white text-[#64748B]"
              }`}
            >
              {i + 1}
            </span>
            <span className={`text-sm transition-colors duration-300 ${i === step ? "font-semibold text-[#1E293B]" : "text-[#64748B]"}`}>
              {t(`studyPlan.wizard.steps.${s}`)}
            </span>
            {i < STEPS.length - 1 && <span className={`mx-2 h-px w-8 transition-colors duration-700 ${i < step ? "bg-[#0F766E]" : "bg-[#E2E8F0]"}`} />}
          </li>
        ))}
      </ol>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <div className={step < 2 ? "lg:col-span-8 xl:col-span-9 min-w-0" : "lg:col-span-12 min-w-0"}>
          <AnimatePresence mode="wait" custom={dir}>
            {step === 0 && (
              <motion.div
                key="wizard-step-0"
                custom={dir}
                variants={STEP_VARIANTS}
                initial="enter"
                animate="center"
                exit="exit"
              >
                <SourceStep
                  value={form}
                  onChange={setForm}
                  materials={materials}
                  onUploaded={(m) => setMaterials((prev) => [m, ...prev])}
                />
              </motion.div>
            )}
            {step === 1 && (
              <motion.div
                key="wizard-step-1"
                custom={dir}
                variants={STEP_VARIANTS}
                initial="enter"
                animate="center"
                exit="exit"
              >
                <DetailsStep value={form} onChange={setForm} />
              </motion.div>
            )}
            {step === 2 && jobId && (
              <motion.div
                key="wizard-step-2"
                initial={{ opacity: 0, scale: 0.94, y: 16 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.4, ease: EASE_OUT }}
              >
                <AnalysisProgress
                  stage={job.stage}
                  status={job.status}
                  error={job.error}
                  onRetry={() => {
                    job.restart();
                    setJobId(null);
                    setStep(0);
                  }}
                />
              </motion.div>
            )}
          </AnimatePresence>
          <AnimatePresence>
            {submitError && (
              <motion.p {...ALERT_FADE} className="mt-3 text-sm text-red-600" role="alert">
                {submitError}
              </motion.p>
            )}
          </AnimatePresence>

          {step < 2 && (
            <div className="mt-6 flex justify-between">
              <Button className="group" variant="ghost" onClick={() => (step === 0 ? navigate("/dashboard/study-plans") : setStep(step - 1))}>
                <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-1" /> {t("common.back", { defaultValue: "Back" })}
              </Button>
              {step === 0 ? (
                <Button className="group" onClick={() => setStep(1)} disabled={!canContinue}>
                  {t("common.next", { defaultValue: "Next" })} <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                </Button>
              ) : (
                <Button className="group" onClick={submit} disabled={submitting}>
                  {submitting ? t("studyPlan.wizard.generating") : t("studyPlan.wizard.generate")}
                  <Sparkles className="h-4 w-4 transition-transform duration-300 group-hover:rotate-12 group-hover:scale-125" />
                </Button>
              )}
            </div>
          )}
        </div>

        {/* live preview */}
        {step < 2 && (
          <Card className="anim-slide-in-right h-fit p-5 lg:col-span-4 xl:col-span-3" style={{ "--d": "200ms" }}>
            <h3 className="text-sm font-semibold text-[#1E293B]">{t("studyPlan.wizard.preview")}</h3>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-[#64748B]">{t("studyPlan.wizard.estTopics")}</dt>
                <motion.dd key={`t${preview.topics}`} initial={{ opacity: 0, y: -8, scale: 1.2 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.3, ease: EASE_OUT }} className="font-medium text-[#1E293B]">~{preview.topics}</motion.dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#64748B]">{t("studyPlan.wizard.estHours")}</dt>
                <motion.dd key={`h${preview.hours}`} initial={{ opacity: 0, y: -8, scale: 1.2 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.3, ease: EASE_OUT }} className="font-medium text-[#1E293B]">~{preview.hours}h</motion.dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#64748B]">{t("studyPlan.wizard.estSessions")}</dt>
                <dd className="font-medium text-[#1E293B]">{(form.study_days?.length || 5) * (form.deadline ? Math.max(1, Math.ceil((new Date(form.deadline) - Date.now()) / (7 * 864e5))) : 4)}</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs text-[#64748B]">{t("studyPlan.wizard.previewNote")}</p>
          </Card>
        )}
      </div>
    </motion.div>
  );
}
