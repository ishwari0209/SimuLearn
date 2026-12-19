import { Flame, Zap, Award } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Card } from "./ui/Card";
import { CountUp } from "../../../components/CountUp";

/** XP / streak / badges card shown on the Insights tab and dashboard hooks. */
export function StreakCard({ gamification }) {
  const { t } = useTranslation();
  if (!gamification) return null;
  return (
    <Card interactive className="flex flex-wrap items-center gap-6 p-4">
      <div className="flex items-center gap-2">
        <Flame className="anim-flame h-5 w-5 text-orange-500" />
        <div>
          <div className="text-lg font-bold text-[#1E293B]"><CountUp value={gamification.streak ?? 0} /></div>
          <div className="text-xs text-[#64748B]">{t("studyPlan.gamification.dayStreak", { defaultValue: "day streak" })}</div>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Zap className="h-5 w-5 text-[#0F766E]" />
        <div>
          <div className="text-lg font-bold text-[#1E293B]"><CountUp value={gamification.xp ?? 0} /></div>
          <div className="text-xs text-[#64748B]">XP</div>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Award className="h-5 w-5 text-amber-500" />
        <div>
          <div className="text-lg font-bold text-[#1E293B]"><CountUp value={(gamification.badges || []).length} /></div>
          <div className="text-xs text-[#64748B]">{t("studyPlan.gamification.badges", { defaultValue: "badges" })}</div>
        </div>
      </div>
      {(gamification.badges || []).length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {gamification.badges.map((b) => (
            <span
              key={b}
              className="anim-pop rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 transition-transform duration-200 hover:scale-110"
            >
              {b.replace(/_/g, " ")}
            </span>
          ))}
        </div>
      )}
    </Card>
  );
}
