"""Business logic for the study-plan feature.

Routes stay thin; everything user-facing lives here. The LLM proposes,
Python disposes — scoring, mastery, XP, scheduling are all deterministic.
"""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import HTTPException, UploadFile, status
from pymongo.asynchronous.database import AsyncDatabase

from app.core.auth import CurrentUser
from app.study_plan import config, gamification, mastery, repository, scheduling, schemas, storage
from app.study_plan import export as plan_export
from app.study_plan.ai import grader, planner, prompts, question_gen
from app.study_plan.ai.client import get_ai_client
from app.study_plan.extractors.base import SUPPORTED_EXTENSIONS, extract_text
from app.study_plan.spaced_repetition import schedule_review

logger = logging.getLogger(__name__)


def _now() -> datetime:
    return datetime.now(UTC)


def _err(status_code: int, code: str, message: str, details: Any = None) -> HTTPException:
    return HTTPException(
        status_code=status_code,
        detail={"code": code, "message": message, "details": details},
    )


async def _owned_plan(db: AsyncDatabase, user: CurrentUser, plan_id: str) -> dict:
    plan = await repository.get_plan(db, user.id, plan_id)
    if plan is None:
        raise _err(status.HTTP_404_NOT_FOUND, "PLAN_NOT_FOUND", "Study plan not found")
    return plan


# ------------------------------------------------------- plan generation ----


async def submit_generation(
    db: AsyncDatabase, user: CurrentUser, payload: schemas.StudyPlanCreate
) -> str:
    """Resolve source material, create a job, and schedule the work."""
    topic, material_text, material_id = await _resolve_source(db, user, payload)

    job = await repository.create_job(
        db,
        {
            "user_id": user.id,
            "type": "generate_plan",
            "status": "pending",
            "stage": "queued",
            "payload": payload.model_dump(mode="json"),
        },
    )
    job_id = job["id"]

    from app.study_plan.jobs import get_job_runner

    async def work() -> None:
        await run_generation(db, user.id, payload, job_id, topic, material_text, material_id)

    get_job_runner().submit(job_id=job_id, coro_factory=work)
    return job_id


async def _resolve_source(
    db: AsyncDatabase, user: CurrentUser, payload: schemas.StudyPlanCreate
) -> tuple[str, str | None, str | None]:
    src = payload.source
    if src.type == "topic":
        topic = (src.topic or "").strip()
        if not topic:
            raise _err(status.HTTP_400_BAD_REQUEST, "TOPIC_REQUIRED", "Topic is required")
        return topic, None, None
    if src.type == "material":
        if not src.material_id:
            raise _err(status.HTTP_400_BAD_REQUEST, "MATERIAL_REQUIRED", "material_id is required")
        material = await repository.get_material(db, user.id, src.material_id)
        if material is None:
            raise _err(status.HTTP_404_NOT_FOUND, "MATERIAL_NOT_FOUND", "Material not found")
        stored = await repository.get_material_text(db, user.id, src.material_id)
        text = (stored or {}).get("text") or ""
        topic = src.topic or material.get("filename", "Uploaded material")
        return topic, text or None, src.material_id
    # upload — material_id must point at an already-uploaded material
    raise _err(status.HTTP_400_BAD_REQUEST, "BAD_SOURCE", "Use /materials/upload first")


async def run_generation(
    db: AsyncDatabase,
    user_id: str,
    payload: schemas.StudyPlanCreate,
    job_id: str,
    topic: str,
    material_text: str | None,
    material_id: str | None,
) -> None:
    """Job body: analyze → plan → validate → persist. Updates job.stage."""
    ai = get_ai_client()

    async def stage(name: str) -> None:
        await repository.update_job(db, job_id, {"stage": name})

    await stage("reading_material")
    if payload.source.focus:
        ctx_extra = {"difficult_topics": payload.source.focus}
    else:
        ctx_extra = {}

    await stage("analyzing")
    await stage("ordering_path")
    topics = await planner.generate_study_plan(
        ai,
        payload,
        topic=topic,
        material=material_text,
        student_ctx_extra=ctx_extra,
    )

    await stage("validating")
    title = payload.title or f"{topic} Study Plan"
    plan = {
        "title": title,
        "source": payload.source.model_dump(mode="json"),
        "level": payload.level,
        "language": payload.language,
        "daily_minutes": payload.daily_minutes,
        "study_days": payload.study_days,
        "deadline": payload.deadline.isoformat() if payload.deadline else None,
        "goal_type": payload.goal_type,
        "learning_style": payload.learning_style,
        "status": "active",
        "topics": [t.model_dump(mode="json") for t in topics],
        "progress": {"percent": 0.0, "minutes_done": 0, "minutes_total": 0},
        "version": 1,
    }
    from app.study_plan.ai.validator import compute_progress

    plan["progress"] = compute_progress(plan["topics"])

    await stage("saving")
    created = await repository.create_plan(db, user_id, plan)
    await repository.save_version(db, created)
    schedule_days = scheduling.build_schedule(created)
    await repository.upsert_schedule(
        db,
        user_id,
        {"plan_id": created["id"], "days": schedule_days, "last_replanned_at": _now()},
    )
    await repository.update_job(db, job_id, {"result_ref": {"plan_id": created["id"]}})

    # gamification: first plan badge + streak touch
    gam = await repository.get_gamification(db, user_id)
    plans_count = await db_count_plans(db, user_id)
    streak_fields = gamification.touch_streak(gam)
    xp_fields = gamification.award_xp(gam, 0, "plan_created")
    badges = gamification.check_badges(
        {**gam, **streak_fields, **xp_fields}, plan_count=plans_count, quiz_count=0
    )
    await repository.update_gamification(
        db,
        user_id,
        {**streak_fields, **xp_fields, "badges": badges},
    )


