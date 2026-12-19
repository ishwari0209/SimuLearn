import { useTranslation } from "react-i18next";
import { CalendarDays, RefreshCw } from "lucide-react";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { Badge } from "./ui/Badge";

function fmtDate(iso) {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  } catch {
    return iso;
  }
}

/** Week/agenda view of the generated schedule + "today" card + replan. */
export function ScheduleView({ schedule, onReplan, replanning }) {
  const { t } = useTranslation();
  const days = schedule?.days || [];
  const todayList = schedule?.today || [];

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 font-semibold">
            <CalendarDays className="h-4 w-4 text-sp-600" />
            {t("studyPlan.schedule.today")}
          </h3>
          {(schedule?.behind_days ?? 0) > 0 && (
            <Badge tone="amber">
              {t("studyPlan.schedule.behind", { count: schedule.behind_days })}
            </Badge>
          )}
        </div>
        {todayList.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">{t("studyPlan.schedule.nothingToday")}</p>
        ) : (
          <ul className="mt-2 space-y-1">
            {todayList.map((item) => (
              <li key={item.task_id} className="text-sm text-slate-700 dark:text-slate-300">
                <span className="font-medium">{item.topic}</span> — {item.task}{" "}
                <span className="text-slate-400">({item.est_minutes} min)</span>
              </li>
            ))}
          </ul>
        )}
        <Button
          size="sm"
          variant="secondary"
          className="mt-3"
          onClick={onReplan}
          disabled={replanning}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${replanning ? "animate-spin" : ""}`} />
          {t("studyPlan.schedule.replan")}
        </Button>
      </Card>

      <Card className="p-4">
        <h3 className="mb-3 font-semibold">{t("studyPlan.schedule.agenda")}</h3>
        {days.length === 0 ? (
          <p className="text-sm text-slate-500">{t("studyPlan.schedule.empty")}</p>
        ) : (
          <ol className="space-y-2">
            {days.map((day, i) => (
              <li
                key={`${day.date}-${i}`}
                className="flex items-center gap-3 rounded-xl border border-slate-100 px-3 py-2 text-sm dark:border-slate-800"
              >
                <span className="w-20 shrink-0 font-medium text-slate-600 dark:text-slate-300">
                  {fmtDate(day.date)}
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-500">
                  {day.task_ids?.length ?? 0} {t("studyPlan.schedule.tasks")}
                </span>
                <span className="ml-auto text-xs text-slate-400">
                  {day.minutes_planned} min
                </span>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}
