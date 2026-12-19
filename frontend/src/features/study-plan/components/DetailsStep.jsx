import { useTranslation } from "react-i18next";
import {
  DAILY_MINUTES_OPTIONS,
  GOAL_TYPES,
  LANGUAGES,
  LEARNING_STYLES,
  LEVELS,
  WEEK_DAYS,
} from "../constants";
import { Card } from "./ui/Card";
import { Field, inputCls } from "./ui/Field";

/** Step 2: level, daily time, study days, goal/deadline, language, style. */
export function DetailsStep({ value, onChange }) {
  const { t } = useTranslation();
  const set = (patch) => onChange({ ...value, ...patch });

  const toggleDay = (d) => {
    const days = value.study_days || [];
    set({
      study_days: days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort(),
    });
  };

  return (
    <Card className="space-y-5 p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("studyPlan.details.level")}>
          <div className="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            {LEVELS.map((l) => (
              <button
                key={l.value}
                type="button"
                onClick={() => set({ level: l.value })}
                aria-pressed={value.level === l.value}
                className={`flex-1 rounded-lg px-2 py-1.5 text-sm font-medium ${
                  value.level === l.value
                    ? "bg-white text-sp-700 shadow-sm dark:bg-slate-900 dark:text-sp-300"
                    : "text-slate-500"
                }`}
              >
                {t(`studyPlan.levels.${l.value}`, { defaultValue: l.label })}
              </button>
            ))}
          </div>
        </Field>

        <Field label={t("studyPlan.details.dailyTime")}>
          <div className="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            {DAILY_MINUTES_OPTIONS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => set({ daily_minutes: m })}
                aria-pressed={value.daily_minutes === m}
                className={`flex-1 rounded-lg px-2 py-1.5 text-sm font-medium ${
                  value.daily_minutes === m
                    ? "bg-white text-sp-700 shadow-sm dark:bg-slate-900 dark:text-sp-300"
                    : "text-slate-500"
                }`}
              >
                {m >= 60 ? `${m / 60}h` : `${m}m`}
              </button>
            ))}
            <input
              type="number"
              min={5}
              max={600}
              value={value.daily_minutes}
              onChange={(e) => set({ daily_minutes: Number(e.target.value) || 30 })}
              aria-label={t("studyPlan.details.customMinutes")}
              className="w-16 rounded-lg bg-white px-2 py-1.5 text-center text-sm dark:bg-slate-900"
            />
          </div>
        </Field>
      </div>

      <Field label={t("studyPlan.details.studyDays")}>
        <div className="flex flex-wrap gap-1.5">
          {WEEK_DAYS.map((d) => {
            const active = (value.study_days || []).includes(d.value);
            return (
              <button
                key={d.value}
                type="button"
                onClick={() => toggleDay(d.value)}
                aria-pressed={active}
                className={`rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                  active
                    ? "bg-sp-600 text-white"
                    : "bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400"
                }`}
              >
                {d.label}
              </button>
            );
          })}
        </div>
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("studyPlan.details.goal")}>
          <select
            className={inputCls}
            value={value.goal_type || "none"}
            onChange={(e) => set({ goal_type: e.target.value })}
          >
            {GOAL_TYPES.map((g) => (
              <option key={g} value={g}>
                {t(`studyPlan.goals.${g}`, { defaultValue: g })}
              </option>
            ))}
          </select>
        </Field>
        {(value.goal_type === "exam" || value.goal_type === "finish_by") && (
          <Field label={t("studyPlan.details.deadline")}>
            <input
              type="date"
              className={inputCls}
              value={value.deadline || ""}
              onChange={(e) => set({ deadline: e.target.value || null })}
            />
          </Field>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("studyPlan.details.language")}>
          <select
            className={inputCls}
            value={value.language || "en"}
            onChange={(e) => set({ language: e.target.value })}
          >
            {LANGUAGES.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("studyPlan.details.learningStyle")}>
          <div className="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            {LEARNING_STYLES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => set({ learning_style: s })}
                aria-pressed={value.learning_style === s}
                className={`flex-1 rounded-lg px-2 py-1.5 text-sm font-medium capitalize ${
                  value.learning_style === s
                    ? "bg-white text-sp-700 shadow-sm dark:bg-slate-900 dark:text-sp-300"
                    : "text-slate-500"
                }`}
              >
                {t(`studyPlan.styles.${s}`, { defaultValue: s })}
              </button>
            ))}
          </div>
        </Field>
      </div>

      <Field label={t("studyPlan.details.planTitle")} hint={t("studyPlan.details.planTitleHint")}>
        <input
          className={inputCls}
          placeholder={t("studyPlan.details.planTitlePlaceholder")}
          value={value.title || ""}
          onChange={(e) => set({ title: e.target.value })}
        />
      </Field>
    </Card>
  );
}