async def db_count_plans(db: AsyncDatabase, user_id: str) -> int:
    from app.study_plan import config

    return await db[config.COL_PLANS].count_documents({"user_id": user_id})


# ------------------------------------------------------------- plan CRUD ----


async def list_plans(
    db: AsyncDatabase,
    user: CurrentUser,
    *,
    status_filter: str | None,
    q: str | None,
    skip: int,
    limit: int,
) -> tuple[list[dict], int]:
    docs, total = await repository.list_plans(
        db, user.id, status=status_filter, q=q, skip=skip, limit=limit
    )
    return [_summary(d) for d in docs], total


def _summary(plan: dict) -> dict:
    return {
        "id": plan["id"],
        "title": plan["title"],
        "status": plan.get("status", "active"),
        "language": plan.get("language", "en"),
        "progress": plan.get("progress", {}),
        "topic_count": len(plan.get("topics", [])),
        "deadline": plan.get("deadline"),
        "last_studied_at": plan.get("last_studied_at"),
        "updated_at": plan.get("updated_at"),
    }


async def get_plan(db: AsyncDatabase, user: CurrentUser, plan_id: str) -> dict:
    plan = await _owned_plan(db, user, plan_id)
    sched = await repository.get_schedule(db, user.id, plan_id)
    return {**plan, "schedule": sched, "behind_days": scheduling.behind_days(sched, plan)}


async def patch_plan(
    db: AsyncDatabase, user: CurrentUser, plan_id: str, patch: schemas.StudyPlanPatch
) -> dict:
    await _owned_plan(db, user, plan_id)
    fields = {k: v for k, v in patch.model_dump(exclude_none=True).items()}
    if "deadline" in fields and fields["deadline"] is not None:
        fields["deadline"] = (
            fields["deadline"].isoformat()
            if hasattr(fields["deadline"], "isoformat")
            else fields["deadline"]
        )
    updated = await repository.patch_plan(db, user.id, plan_id, fields)
    if updated is None:
        raise _err(status.HTTP_404_NOT_FOUND, "PLAN_NOT_FOUND", "Study plan not found")
    return updated


async def put_topics(
    db: AsyncDatabase, user: CurrentUser, plan_id: str, body: schemas.TopicsUpdate
) -> dict:
    plan = await _owned_plan(db, user, plan_id)
    topics = [t.model_dump(mode="json") for t in body.topics]
    for i, t in enumerate(topics):
        t["order"] = i
        _sync_topic_status(t)
    from app.study_plan.ai.validator import compute_progress

    progress = compute_progress(topics)
    updated = await repository.put_topics(db, user.id, plan_id, topics, body.version, progress)
    if updated is None:
        raise _err(
            status.HTTP_409_CONFLICT,
            "VERSION_CONFLICT",
            "Plan was modified elsewhere. Reload and try again.",
            {"current_version": plan.get("version")},
        )
    await repository.save_version(db, updated)
    # rebuild schedule from scratch (cheap, deterministic)
    sched = scheduling.build_schedule(updated)
    await repository.upsert_schedule(
        db, user.id, {"plan_id": plan_id, "days": sched, "last_replanned_at": _now()}
    )
    return updated


