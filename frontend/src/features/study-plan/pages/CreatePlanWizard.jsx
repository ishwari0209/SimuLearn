import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ArrowRight, Sparkles } from "lucide-react";
import { studyPlanApi } from "../api/studyPlanApi";
import { useJobPolling } from "../hooks/useJobPolling";
import { SourceStep } from "../components/SourceStep";
import { DetailsStep } from "../components/DetailsStep";
import { AnalysisProgress } from "../components/AnalysisProgress";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";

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
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-1 flex items-center gap-2 text-2xl font-bold">
        <Sparkles className="h-6 w-6 text-sp-600" /> {t("studyPlan.wizard.title")}
      </h1>
      <p className="mb-6 text-sm text-slate-500">{t("studyPlan.wizard.subtitle")}</p>

      {/* stepper */}
      <ol className="mb-6 flex items-center gap-2">
        {STEPS.map((s, i) => (
          <li key={s} className="flex items-center gap-2">
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-medium ${
                i < step
                  ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950"
                  : i === step
                    ? "bg-sp-600 text-white"
                    : "bg-slate-100 text-slate-400 dark:bg-slate-800"
              }`}
            >
              {i + 1}
            </span>
            <span className={`text-sm ${i === step ? "font-medium" : "text-slate-400"}`}>
              {t(`studyPlan.wizard.steps.${s}`)}
            </span>
            {i < STEPS.length - 1 && <span className="mx-2 h-px w-8 bg-slate-200 dark:bg-slate-700" />}
          </li>
        ))}
      </ol>

      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <div>
          {step === 0 && (
            <SourceStep
              value={form}
              onChange={setForm}
              materials={materials}
              onUploaded={(m) => setMaterials((prev) => [m, ...prev])}
            />
          )}
          {step === 1 && <DetailsStep value={form} onChange={setForm} />}
          {step === 2 && jobId && (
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
          )}
          {submitError && <p className="mt-3 text-sm text-red-500" role="alert">{submitError}</p>}

          {step < 2 && (
            <div className="mt-6 flex justify-between">
              <Button variant="ghost" onClick={() => (step === 0 ? navigate("/dashboard/study-plans") : setStep(step - 1))}>
                <ArrowLeft className="h-4 w-4" /> {t("common.back", { defaultValue: "Back" })}
              </Button>
              {step === 0 ? (
                <Button onClick={() => setStep(1)} disabled={!canContinue}>
                  {t("common.next", { defaultValue: "Next" })} <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button onClick={submit} disabled={submitting}>
                  {submitting ? t("studyPlan.wizard.generating") : t("studyPlan.wizard.generate")}
                  <Sparkles className="h-4 w-4" />
                </Button>
              )}
            </div>
          )}
        </div>

        {/* live preview */}
        {step < 2 && (
          <Card className="h-fit p-4">
            <h3 className="text-sm font-semibold">{t("studyPlan.wizard.preview")}</h3>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-500">{t("studyPlan.wizard.estTopics")}</dt>
                <dd className="font-medium">~{preview.topics}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">{t("studyPlan.wizard.estHours")}</dt>
                <dd className="font-medium">~{preview.hours}h</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">{t("studyPlan.wizard.estSessions")}</dt>
                <dd className="font-medium">{(form.study_days?.length || 5) * (form.deadline ? Math.max(1, Math.ceil((new Date(form.deadline) - Date.now()) / (7 * 864e5))) : 4)}</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs text-slate-400">{t("studyPlan.wizard.previewNote")}</p>
          </Card>
        )}
      </div>
    </div>
  );
}
