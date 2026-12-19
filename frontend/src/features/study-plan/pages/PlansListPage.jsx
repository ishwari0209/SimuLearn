import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Plus, Search, Copy, Archive, Trash2, Play } from "lucide-react";
import { toast } from "sonner";
import { studyPlanApi } from "../api/studyPlanApi";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";
import { inputCls } from "../components/ui/Field";
import { PLAN_STATUSES } from "../constants";

function SkeletonCard() {
  return (
    <Card className="animate-pulse p-4">
      <div className="h-4 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
      <div className="mt-3 h-2 w-full rounded bg-slate-100 dark:bg-slate-800" />
      <div className="mt-2 h-3 w-1/2 rounded bg-slate-100 dark:bg-slate-800" />
    </Card>
  );
}

export default function PlansListPage() {
  const { t } = useTranslation();
  const [plans, setPlans] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await studyPlanApi.listPlans({
        status: status || undefined,
        q: q || undefined,
      });
      setPlans(data.items);
      setTotal(data.total);
      setError(null);
    } catch {
      setError(t("studyPlan.list.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [q, status, t]);

  useEffect(() => {
    const id = setTimeout(load, 250); // debounce search
    return () => clearTimeout(id);
  }, [load]);

  const act = async (fn, msg) => {
    try {
      await fn();
      toast.success(msg);
      load();
    } catch {
      toast.error(t("studyPlan.list.actionFailed"));
    }
  };

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t("studyPlan.list.title")}</h1>
          <p className="text-sm text-slate-500">{t("studyPlan.list.subtitle", { count: total })}</p>
        </div>
        <Link to="/dashboard/study-plans/new">
          <Button>
            <Plus className="h-4 w-4" /> {t("studyPlan.list.newPlan")}
          </Button>
        </Link>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            className={inputCls + " pl-9"}
            placeholder={t("studyPlan.list.search")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label={t("studyPlan.list.search")}
          />
        </div>
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {["", ...PLAN_STATUSES].map((s) => (
            <button
              key={s || "all"}
              onClick={() => setStatus(s)}
              className={`rounded-lg px-3 py-1.5 text-sm ${
                status === s
                  ? "bg-white font-medium text-sp-700 shadow-sm dark:bg-slate-900 dark:text-sp-300"
                  : "text-slate-500"
              }`}
            >
              {s ? t(`studyPlan.status.${s}`) : t("studyPlan.status.all")}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => <SkeletonCard key={i} />)}
        </div>
      ) : error ? (
        <Card className="p-8 text-center">
          <p className="text-red-500">{error}</p>
          <Button className="mt-3" variant="secondary" onClick={load}>
            {t("common.retry", { defaultValue: "Retry" })}
          </Button>
        </Card>
      ) : plans.length === 0 ? (
        <Card className="p-10 text-center">
          <p className="text-lg font-medium">{t("studyPlan.list.emptyTitle")}</p>
          <p className="mt-1 text-sm text-slate-500">{t("studyPlan.list.emptyBody")}</p>
          <Link to="/dashboard/study-plans/new" className="mt-4 inline-block">
            <Button>{t("studyPlan.list.emptyCta")}</Button>
          </Link>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {plans.map((p) => (
            <Card key={p.id} className="flex flex-col p-4">
              <div className="flex items-start justify-between gap-2">
                <Link
                  to={`/dashboard/study-plans/${p.id}`}
                  className="font-semibold text-slate-900 hover:text-sp-700 dark:text-slate-100"
                >
                  {p.title}
                </Link>
                <Badge tone={p.status === "active" ? "green" : p.status === "completed" ? "indigo" : "slate"}>
                  {t(`studyPlan.status.${p.status}`)}
                </Badge>
              </div>
              <div className="mt-3">
                <div className="flex justify-between text-xs text-slate-500">
                  <span>{p.progress?.percent ?? 0}%</span>
                  <span>{p.topic_count} {t("studyPlan.list.topics")}</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-sp-500"
                    style={{ width: `${p.progress?.percent ?? 0}%` }}
                  />
                </div>
              </div>
              <div className="mt-3 flex items-center gap-1 text-xs text-slate-400">
                <Play className="h-3 w-3" />
                {p.last_studied_at
                  ? t("studyPlan.list.lastStudied", { date: new Date(p.last_studied_at).toLocaleDateString() })
                  : t("studyPlan.list.notStarted")}
                {p.deadline && ` · ${t("studyPlan.list.due")} ${new Date(p.deadline).toLocaleDateString()}`}
              </div>
              <div className="mt-4 flex gap-1 border-t border-slate-100 pt-3 dark:border-slate-800">
                <Link to={`/dashboard/study-plans/${p.id}`} className="flex-1">
                  <Button size="sm" variant="secondary" className="w-full">
                    {t("studyPlan.list.resume")}
                  </Button>
                </Link>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t("studyPlan.list.duplicate")}
                  onClick={() => act(() => studyPlanApi.duplicatePlan(p.id), t("studyPlan.list.duplicated"))}
                >
                  <Copy className="h-4 w-4" />
                </Button>
                {p.status === "active" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={t("studyPlan.list.archive")}
                    onClick={() => act(() => studyPlanApi.archivePlan(p.id), t("studyPlan.list.archived"))}
                  >
                    <Archive className="h-4 w-4" />
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t("studyPlan.list.delete")}
                  onClick={() => {
                    if (window.confirm(t("studyPlan.list.deleteConfirm"))) {
                      act(() => studyPlanApi.deletePlan(p.id), t("studyPlan.list.deleted"));
                    }
                  }}
                >
                  <Trash2 className="h-4 w-4 text-red-400" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