def _sync_topic_status(topic: dict) -> None:
    """Topic is done iff all its tasks are done (and vice-versa handled by UI)."""
    tasks = topic.get("tasks", [])
    topic["status"] = (
        "done" if tasks and all(t.get("status") == "done" for t in tasks) else "pending"
    )


async def patch_task(
    db: AsyncDatabase,
    user: CurrentUser,
    plan_id: str,
    task_id: str,
    patch: schemas.TaskPatch,
) -> dict:
    plan = await _owned_plan(db, user, plan_id)
    topics = [dict(t) for t in plan.get("topics", [])]
    found = False
    for topic in topics:
        for task in topic.get("tasks", []):
            if task["id"] == task_id:
                found = True
                for k, v in patch.model_dump(exclude_none=True).items():
                    task[k] = v.isoformat() if hasattr(v, "isoformat") else v
                if patch.status == "done":
                    task["completed_at"] = _now().isoformat()
                elif patch.status == "pending":
                    task["completed_at"] = None
                break
        if found:
            break
    if not found:
        raise _err(status.HTTP_404_NOT_FOUND, "TASK_NOT_FOUND", "Task not found")
    for topic in topics:
        _sync_topic_status(topic)
    from app.study_plan.ai.validator import compute_progress

    updated = await repository.put_topics(
        db,
        user.id,
        plan_id,
        [schemas.Topic(**t).model_dump(mode="json") for t in topics],
        plan["version"],
        compute_progress(topics),
    )
    if updated is None:
        raise _err(status.HTTP_409_CONFLICT, "VERSION_CONFLICT", "Plan changed; retry")
    # XP for completing a task + activity touch
    if patch.status == "done":
        await _touch_gamification(db, user.id, xp=config.XP_PER_TASK, reason="task_done")
        await repository.patch_plan(db, user.id, plan_id, {"last_studied_at": _now()})
    return updated


async def _touch_gamification(db, user_id: str, xp: int = 0, reason: str = "") -> dict:
    gam = await repository.get_gamification(db, user_id)
    fields = gamification.touch_streak(gam)
    if xp:
        fields.update(gamification.award_xp(gam, xp, reason))
    return await repository.update_gamification(db, user_id, fields)


async def duplicate_plan(db: AsyncDatabase, user: CurrentUser, plan_id: str) -> dict:
    plan = await _owned_plan(db, user, plan_id)
    copy = {
        k: v
        for k, v in plan.items()
        if k not in {"id", "user_id", "version", "created_at", "updated_at", "progress", "schedule"}
    }
    copy["title"] = f"{plan['title']} (copy)"
    copy["topics"] = [dict(t) for t in plan.get("topics", [])]
    for t in copy["topics"]:
        for task in t.get("tasks", []):
            task["status"] = "pending"
            task["completed_at"] = None
            task["actual_minutes"] = 0
        t["status"] = "pending"
        t["mastery"] = "not_started"
    from app.study_plan.ai.validator import compute_progress

    copy["progress"] = compute_progress(copy["topics"])
    return await repository.duplicate_plan(db, user.id, plan, copy)


async def delete_plan(db: AsyncDatabase, user: CurrentUser, plan_id: str) -> None:
    await _owned_plan(db, user, plan_id)
    await repository.delete_plan(db, user.id, plan_id)


async def list_versions(db: AsyncDatabase, user: CurrentUser, plan_id: str) -> list[dict]:
    await _owned_plan(db, user, plan_id)
    return await repository.list_versions(db, user.id, plan_id)


async def restore_version(db: AsyncDatabase, user: CurrentUser, plan_id: str, version: int) -> dict:
    plan = await _owned_plan(db, user, plan_id)
    snap = await repository.get_version(db, user.id, plan_id, version)
    if snap is None:
        raise _err(status.HTTP_404_NOT_FOUND, "VERSION_NOT_FOUND", "Version not found")
    await repository.save_version(db, plan)  # keep current as snapshot first
    updated = await repository.patch_plan(
        db, user.id, plan_id, {"topics": snap["topics"], "title": snap.get("title")}
    )
    if updated:
        from app.study_plan.ai.validator import compute_progress

        await repository.patch_plan(
            db, user.id, plan_id, {"progress": compute_progress(snap["topics"])}
        )
    return updated or plan


# ------------------------------------------------------------- schedule -----


