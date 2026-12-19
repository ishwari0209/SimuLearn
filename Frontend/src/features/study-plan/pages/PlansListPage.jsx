import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { Plus, Search, Copy, Archive, Trash2, Play } from "lucide-react";
import { toast } from "sonner";
import { studyPlanApi } from "../api/studyPlanApi";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";
import { inputCls } from "../components/ui/Field";
import { PLAN_STATUSES } from "../constants";
import { PAGE_ENTER, STAGGER_CONTAINER, STAGGER_ITEM, EASE_OUT } from "../../../lib/motion";

function SkeletonCard() {
  return (
    <Card className="shimmer animate-pulse p-4">
      <div className="h-4 w-2/3 rounded bg-[#E2E8F0]" />
      <div className="mt-3 h-2 w-full rounded bg-[#F1F5F9]" />
      <div className="mt-2 h-3 w-1/2 rounded bg-[#F1F5F9]" />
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
    <motion.div {...PAGE_ENTER} className="w-full min-w-0 rounded-3xl border border-[#E2E8F0] bg-[#F0FDFA] p-5 text-[#1E293B] sm:p-7">
      <div className="anim-fade-up mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B]">{t("studyPlan.list.title")}</h1>
          <p className="text-sm text-[#64748B]">{t("studyPlan.list.subtitle", { count: total })}</p>
        </div>
        <Link to="/dashboard/study-plans/new">
          <Button className="group">
            <Plus className="h-4 w-4 transition-transform duration-300 group-hover:rotate-90" /> {t("studyPlan.list.newPlan")}
          </Button>
        </Link>
      </div>

      <div className="anim-fade-up mb-4 flex flex-wrap gap-2" style={{ "--d": "90ms" }}>
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
          <input
            className={inputCls + " pl-9"}
            placeholder={t("studyPlan.list.search")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label={t("studyPlan.list.search")}
          />
        </div>
        <div className="flex flex-wrap gap-1 rounded-xl border border-[#E2E8F0] bg-white p-1">
          {["", ...PLAN_STATUSES].map((s) => (
            <button
              key={s || "all"}
              onClick={() => setStatus(s)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-all duration-300 hover:-translate-y-0.5 active:scale-90 ${
                status === s
                  ? "bg-[#0F766E] text-white shadow-sm"
                  : "text-[#64748B] hover:bg-[#F0FDFA] hover:text-[#1E293B]"
              }`}
            >
              {s ? t(`studyPlan.status.${s}`) : t("studyPlan.status.all")}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {[0, 1, 2, 3, 4, 5].map((i) => <SkeletonCard key={i} />)}
        </div>
      ) : error ? (
        <Card className="anim-scale-in p-8 text-center">
          <p className="text-red-600">{error}</p>
          <Button className="mt-3" variant="secondary" onClick={load}>
            {t("common.retry", { defaultValue: "Retry" })}
          </Button>
        </Card>
      ) : plans.length === 0 ? (
        <Card className="anim-scale-in p-10 text-center">
          <p className="text-lg font-medium text-[#1E293B]">{t("studyPlan.list.emptyTitle")}</p>
          <p className="mt-1 text-sm text-[#64748B]">{t("studyPlan.list.emptyBody")}</p>
          <Link to="/dashboard/study-plans/new" className="mt-4 inline-block">
            <Button>{t("studyPlan.list.emptyCta")}</Button>
          </Link>
        </Card>
      ) : (
        <motion.div
          variants={STAGGER_CONTAINER}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
        >
          {plans.map((p) => (
            <motion.div key={p.id} variants={STAGGER_ITEM}>
              <Card interactive className="flex h-full flex-col p-4">
                <div className="flex items-start justify-between gap-2">
                  <Link
                    to={`/dashboard/study-plans/${p.id}`}
                    className="font-semibold text-[#1E293B] transition-all duration-200 hover:translate-x-0.5 hover:text-[#0F766E]"
                  >
                    {p.title}
                  </Link>
                  <Badge tone={p.status === "active" ? "green" : p.status === "completed" ? "indigo" : "slate"}>
                    {t(`studyPlan.status.${p.status}`)}
                  </Badge>
                </div>
                <div className="mt-3">
                  <div className="flex justify-between text-xs text-[#64748B]">
                    <span>{p.progress?.percent ?? 0}%</span>
                    <span>{p.topic_count} {t("studyPlan.list.topics")}</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#E2E8F0]">
                    <motion.div
                      className="progress-shine h-full rounded-full bg-[#0F766E]"
                      initial={{ width: 0 }}
                      animate={{ width: `${p.progress?.percent ?? 0}%` }}
                      transition={{ duration: 0.9, delay: 0.25, ease: EASE_OUT }}
                    />
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-1 text-xs text-[#64748B]">
                  <Play className="h-3 w-3 text-[#0F766E]" />
                  {p.last_studied_at
                    ? t("studyPlan.list.lastStudied", { date: new Date(p.last_studied_at).toLocaleDateString() })
                    : t("studyPlan.list.notStarted")}
                  {p.deadline && ` · ${t("studyPlan.list.due")} ${new Date(p.deadline).toLocaleDateString()}`}
                </div>
                <div className="mt-4 flex gap-1 border-t border-[#E2E8F0] pt-3">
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
                    <Trash2 className="h-4 w-4 text-red-600" />
                  </Button>
                </div>
              </Card>
            </motion.div>
          ))}
        </motion.div>
      )}
    </motion.div>
  );
}
