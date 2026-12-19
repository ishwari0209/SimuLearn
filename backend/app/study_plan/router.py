"""HTTP routes for the study-plan feature.

All endpoints require a verified user (see app/core/auth.py) and are
user-scoped — a user can never read or modify another user's data.
"""

import hashlib

from fastapi import APIRouter, Body, Depends, File, Query, Request, UploadFile
from fastapi.responses import Response
from pymongo.asynchronous.database import AsyncDatabase
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.auth import CurrentUser, get_current_user
from app.core.config import get_settings
from app.core.db import get_db
from app.study_plan import schemas, service

router = APIRouter(tags=["study-plan"])


def _rate_limit_key(request: Request) -> str:
    """Rate-limit by authenticated user (token hash) when available, else IP."""
    auth = request.headers.get("authorization", "")
    if auth:
        return "u:" + hashlib.sha256(auth.encode()).hexdigest()[:16]
    return "ip:" + get_remote_address(request)


limiter = Limiter(key_func=_rate_limit_key)
settings = get_settings()

Db = Depends(get_db)
User = Depends(get_current_user)


def _rate_limit():
    return limiter.limit(settings.studyplan_ai_rate_limit)


# ------------------------------------------------------------ materials ----


@router.post("/materials/upload", response_model=schemas.MaterialOut)
async def upload_material(
    file: UploadFile = File(...),  # noqa: B008 - FastAPI idiom
    user: CurrentUser = User,
    db: AsyncDatabase = Db,
):
    return await service.upload_material(db, user, file)


@router.get("/materials", response_model=list[schemas.MaterialOut])
async def list_materials(user: CurrentUser = User, db: AsyncDatabase = Db):
    return await service.list_materials(db, user)


# --------------------------------------------------------- plan generation -


@router.post("/study-plans/generate", response_model=schemas.GenerateAccepted, status_code=202)
@_rate_limit()
async def generate_plan(
    request: Request,
    payload: schemas.StudyPlanCreate = Body(...),  # noqa: B008 - FastAPI idiom
    user: CurrentUser = User,
    db: AsyncDatabase = Db,
):
    job_id = await service.submit_generation(db, user, payload)
    return {"job_id": job_id}


@router.get("/jobs/{job_id}", response_model=schemas.JobOut)
async def get_job(job_id: str, user: CurrentUser = User, db: AsyncDatabase = Db):
    from fastapi import HTTPException

    from app.study_plan import repository

    job = await repository.get_job(db, user.id, job_id)
    if job is None:
        raise HTTPException(
            status_code=404, detail={"code": "JOB_NOT_FOUND", "message": "Job not found"}
        )
    return job


# ----------------------------------------------------------------- plans ---


@router.get("/study-plans", response_model=dict)
async def list_plans(
    status: str | None = Query(default=None, alias="status"),
    q: str | None = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
    user: CurrentUser = User,
    db: AsyncDatabase = Db,
):
    items, total = await service.list_plans(
        db, user, status_filter=status, q=q, skip=skip, limit=limit
    )
    return {"items": items, "total": total}


@router.get("/study-plans/today-tasks")
async def today_tasks(user: CurrentUser = User, db: AsyncDatabase = Db):
    """Today's scheduled tasks across all active plans (dashboard card)."""
    return {"items": await service.today_tasks(db, user)}


@router.get("/study-plans/{plan_id}", response_model=schemas.StudyPlanOut)
async def get_plan(plan_id: str, user: CurrentUser = User, db: AsyncDatabase = Db):
    plan = await service.get_plan(db, user, plan_id)
    plan.pop("schedule", None)
    return plan


@router.patch("/study-plans/{plan_id}", response_model=schemas.StudyPlanOut)
async def patch_plan(
    plan_id: str,
    payload: schemas.StudyPlanPatch = Body(...),  # noqa: B008 - FastAPI idiom
    user: CurrentUser = User,
    db: AsyncDatabase = Db,
):
    return await service.patch_plan(db, user, plan_id, payload)


@router.put("/study-plans/{plan_id}/topics", response_model=schemas.StudyPlanOut)
async def put_topics(
    plan_id: str,
    payload: schemas.TopicsUpdate = Body(...),  # noqa: B008 - FastAPI idiom
    user: CurrentUser = User,
    db: AsyncDatabase = Db,
):
    return await service.put_topics(db, user, plan_id, payload)