async def today_tasks(db: AsyncDatabase, user: CurrentUser) -> list[dict]:
    """Aggregate today's scheduled tasks across the user's active plans."""
    docs, _ = await repository.list_plans(db, user.id, status="active", limit=10)
    out: list[dict] = []
    for plan in docs:
        sched = await repository.get_schedule(db, user.id, plan["id"])
        tasks = scheduling.todays_tasks(plan, sched)
        for topic, task in tasks[:5]:
            out.append(
                {
                    "plan_id": plan["id"],
                    "plan_title": plan.get("title"),
                    "topic_id": topic.get("id"),
                    "topic_title": topic.get("title"),
                    "task_id": task.get("id"),
                    "task_title": task.get("title"),
                    "task_type": task.get("type"),
                    "est_minutes": task.get("est_minutes"),
                }
            )
    return out


async def get_schedule(db: AsyncDatabase, user: CurrentUser, plan_id: str) -> dict:
    plan = await _owned_plan(db, user, plan_id)
    sched = await repository.get_schedule(db, user.id, plan_id)
    if sched is None:
        days = scheduling.build_schedule(plan)
        sched = await repository.upsert_schedule(db, user.id, {"plan_id": plan_id, "days": days})
    return {
        **sched,
        "behind_days": scheduling.behind_days(sched, plan),
        "today": [
            {
                "topic": t.get("title"),
                "task": task.get("title"),
                "task_id": task["id"],
                "est_minutes": task.get("est_minutes"),
            }
            for t, task in scheduling.todays_tasks(plan, sched)
        ],
    }


async def replan_schedule(db: AsyncDatabase, user: CurrentUser, plan_id: str) -> dict:
    plan = await _owned_plan(db, user, plan_id)
    days = scheduling.build_schedule(plan)  # restarts from today
    sched = await repository.upsert_schedule(
        db,
        user.id,
        {"plan_id": plan_id, "days": days, "last_replanned_at": _now()},
    )
    return {**sched, "behind_days": scheduling.behind_days(sched, plan)}


# ----------------------------------------------------------------- quiz ----


async def _topic_of(plan: dict, topic_id: str | None) -> dict:
    if topic_id:
        for t in plan.get("topics", []):
            if t["id"] == topic_id:
                return t
        raise _err(status.HTTP_404_NOT_FOUND, "TOPIC_NOT_FOUND", "Topic not found")
    # plan scope → first topic with pending quiz-able content
    for t in plan.get("topics", []):
        return t
    raise _err(status.HTTP_400_BAD_REQUEST, "EMPTY_PLAN", "Plan has no topics")


