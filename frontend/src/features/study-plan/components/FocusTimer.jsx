import { useEffect, useRef, useState } from "react";
import { Play, Pause, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "./ui/Button";
import { STUDY_PLAN_FLAGS } from "../flags";

const POMODORO_MIN = 25;

/** Pomodoro focus timer. On stop, reports elapsed minutes to onLog(minutes). */
export function FocusTimer({ onLog }) {
  const { t } = useTranslation();
  const [seconds, setSeconds] = useState(POMODORO_MIN * 60);
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const startedAt = useRef(null);

  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => {
      setSeconds((s) => {
        if (s <= 1) {
          setRunning(false);
          return POMODORO_MIN * 60;
        }
        return s - 1;
      });
      setElapsed((e) => e + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [running]);

  if (!STUDY_PLAN_FLAGS.focusTimer) return null;

  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");

  const stop = () => {
    setRunning(false);
    const minutes = Math.round(elapsed / 60);
    if (minutes > 0) onLog?.(minutes);
    setElapsed(0);
    setSeconds(POMODORO_MIN * 60);
  };

  return (
    <div className={`flex items-center gap-3 rounded-2xl border bg-white px-4 py-2 text-[#1E293B] shadow-sm transition-[border-color,box-shadow] duration-500 ${running ? "anim-pulse-ring border-[#0F766E]" : "border-[#E2E8F0]"}`}>
      <span className="font-mono text-lg font-semibold tabular-nums text-[#1E293B]" aria-live="polite">
        {mm}:{ss}
      </span>
      {running ? (
        <Button size="sm" variant="secondary" onClick={stop}>
          <Pause className="h-3.5 w-3.5" /> {t("studyPlan.timer.stop", { defaultValue: "Stop & log" })}
        </Button>
      ) : (
        <Button size="sm" onClick={() => { startedAt.current = Date.now(); setRunning(true); }}>
          <Play className="h-3.5 w-3.5" /> {t("studyPlan.timer.start", { defaultValue: "Focus" })}
        </Button>
      )}
      <Button
        size="sm"
        variant="ghost"
        onClick={() => { setRunning(false); setSeconds(POMODORO_MIN * 60); setElapsed(0); }}
        aria-label={t("studyPlan.timer.reset", { defaultValue: "Reset timer" })}
      >
        <RotateCcw className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}