@router.patch("/study-plans/{plan_id}/tasks/{task_id}", response_model=schemas.StudyPlanOut)
async def patch_task(
    plan_id: str,
    task_id: str,
    payload: schemas.TaskPatch = Body(...),  # noqa: B008 - FastAPI idiom
    user: CurrentUser = User,
    db: AsyncDatabase = Db,
):
    return await service.patch_task(db, user, plan_id, task_id, payload)


@router.post(
    "/study-plans/{plan_id}/duplicate", response_model=schemas.StudyPlanOut, status_code=201
)
async def duplicate_plan(plan_id: str, user: CurrentUser = User, db: AsyncDatabase = Db):
    return await service.duplicate_plan(db, user, plan_id)


@router.post("/study-plans/{plan_id}/archive", response_model=schemas.StudyPlanOut)
async def archive_plan(plan_id: str, user: CurrentUser = User, db: AsyncDatabase = Db):
    return await service.patch_plan(db, user, plan_id, schemas.StudyPlanPatch(status="archived"))


@router.delete("/study-plans/{plan_id}", status_code=204)
async def delete_plan(plan_id: str, user: CurrentUser = User, db: AsyncDatabase = Db):
    await service.delete_plan(db, user, plan_id)


@router.get("/study-plans/{plan_id}/versions")
async def list_versions(plan_id: str, user: CurrentUser = User, db: AsyncDatabase = Db):
    return await service.list_versions(db, user, plan_id)


@router.post(
    "/study-plans/{plan_id}/versions/{version}/restore", response_model=schemas.StudyPlanOut
)
async def restore_version(
    plan_id: str, version: int, user: CurrentUser = User, db: AsyncDatabase = Db
):
    return await service.restore_version(db, user, plan_id, version)


@router.get("/study-plans/{plan_id}/progress")
async def plan_progress(plan_id: str, user: CurrentUser = User, db: AsyncDatabase = Db):
    plan = await service.get_plan(db, user, plan_id)
    return {
        "progress": plan.get("progress"),
        "behind_days": plan.get("behind_days"),
        "topic_count": len(plan.get("topics", [])),
        "mastery": {t["id"]: t.get("mastery") for t in plan.get("topics", [])},
    }


# -------------------------------------------------------------- schedule ---


@router.get("/study-plans/{plan_id}/schedule")
async def get_schedule(plan_id: str, user: CurrentUser = User, db: AsyncDatabase = Db):
    return await service.get_schedule(db, user, plan_id)


@router.post("/study-plans/{plan_id}/schedule/replan")
async def replan_schedule(plan_id: str, user: CurrentUser = User, db: AsyncDatabase = Db):
    return await service.replan_schedule(db, user, plan_id)


# ----------------------------------------------------------------- quiz ----


@router.post(
    "/study-plans/{plan_id}/topics/{topic_id}/quiz",
    response_model=schemas.QuizStartOut,
    status_code=201,
)
@_rate_limit()
async def start_quiz(
    plan_id: str,
    topic_id: str,
    request: Request,
    payload: schemas.QuizStartIn = Body(...),  # noqa: B008 - FastAPI idiom
    user: CurrentUser = User,
    db: AsyncDatabase = Db,
):
    body = payload.model_copy(update={"topic_id": topic_id, "scope": "topic"})
    return await service.start_quiz(db, user, plan_id, body)


@router.post("/study-plans/{plan_id}/quiz", response_model=schemas.QuizStartOut, status_code=201)
@_rate_limit()
async def start_plan_quiz(
    plan_id: str,
    request: Request,
    payload: schemas.QuizStartIn = Body(...),  # noqa: B008 - FastAPI idiom
    user: CurrentUser = User,
    db: AsyncDatabase = Db,
):
    body = payload.model_copy(update={"scope": "plan"})
    return await service.start_quiz(db, user, plan_id, body)


@router.get("/quizzes/{attempt_id}")
async def get_attempt(attempt_id: str, user: CurrentUser = User, db: AsyncDatabase = Db):
    return await service.get_attempt_public(db, user, attempt_id)


