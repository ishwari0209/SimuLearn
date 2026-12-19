"""Day-by-day schedule generation and re-planning.

Pure functions — no DB access — so they're trivially testable.
"""

from __future__ import annotations

from datetime import date, timedelta

from app.study_plan import config


def _iter_study_dates(start: date, study_days: list[int], weeks: int = 12):
    """Yield dates that fall on configured study days (0=Mon … 6=Sun)."""
    allowed = set(study_days or [0, 1, 2, 3, 4, 5, 6])
    d = start
    end = start + timedelta(weeks=weeks)
    while d <= end:
        if d.weekday() in allowed:
            yield d
        d += timedelta(days=1)


def _pending_tasks(plan: dict) -> list[tuple[dict, dict]]:
    return [
        (topic, task)
        for topic in plan.get("topics", [])
        for task in topic.get("tasks", [])
        if task.get("status") != "done"
    ]


def build_schedule(plan: dict, *, start: date | None = None) -> list[dict]:
    """Allocate pending tasks across study days, in plan order.

    A day closes when adding the next task would exceed daily_minutes and the
    day is non-empty (each day gets at least one task).
    """
    start = start or date.today()
    daily = int(plan.get("daily_minutes", 30))
    study_days = plan.get("study_days") or [0, 1, 2, 3, 4, 5, 6]
    pending = _pending_tasks(plan)

    days: list[dict] = []
    day_date: date | None = None
    day_task_ids: list[str] = []
    day_minutes = 0

    def flush(d: date) -> None:
        nonlocal day_task_ids, day_minutes
        if day_task_ids:
            days.append(
                {
                    "date": d.isoformat(),
                    "task_ids": list(day_task_ids),
                    "topic_ids": _topic_ids_for(plan, day_task_ids),
                    "minutes_planned": day_minutes,
                }
            )
            day_task_ids, day_minutes = [], 0

    for d in _iter_study_dates(start, study_days):
        if not pending:
            break
        if day_date is not None and day_date != d:
            flush(day_date)
        day_date = d
        while pending:
            _, task = pending[0]
            est = int(task.get("est_minutes", config.MIN_TASK_MINUTES))
            if day_minutes + est > daily and day_task_ids:
                break
            pending.pop(0)
            day_task_ids.append(task["id"])
            day_minutes += est
        if pending and day_minutes >= daily:
            flush(d)
            day_date = None

    if day_task_ids and day_date is not None:
        flush(day_date)
    return days


def _topic_ids_for(plan: dict, task_ids: list[str]) -> list[str]:
    wanted = set(task_ids)
    return [
        topic["id"]
        for topic in plan.get("topics", [])
        if any(t["id"] in wanted for t in topic.get("tasks", []))
    ]


def behind_days(schedule: dict | None, plan: dict, today: date | None = None) -> int:
    """Count past study days that still have pending scheduled tasks."""
    if not schedule:
        return 0
    today = today or date.today()
    done_ids = {
        task["id"]
        for topic in plan.get("topics", [])
        for task in topic.get("tasks", [])
        if task.get("status") == "done"
    }
    missed = 0
    for day in schedule.get("days", []):
        try:
            d = date.fromisoformat(str(day["date"]))
        except (KeyError, ValueError):
            continue
        if d < today and any(tid not in done_ids for tid in day.get("task_ids", [])):
            missed += 1
    return missed


def todays_tasks(
    plan: dict, schedule: dict | None, today: date | None = None
) -> list[tuple[dict, dict]]:
    """(topic, task) pairs scheduled for today, else the next study day,
    else the first pending tasks."""
    today = today or date.today()
    task_ids: list[str] = []
    if schedule:
        for day in schedule.get("days", []):
            try:
                d = date.fromisoformat(str(day["date"]))
            except (KeyError, ValueError):
                continue
            if d >= today:
                task_ids = list(day.get("task_ids", []))
                break
    if not task_ids:
        task_ids = [task["id"] for _, task in _pending_tasks(plan)][:5]
    wanted = set(task_ids)
    return [(topic, task) for topic, task in _pending_tasks(plan) if task["id"] in wanted]


def next_pending(plan: dict) -> list[tuple[dict, dict]]:
    return _pending_tasks(plan)[:5]
