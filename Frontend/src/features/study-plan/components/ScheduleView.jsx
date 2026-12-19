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
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
      <Card className="anim-fade-up p-5 lg:col-span-4 min-w-0">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 font-semibold text-[#1E293B]">
            <CalendarDays className="h-4 w-4 text-[#0F766E]" />
            {t("studyPlan.schedule.today")}
          </h3>
          {(schedule?.behind_days ?? 0) > 0 && (
            <Badge tone="amber">
              {t("studyPlan.schedule.behind", { count: schedule.behind_days })}
            </Badge>
          )}
        </div>
        {todayList.length === 0 ? (
          <p className="mt-2 text-sm text-[#64748B]">{t("studyPlan.schedule.nothingToday")}</p>
        ) : (
          <ul className="stagger mt-2 space-y-1">
            {todayList.map((item) => (
              <li key={item.task_id} className="text-sm text-[#1E293B]">
                <span className="font-medium">{item.topic}</span> — {item.task}{" "}
                <span className="text-[#64748B]">({item.est_minutes} min)</span>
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

      <Card className="anim-fade-up p-5 lg:col-span-8 min-w-0" style={{ "--d": "120ms" }}>
        <h3 className="mb-3 font-semibold text-[#1E293B]">{t("studyPlan.schedule.agenda")}</h3>
        {days.length === 0 ? (
          <p className="text-sm text-[#64748B]">{t("studyPlan.schedule.empty")}</p>
        ) : (
          <ol className="stagger grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {days.map((day, i) => (
              <li
                key={`${day.date}-${i}`}
                className="flex items-center gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-sm transition-all duration-200 hover:translate-x-0.5 hover:border-[#99F6E4] hover:bg-[#F0FDFA]/50"
              >
                <span className="w-24 shrink-0 font-medium text-[#1E293B]">
                  {fmtDate(day.date)}
                </span>
                <span className="text-[#64748B]">·</span>
                <span className="min-w-0 truncate text-[#64748B]">
                  {day.task_ids?.length ?? 0} {t("studyPlan.schedule.tasks")}
                </span>
                <span className="ml-auto shrink-0 text-xs font-medium text-[#0F766E]">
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