@router.post("/quizzes/{attempt_id}/answer", response_model=schemas.PracticeAnswerOut)
@_rate_limit()
async def practice_answer(
    attempt_id: str,
    request: Request,
    payload: schemas.AnswerIn = Body(...),  # noqa: B008 - FastAPI idiom
    user: CurrentUser = User,
    db: AsyncDatabase = Db,
):
    return await service.practice_answer(db, user, attempt_id, payload)


@router.post("/quizzes/{attempt_id}/submit", response_model=schemas.QuizResultOut)
@_rate_limit()
async def submit_quiz(
    attempt_id: str,
    request: Request,
    payload: schemas.SubmitIn = Body(...),  # noqa: B008 - FastAPI idiom
    user: CurrentUser = User,
    db: AsyncDatabase = Db,
):
    return await service.submit_quiz(db, user, attempt_id, payload)


@router.get("/study-plans/{plan_id}/attempts", response_model=list[schemas.AttemptSummary])
async def list_attempts(plan_id: str, user: CurrentUser = User, db: AsyncDatabase = Db):
    return await service.list_attempts(db, user, plan_id)


# ----------------------------------------------------------- flashcards ----


@router.post("/study-plans/{plan_id}/topics/{topic_id}/flashcards", status_code=201)
async def generate_flashcards(
    plan_id: str, topic_id: str, user: CurrentUser = User, db: AsyncDatabase = Db
):
    return await service.generate_flashcards(db, user, plan_id, topic_id)


@router.get("/flashcards/due", response_model=list[schemas.FlashcardOut])
async def due_flashcards(user: CurrentUser = User, db: AsyncDatabase = Db):
    return await service.due_flashcards(db, user)


@router.get("/study-plans/{plan_id}/flashcards", response_model=list[schemas.FlashcardOut])
async def list_flashcards(
    plan_id: str,
    topic_id: str | None = None,
    user: CurrentUser = User,
    db: AsyncDatabase = Db,
):
    return await service.list_flashcards(db, user, plan_id, topic_id)


@router.post("/flashcards/{card_id}/review", response_model=schemas.FlashcardOut)
async def review_flashcard(
    card_id: str,
    payload: schemas.FlashcardReviewIn = Body(...),  # noqa: B008 - FastAPI idiom
    user: CurrentUser = User,
    db: AsyncDatabase = Db,
):
    return await service.review_flashcard(db, user, card_id, payload.quality)


# ----------------------------------------------------------------- notes ---


@router.post("/study-plans/{plan_id}/topics/{topic_id}/notes", response_model=schemas.NoteOut)
@_rate_limit()
async def topic_notes(
    plan_id: str,
    topic_id: str,
    request: Request,
    user: CurrentUser = User,
    db: AsyncDatabase = Db,
):
    return await service.get_or_generate_notes(db, user, plan_id, topic_id)


@router.get("/study-plans/{plan_id}/topics/{topic_id}/notes", response_model=schemas.NoteOut)
async def get_topic_notes(
    plan_id: str, topic_id: str, user: CurrentUser = User, db: AsyncDatabase = Db
):
    return await service.get_or_generate_notes(db, user, plan_id, topic_id)


# -------------------------------------------------------------- remedial ---


@router.get("/study-plans/{plan_id}/topics/{topic_id}/remedial")
@_rate_limit()
async def remedial_plan(
    plan_id: str,
    topic_id: str,
    request: Request,
    user: CurrentUser = User,
    db: AsyncDatabase = Db,
):
    return await service.suggest_remedial(db, user, plan_id, topic_id)


# ------------------------------------------------------------- export -----


@router.get("/study-plans/{plan_id}/export.ics")
async def export_ics(plan_id: str, user: CurrentUser = User, db: AsyncDatabase = Db):
    ics = await service.export_ics(db, user, plan_id)
    return Response(
        content=ics,
        media_type="text/calendar",
        headers={"Content-Disposition": f'attachment; filename="plan-{plan_id}.ics"'},
    )


@router.get("/study-plans/{plan_id}/export.pdf")
async def export_pdf(plan_id: str, user: CurrentUser = User, db: AsyncDatabase = Db):
    pdf = await service.export_pdf(db, user, plan_id)
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="plan-{plan_id}.pdf"'},
    )


# ---------------------------------------------------------- gamification --


@router.get("/gamification/me", response_model=schemas.GamificationOut)
async def gamification_me(user: CurrentUser = User, db: AsyncDatabase = Db):
    return await service.get_gamification(db, user)