async def start_quiz(
    db: AsyncDatabase,
    user: CurrentUser,
    plan_id: str,
    body: schemas.QuizStartIn,
) -> dict:
    plan = await _owned_plan(db, user, plan_id)
    if body.scope == "plan":
        topics = plan.get("topics", [])[:5]
        if not topics:
            raise _err(status.HTTP_400_BAD_REQUEST, "EMPTY_PLAN", "Plan has no topics")
    else:
        topics = [await _topic_of(plan, body.topic_id)]
    ai = get_ai_client()

    # weak-spot scope: reuse wrong concepts from past attempts
    weak: list[str] | None = None
    if body.mode == "practice" and len(topics) == 1:
        past = await repository.list_attempts(
            db, user.id, plan_id=plan_id, topic_id=topics[0]["id"], limit=10
        )
        weak = mastery.weakest_concepts(past) or None

    material_excerpt = await _material_excerpt(db, user.id, plan)
    count = max(config.QUIZ_MIN_QUESTIONS, min(body.count, config.QUIZ_MAX_QUESTIONS))

    # generate (or reuse cached) questions per topic, then merge
    questions: list[dict] = []
    per_topic = max(1, count // len(topics))
    for topic in topics:
        bank = await repository.find_question_bank(
            db, user.id, plan_id, topic["id"], plan.get("language", "en")
        )
        if bank and len(bank.get("questions", [])) >= per_topic:
            qs = bank["questions"][:per_topic]
        else:
            qs = await question_gen.generate_question_bank(
                ai,
                plan_id=plan_id,
                topic=topic,
                material_excerpt=material_excerpt,
                language=plan.get("language", "en"),
                count=per_topic,
                difficulty=body.difficulty,
                weak_concepts=weak if len(topics) == 1 else None,
            )
            await repository.save_question_bank(
                db,
                {
                    "user_id": user.id,
                    "plan_id": plan_id,
                    "topic_id": topic["id"],
                    "language": plan.get("language", "en"),
                    "questions": qs,
                },
            )
        questions.extend(qs)
    questions = questions[:count]

    public = [question_gen.to_public_question(q) for q in questions]
    attempt = await repository.create_attempt(
        db,
        {
            "user_id": user.id,
            "plan_id": plan_id,
            "topic_id": topics[0]["id"] if len(topics) == 1 else None,
            "mode": body.mode,
            "scope": body.scope,
            "status": "in_progress",
            "questions": questions,  # full, with answers — server-side only
            "answers": [],
            "started_at": _now(),
        },
    )
    await _touch_gamification(db, user.id)
    return {"attempt_id": attempt["id"], "mode": body.mode, "questions": public}


async def _material_excerpt(db, user_id: str, plan: dict) -> str | None:
    material_id = (plan.get("source") or {}).get("material_id")
    if not material_id:
        return None
    stored = await repository.get_material_text(db, user_id, material_id)
    text = (stored or {}).get("text") or ""
    return text[: config.AI_CHUNK_CHARS] or None


async def _attempt_question(attempt: dict, question_id: str) -> dict:
    for q in attempt.get("questions", []):
        if q["id"] == question_id:
            return q
    raise _err(status.HTTP_404_NOT_FOUND, "QUESTION_NOT_FOUND", "Question not found")


async def practice_answer(
    db: AsyncDatabase, user: CurrentUser, attempt_id: str, body: schemas.AnswerIn
) -> dict:
    attempt = await repository.get_attempt(db, user.id, attempt_id)
    if attempt is None:
        raise _err(status.HTTP_404_NOT_FOUND, "ATTEMPT_NOT_FOUND", "Attempt not found")
    if attempt.get("mode") != "practice":
        raise _err(
            status.HTTP_400_BAD_REQUEST,
            "NOT_PRACTICE",
            "Instant feedback is only available in practice mode",
        )
    q = await _attempt_question(attempt, body.question_id)
    ai = get_ai_client()
    correct, base, feedback = await grader.grade_answer(ai, q, body.answer)
    score = grader.weighted_score(base, body.confidence, body.hints_used)

    answers = list(attempt.get("answers", []))
    answers = [a for a in answers if a.get("question_id") != body.question_id]
    answers.append(
        {
            "question_id": body.question_id,
            "answer": body.answer,
            "correct": correct,
            "confidence": body.confidence,
            "hints_used": body.hints_used,
            "time_ms": body.time_ms,
            "score": score,
        }
    )
    await repository.update_attempt(db, user.id, attempt_id, {"answers": answers})

    return {
        "question_id": body.question_id,
        "correct": correct,
        "correct_answer": _public_answer(q),
        "explanation": feedback or q.get("explanation", ""),
        "score": score,
    }


def _public_answer(q: dict) -> Any:
    t = q["type"]
    if t in {"mcq", "multi_select"}:
        idx = q.get("correct")
        options = q.get("options", [])
        if isinstance(idx, list):
            return [options[i] for i in idx if i < len(options)]
        return options[idx] if isinstance(idx, int) and idx < len(options) else idx
    if t == "true_false":
        return "True" if q.get("correct") else "False"
    return q.get("correct")


async def submit_quiz(
    db: AsyncDatabase, user: CurrentUser, attempt_id: str, body: schemas.SubmitIn
) -> dict:
    attempt = await repository.get_attempt(db, user.id, attempt_id)
    if attempt is None:
        raise _err(status.HTTP_404_NOT_FOUND, "ATTEMPT_NOT_FOUND", "Attempt not found")
    if attempt.get("status") == "submitted":
        raise _err(status.HTTP_400_BAD_REQUEST, "ALREADY_SUBMITTED", "Already submitted")

    questions = {q["id"]: q for q in attempt.get("questions", [])}
    # merge practice answers with submitted answers
    existing = {a["question_id"]: a for a in attempt.get("answers", [])}
    ai = get_ai_client()

    results: list[dict] = []
    total_score = 0.0
    correct_count = 0
    total_ms = 0
    for qid, q in questions.items():
        ans = existing.get(qid)
        submitted = next((a for a in body.answers if a.question_id == qid), None)
        if submitted is not None:
            ans = {
                "answer": submitted.answer,
                "confidence": submitted.confidence,
                "hints_used": submitted.hints_used,
                "time_ms": submitted.time_ms,
            }
        answer = (ans or {}).get("answer")
        confidence = (ans or {}).get("confidence", "sure")
        hints_used = int((ans or {}).get("hints_used", 0))
        time_ms = int((ans or {}).get("time_ms", 0))
        total_ms += time_ms

        correct, base, feedback = await grader.grade_answer(ai, q, answer)
        score = grader.weighted_score(base, confidence, hints_used)
        if correct:
            correct_count += 1
        total_score += score
        results.append(
            {
                "question": question_gen.to_public_question(q),
                "chosen": answer,
                "correct": correct,
                "correct_answer": _public_answer(q),
                "explanation": feedback or q.get("explanation", ""),
                "confidence": confidence,
                "hints_used": hints_used,
                "score": score,
            }
        )

    n = max(len(questions), 1)
    accuracy = round(correct_count / n, 3)
    score_pct = round(total_score / n * 100, 1)

    # mastery + XP (ownership already enforced by get_attempt scoping)
    topic_id = attempt.get("topic_id")
    new_mastery = "not_started"
    if topic_id:
        past = await repository.list_attempts(
            db, user.id, plan_id=attempt["plan_id"], topic_id=topic_id, limit=20
        )
        past.append({"status": "submitted", "accuracy": accuracy, "submitted_at": _now()})
        new_mastery, _ = mastery.compute_mastery(past)
        await _update_topic_mastery(db, user, attempt["plan_id"], topic_id, new_mastery)

    xp = correct_count * config.XP_PER_QUESTION
    if new_mastery == "mastered":
        xp += config.XP_PER_MASTERY
    await _touch_gamification(db, user.id, xp=xp, reason="quiz_submit")

    per_topic: dict[str, float] = {}
    for r in results:
        cid = r["question"].get("concept") or "general"
        per_topic.setdefault(cid, []).append(r["score"])
    per_topic = {k: round(sum(v) / len(v), 3) for k, v in per_topic.items()}

    await repository.update_attempt(
        db,
        user.id,
        attempt_id,
        {
            "status": "submitted",
            "answers": [
                {
                    "question_id": r["question"]["id"],
                    "answer": r["chosen"],
                    "correct": r["correct"],
                    "confidence": r["confidence"],
                    "hints_used": r["hints_used"],
                    "time_ms": 0,
                    "score": r["score"],
                }
                for r in results
            ],
            "score": score_pct,
            "accuracy": accuracy,
            "results": results,
            "submitted_at": _now(),
        },
    )

    return {
        "attempt_id": attempt_id,
        "score": score_pct,
        "accuracy": accuracy,
        "total_questions": n,
        "correct_count": correct_count,
        "time_ms": total_ms,
        "xp_earned": xp,
        "results": results,
        "per_topic": per_topic,
        "mastery": new_mastery,
    }


async def _update_topic_mastery(db, user, plan_id: str, topic_id: str, level: str) -> None:
    plan = await _owned_plan(db, user, plan_id)
    topics = [dict(t) for t in plan.get("topics", [])]
    changed = False
    for t in topics:
        if t["id"] == topic_id:
            t["mastery"] = level
            changed = True
    if not changed:
        return
    for t in topics:
        _sync_topic_status(t)
    from app.study_plan.ai.validator import compute_progress

    await repository.put_topics(
        db,
        user.id,
        plan_id,
        [schemas.Topic(**t).model_dump(mode="json") for t in topics],
        plan["version"],
        compute_progress(topics),
    )


async def get_attempt_public(db, user, attempt_id: str) -> dict:
    """Return an attempt's questions without answers (client-safe)."""
    attempt = await repository.get_attempt(db, user.id, attempt_id)
    if attempt is None:
        raise _err(status.HTTP_404_NOT_FOUND, "ATTEMPT_NOT_FOUND", "Attempt not found")
    return {
        "attempt_id": attempt["id"],
        "mode": attempt.get("mode"),
        "status": attempt.get("status"),
        "plan_id": attempt.get("plan_id"),
        "topic_id": attempt.get("topic_id"),
        "questions": [question_gen.to_public_question(q) for q in attempt.get("questions", [])],
        "results": attempt.get("results") if attempt.get("status") == "submitted" else None,
    }


async def list_attempts(db, user, plan_id: str) -> list[dict]:
    await _owned_plan(db, user, plan_id)
    docs = await repository.list_attempts(db, user.id, plan_id=plan_id)
    return [
        {
            "id": a["id"],
            "topic_id": a.get("topic_id"),
            "mode": a.get("mode"),
            "score": a.get("score", 0),
            "accuracy": a.get("accuracy", 0),
            "total_questions": len(a.get("questions", [])),
            "submitted_at": a.get("submitted_at"),
            "created_at": a.get("created_at"),
        }
        for a in docs
    ]


# ------------------------------------------------------------ flashcards ----


def _cards_from_topic(topic: dict, plan_id: str) -> list[dict]:
    cards = []
    for concept in topic.get("key_concepts", [])[:10]:
        cards.append(
            {
                "id": uuid.uuid4().hex[:12],
                "user_id": "",  # filled by caller
                "plan_id": plan_id,
                "topic_id": topic["id"],
                "front": f"What is '{concept}' in {topic['title']}?",
                "back": f"{concept} — key concept of {topic['title']}. "
                f"{topic.get('summary', '')}",
                "ease": config.SM2_EASE_START,
                "interval_days": 0,
                "reps": 0,
                "due_at": _now(),
                "created_at": _now(),
            }
        )
    for task in topic.get("tasks", []):
        cards.append(
            {
                "id": uuid.uuid4().hex[:12],
                "user_id": "",
                "plan_id": plan_id,
                "topic_id": topic["id"],
                "front": f"Task: {task['title']} — what should you do?",
                "back": f"{task['title']} ({task['type']}, ~{task['est_minutes']} min)",
                "ease": config.SM2_EASE_START,
                "interval_days": 0,
                "reps": 0,
                "due_at": _now(),
                "created_at": _now(),
            }
        )
    return cards


async def generate_flashcards(
    db: AsyncDatabase, user: CurrentUser, plan_id: str, topic_id: str
) -> dict:
    plan = await _owned_plan(db, user, plan_id)
    topic = await _topic_of(plan, topic_id)
    cards = _cards_from_topic(topic, plan_id)
    # add cards from previously missed questions
    past = await repository.list_attempts(
        db, user.id, plan_id=plan_id, topic_id=topic["id"], limit=5
    )
    for attempt in past:
        for res in attempt.get("results", []):
            if res.get("correct") is False:
                q = res.get("question", {})
                cards.append(
                    {
                        "id": uuid.uuid4().hex[:12],
                        "user_id": user.id,
                        "plan_id": plan_id,
                        "topic_id": topic["id"],
                        "front": q.get("prompt", "Missed question"),
                        "back": str(res.get("correct_answer", "")),
                        "ease": config.SM2_EASE_START,
                        "interval_days": 0,
                        "reps": 0,
                        "due_at": _now(),
                        "created_at": _now(),
                    }
                )
    for c in cards:
        c["user_id"] = user.id
    await repository.create_flashcards(db, cards[:30])
    return {"created": min(len(cards), 30)}


async def due_flashcards(db: AsyncDatabase, user: CurrentUser) -> list[dict]:
    cards = await repository.due_flashcards(db, user.id)
    return [
        {
            "id": c["id"],
            "topic_id": c.get("topic_id"),
            "front": c.get("front"),
            "back": c.get("back"),
            "ease": c.get("ease"),
            "interval_days": c.get("interval_days"),
            "due_at": c.get("due_at"),
        }
        for c in cards
    ]


async def list_flashcards(
    db: AsyncDatabase, user: CurrentUser, plan_id: str, topic_id: str | None
) -> list[dict]:
    await _owned_plan(db, user, plan_id)
    cards = await repository.list_flashcards(db, user.id, topic_id)
    return [
        {
            k: c.get(k)
            for k in ("id", "topic_id", "front", "back", "ease", "interval_days", "due_at", "reps")
        }
        for c in cards
    ]


async def review_flashcard(
    db: AsyncDatabase, user: CurrentUser, card_id: str, quality: int
) -> dict:
    card = await repository.get_flashcard(db, user.id, card_id)
    if card is None:
        raise _err(status.HTTP_404_NOT_FOUND, "CARD_NOT_FOUND", "Flashcard not found")
    fields = schedule_review(card, quality)
    updated = await repository.update_flashcard(db, user.id, card_id, fields)
    return {
        k: updated.get(k)
        for k in ("id", "topic_id", "front", "back", "ease", "interval_days", "due_at", "reps")
    }


# ---------------------------------------------------------------- notes ----


async def get_or_generate_notes(
    db: AsyncDatabase, user: CurrentUser, plan_id: str, topic_id: str
) -> dict:
    plan = await _owned_plan(db, user, plan_id)
    topic = await _topic_of(plan, topic_id)
    existing = await repository.get_note(db, user.id, plan_id, topic_id)
    if existing:
        return {
            "topic_id": topic_id,
            "markdown": existing["markdown"],
            "generated_at": existing.get("generated_at"),
        }
    ai = get_ai_client()
    markdown = await ai.generate_text(
        system=prompts.SYSTEM_NOTES,
        prompt=prompts.notes_prompt(
            topic["title"], topic.get("key_concepts", []), plan.get("language", "en")
        ),
    )
    await repository.upsert_note(db, user.id, plan_id, topic_id, markdown)
    return {"topic_id": topic_id, "markdown": markdown, "generated_at": _now()}


# -------------------------------------------------------------- remedial ----


async def suggest_remedial(
    db: AsyncDatabase, user: CurrentUser, plan_id: str, topic_id: str
) -> dict:
    plan = await _owned_plan(db, user, plan_id)
    topic = await _topic_of(plan, topic_id)
    past = await repository.list_attempts(db, user.id, plan_id=plan_id, topic_id=topic_id, limit=10)
    missed = mastery.weakest_concepts(past)
    ai = get_ai_client()
    tasks = await planner.suggest_remedial(ai, topic["title"], missed)
    return {
        "topic_id": topic_id,
        "title": f"Remedial: {topic['title']}",
        "tasks": [t.model_dump(mode="json") for t in tasks],
    }


# --------------------------------------------------------------- export ----


async def export_ics(db: AsyncDatabase, user: CurrentUser, plan_id: str) -> str:
    plan = await _owned_plan(db, user, plan_id)
    sched = await repository.get_schedule(db, user.id, plan_id)
    return plan_export.schedule_to_ics(plan, sched)


async def export_pdf(db: AsyncDatabase, user: CurrentUser, plan_id: str) -> bytes:
    plan = await _owned_plan(db, user, plan_id)
    return plan_export.plan_to_pdf(plan)


# ------------------------------------------------------------ materials ----


async def upload_material(db: AsyncDatabase, user: CurrentUser, file: UploadFile) -> dict:
    filename = file.filename or "upload"
    ext = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in SUPPORTED_EXTENSIONS:
        raise _err(
            status.HTTP_400_BAD_REQUEST,
            "UNSUPPORTED_TYPE",
            f"Unsupported file type '{ext}'. Use PDF, DOCX or PPTX.",
        )
    max_bytes = config.MAX_UPLOAD_BYTES_FALLBACK
    # Reject early on declared size, then stream with a hard cap so a
    # missing/lying Content-Length cannot exhaust memory.
    declared = getattr(file, "size", None)
    if declared is not None and declared > max_bytes:
        raise _err(
            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            "FILE_TOO_LARGE",
            "File exceeds the maximum upload size.",
        )
    chunks: list[bytes] = []
    total = 0
    while chunk := await file.read(1024 * 1024):
        total += len(chunk)
        if total > max_bytes:
            raise _err(
                status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                "FILE_TOO_LARGE",
                "File exceeds the maximum upload size.",
            )
        chunks.append(chunk)
    data = b"".join(chunks)
    try:
        result = extract_text(filename, data)
    except Exception as exc:  # noqa: BLE001
        logger.warning("material extraction failed for %s: %s", filename, exc)
        raise _err(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "EXTRACTION_FAILED",
            "Could not extract text from this file. Check that it is a "
            "valid, text-based PDF, DOCX or PPTX.",
        ) from exc

    url = await storage.upload_bytes(data, filename)
    material = await repository.create_material(
        db,
        {
            "user_id": user.id,
            "filename": filename,
            "type": ext.lstrip("."),
            "size": len(data),
            "cloudinary_url": url,
            "extracted_text_ref": None,
            "page_count": result.page_count,
        },
    )
    await repository.save_material_text(db, material["id"], user.id, result.text, result.pages)
    return {
        "id": material["id"],
        "filename": filename,
        "type": ext.lstrip("."),
        "size": len(data),
        "cloudinary_url": url,
        "page_count": result.page_count,
        "created_at": material.get("created_at"),
    }


async def list_materials(db: AsyncDatabase, user: CurrentUser) -> list[dict]:
    docs = await repository.list_materials(db, user.id)
    return [
        {
            k: m.get(k)
            for k in (
                "id",
                "filename",
                "type",
                "size",
                "cloudinary_url",
                "page_count",
                "created_at",
            )
        }
        for m in docs
    ]


# ---------------------------------------------------------- gamification ---


async def get_gamification(db: AsyncDatabase, user: CurrentUser) -> dict:
    gam = await repository.get_gamification(db, user.id)
    quiz_count = await db[config.COL_ATTEMPTS].count_documents(
        {"user_id": user.id, "status": "submitted"}
    )
    plan_count = await db_count_plans(db, user.id)
    badges = gamification.check_badges(gam, plan_count=plan_count, quiz_count=quiz_count)
    if set(badges) != set(gam.get("badges", [])):
        gam = await repository.update_gamification(db, user.id, {"badges": badges})
    return {
        "xp": gam.get("xp", 0),
        "streak": gam.get("streak", 0),
        "freezes": gam.get("freezes", 0),
        "last_active_date": gam.get("last_active_date"),
        "badges": gam.get("badges", []),
    }
