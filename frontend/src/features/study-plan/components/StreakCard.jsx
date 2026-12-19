import { Flame, Zap, Award } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Card } from "./ui/Card";

/** XP / streak / badges card shown on the Insights tab and dashboard hooks. */
export function StreakCard({ gamification }) {
  const { t } = useTranslation();
  if (!gamification) return null;
  return (
    <Card className="flex flex-wrap items-center gap-6 p-4">
      <div className="flex items-center gap-2">
        <Flame className="h-5 w-5 text-orange-500" />
        <div>
          <div className="text-lg font-bold">{gamification.streak ?? 0}</div>
          <div className="text-xs text-slate-500">{t("studyPlan.gamification.dayStreak", { defaultValue: "day streak" })}</div>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Zap className="h-5 w-5 text-sp-500" />
        <div>
          <div className="text-lg font-bold">{gamification.xp ?? 0}</div>
          <div className="text-xs text-slate-500">XP</div>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Award className="h-5 w-5 text-amber-500" />
        <div>
          <div className="text-lg font-bold">{(gamification.badges || []).length}</div>
          <div className="text-xs text-slate-500">{t("studyPlan.gamification.badges", { defaultValue: "badges" })}</div>
        </div>
      </div>
      {(gamification.badges || []).length > 0 && (
        <div className="flex flex-wrap gap-1">
          {gamification.badges.map((b) => (
            <span
              key={b}
              className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-950 dark:text-amber-300"
            >
              {b.replace(/_/g, " ")}
            </span>
          ))}
        </div>
      )}
    </Card>
  );
}
