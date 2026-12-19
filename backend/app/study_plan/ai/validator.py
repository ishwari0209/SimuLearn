"""Deterministic validation of AI-proposed study plans.

The LLM proposes; this module disposes: clamps durations, dedupes, fixes
prerequisite references, enforces task counts and the time budget.
"""

from __future__ import annotations

import re
import uuid

from app.study_plan import config, schemas


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", s.strip().lower())


def _clamp(value: int, lo: int, hi: int) -> int:
    return max(lo, min(hi, value))


def _task_id() -> str:
    return uuid.uuid4().hex[:12]


def _topic_id() -> str:
    return uuid.uuid4().hex[:12]


_TASK_TYPES = {"read", "watch", "practice", "quiz", "revise"}
_DIFFICULTIES = {"easy", "medium", "hard"}


def _coerce_difficulty(value: str) -> str:
    v = str(value).strip().lower()
    return v if v in _DIFFICULTIES else "medium"


def _coerce_task_type(value: str) -> str:
    v = str(value).strip().lower()
    return v if v in _TASK_TYPES else "read"


def _to_int(value, default: int) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def validate_plan_draft(draft, ctx: dict) -> list[schemas.Topic]:
    """Validate + normalize an AI draft into persisted Topic models."""
    seen_titles: set[str] = set()
    topics: list[schemas.Topic] = []

    for raw in draft.topics[: config.MAX_TOPICS]:
        key = _norm(raw.title)
        if not key or key in seen_titles:
            continue
        seen_titles.add(key)

        tasks = _clean_tasks(raw.tasks, raw.title)
        est = _clamp(
            sum(t.est_minutes for t in tasks), config.MIN_TOPIC_MINUTES, config.MAX_TOPIC_MINUTES
        )

        topics.append(
            schemas.Topic(
                id=_topic_id(),
                order=len(topics),
                title=str(raw.title).strip(),
                summary=str(raw.summary or "").strip(),
                difficulty=_coerce_difficulty(raw.difficulty),
                est_minutes=est,
                key_concepts=_dedupe([str(c) for c in raw.key_concepts]),
                prerequisites=_dedupe([str(p) for p in raw.prerequisites]),
                source_pages=sorted({int(p) for p in raw.source_pages if str(p).isdigit()}),
                status="pending",
                mastery="not_started",
                tasks=tasks,
            )
        )

    if not topics:
        raise ValueError("AI returned no usable topics")

    _resolve_prerequisites(topics)
    _enforce_time_budget(topics, ctx)
    return topics


def _clean_tasks(raw_tasks, topic_title: str) -> list[schemas.Task]:
    seen: set[str] = set()
    tasks: list[schemas.Task] = []
    for t in raw_tasks or []:
        key = _norm(getattr(t, "title", "") or "")
        if not key or key in seen:
            continue
        seen.add(key)
        tasks.append(
            schemas.Task(
                id=_task_id(),
                type=_coerce_task_type(getattr(t, "type", "read")),
                title=str(t.title).strip(),
                est_minutes=_clamp(
                    _to_int(getattr(t, "est_minutes", 30), 30),
                    config.MIN_TASK_MINUTES,
                    config.MAX_TASK_MINUTES,
                ),
            )
        )
        if len(tasks) >= config.TASKS_PER_TOPIC[1]:
            break
    # guarantee a minimum of tasks per topic
    while len(tasks) < config.TASKS_PER_TOPIC[0]:
        tasks.append(
            schemas.Task(
                id=_task_id(),
                type="revise",
                title=f"Review {topic_title}",
                est_minutes=config.MIN_TASK_MINUTES,
            )
        )
    return tasks


def _dedupe(items: list[str]) -> list[str]:
    seen: set[str] = set()
    out = []
    for i in items:
        k = _norm(i)
        if k and k not in seen:
            seen.add(k)
            out.append(i.strip())
    return out


def _resolve_prerequisites(topics: list[schemas.Topic]) -> None:
    """Prerequisites may reference titles or ids; keep only real earlier refs."""
    by_title = {_norm(t.title): t.id for t in topics}
    for t in topics:
        resolved = []
        for p in t.prerequisites:
            pid = by_title.get(_norm(p))
            # also allow direct id references
            pid = pid or (p if any(x.id == p for x in topics) else None)
            if pid and pid != t.id and pid not in resolved:
                resolved.append(pid)
        t.prerequisites = resolved


def _enforce_time_budget(topics: list[schemas.Topic], ctx: dict) -> None:
    """Scale task durations down if the plan exceeds the student's budget."""
    daily = int(ctx.get("daily_minutes") or 30)
    days = ctx.get("study_days") or 7
    weeks = ctx.get("plan_weeks") or config.DEFAULT_PLAN_WEEKS
    budget = daily * int(days) * int(weeks) * config.SCHEDULE_SLACK

    total = sum(t.est_minutes for topic in topics for t in topic.tasks)
    if total <= budget or total == 0:
        return
    scale = budget / total
    for topic in topics:
        for task in topic.tasks:
            task.est_minutes = max(config.MIN_TASK_MINUTES, round(task.est_minutes * scale))
        topic.est_minutes = sum(t.est_minutes for t in topic.tasks)


def compute_progress(topics: list[dict]) -> dict:
    total_tasks = sum(len(t.get("tasks", [])) for t in topics)
    done_tasks = sum(
        1 for t in topics for task in t.get("tasks", []) if task.get("status") == "done"
    )
    minutes_done = sum(
        task.get("actual_minutes") or 0 for t in topics for task in t.get("tasks", [])
    )
    minutes_total = sum(task.get("est_minutes", 0) for t in topics for task in t.get("tasks", []))
    percent = round(done_tasks / total_tasks * 100, 1) if total_tasks else 0.0
    return {
        "percent": percent,
        "minutes_done": minutes_done,
        "minutes_total": minutes_total,
    }
