from datetime import date

from app.study_plan import scheduling


def _plan(daily=30, days=None, tasks=None):
    tasks = tasks or [
        {"id": f"t{i}", "title": f"Task {i}", "est_minutes": 30, "status": "pending"}
        for i in range(6)
    ]
    return {
        "id": "p1",
        "daily_minutes": daily,
        "study_days": days if days is not None else [0, 1, 2, 3, 4],
        "topics": [{"id": "top1", "title": "T", "tasks": tasks}],
    }


def test_build_schedule_respects_daily_minutes():
    sched = scheduling.build_schedule(_plan(daily=60), start=date(2026, 1, 5))  # Monday
    assert sched
    for day in sched:
        assert day["minutes_planned"] <= 90  # at least one task may overflow slightly
    total = sum(len(d["task_ids"]) for d in sched)
    assert total == 6


def test_build_schedule_skips_done_tasks():
    plan = _plan()
    plan["topics"][0]["tasks"][0]["status"] = "done"
    sched = scheduling.build_schedule(plan, start=date(2026, 1, 5))
    all_ids = [t for d in sched for t in d["task_ids"]]
    assert "t0" not in all_ids
    assert len(all_ids) == 5


def test_build_schedule_uses_only_study_days():
    # only Mondays (weekday 0)
    sched = scheduling.build_schedule(_plan(days=[0]), start=date(2026, 1, 5))
    dates = [date.fromisoformat(d["date"]) for d in sched]
    assert all(d.weekday() == 0 for d in dates)


def test_behind_days_counts_missed_pending():
    plan = _plan()
    yesterday = date.today() - __import__("datetime").timedelta(days=1)
    schedule = {
        "days": [
            {
                "date": yesterday.isoformat(),
                "task_ids": ["t0", "t1"],
                "topic_ids": [],
                "minutes_planned": 60,
            },
            {
                "date": date.today().isoformat(),
                "task_ids": ["t2"],
                "topic_ids": [],
                "minutes_planned": 30,
            },
        ]
    }
    assert scheduling.behind_days(schedule, plan) == 1
    # mark tasks done -> no longer behind
    plan["topics"][0]["tasks"][0]["status"] = "done"
    plan["topics"][0]["tasks"][1]["status"] = "done"
    assert scheduling.behind_days(schedule, plan) == 0


def test_todays_tasks_fallback():
    plan = _plan()
    pairs = scheduling.todays_tasks(plan, None)
    assert pairs and pairs[0][1]["id"] == "t0"
