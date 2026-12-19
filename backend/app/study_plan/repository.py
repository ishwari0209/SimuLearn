"""MongoDB access for the study-plan feature. All queries are user-scoped."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from bson import ObjectId
from pymongo.asynchronous.database import AsyncDatabase
from pymongo.errors import DuplicateKeyError

from app.study_plan import config


def _now() -> datetime:
    return datetime.now(UTC)


def _oid(id_: str) -> ObjectId | None:
    return ObjectId(id_) if ObjectId.is_valid(id_) else None


def _serialize(doc: dict | None) -> dict | None:
    if doc is None:
        return None
    doc = dict(doc)
    if "_id" in doc:
        doc["id"] = str(doc.pop("_id"))
    return doc


# ----------------------------------------------------------------- plans ----


async def create_plan(db: AsyncDatabase, user_id: str, plan: dict) -> dict:
    plan = {**plan, "user_id": user_id, "created_at": _now(), "updated_at": _now()}
    result = await db[config.COL_PLANS].insert_one(plan)
    return _serialize({**plan, "_id": result.inserted_id})


async def get_plan(db: AsyncDatabase, user_id: str, plan_id: str) -> dict | None:
    doc = await db[config.COL_PLANS].find_one({"_id": _oid(plan_id), "user_id": user_id})
    return _serialize(doc)


async def list_plans(
    db: AsyncDatabase,
    user_id: str,
    *,
    status: str | None = None,
    q: str | None = None,
    skip: int = 0,
    limit: int = 20,
) -> tuple[list[dict], int]:
    coll = db[config.COL_PLANS]
    query: dict[str, Any] = {"user_id": user_id}
    if status:
        query["status"] = status
    if q:
        query["title"] = {"$regex": q, "$options": "i"}
    total = await coll.count_documents(query)
    cursor = coll.find(query).sort("updated_at", -1).skip(skip).limit(limit)
    docs = [_serialize(d) async for d in cursor]
    return docs, total


async def patch_plan(db: AsyncDatabase, user_id: str, plan_id: str, fields: dict) -> dict | None:
    fields["updated_at"] = _now()
    await db[config.COL_PLANS].update_one(
        {"_id": _oid(plan_id), "user_id": user_id}, {"$set": fields}
    )
    return await get_plan(db, user_id, plan_id)


async def put_topics(
    db: AsyncDatabase,
    user_id: str,
    plan_id: str,
    topics: list[dict],
    version: int,
    progress: dict,
) -> dict | None:
    """Optimistic-concurrency bulk update. Returns None on version conflict."""
    res = await db[config.COL_PLANS].update_one(
        {"_id": _oid(plan_id), "user_id": user_id, "version": version},
        {
            "$set": {
                "topics": topics,
                "progress": progress,
                "version": version + 1,
                "updated_at": _now(),
            }
        },
    )
    if res.matched_count == 0:
        return None
    return await get_plan(db, user_id, plan_id)


async def delete_plan(db: AsyncDatabase, user_id: str, plan_id: str) -> bool:
    res = await db[config.COL_PLANS].delete_one({"_id": _oid(plan_id), "user_id": user_id})
    return res.deleted_count > 0


async def duplicate_plan(db: AsyncDatabase, user_id: str, plan: dict, new_plan: dict) -> dict:
    new_plan = {
        **new_plan,
        "user_id": user_id,
        "version": 1,
        "created_at": _now(),
        "updated_at": _now(),
    }
    result = await db[config.COL_PLANS].insert_one(new_plan)
    return _serialize({**new_plan, "_id": result.inserted_id})


# -------------------------------------------------------------- versions ----


async def save_version(db: AsyncDatabase, plan: dict) -> None:
    await db[config.COL_VERSIONS].insert_one(
        {
            "plan_id": plan["id"],
            "user_id": plan["user_id"],
            "version": plan.get("version", 1),
            "title": plan.get("title"),
            "topics": plan.get("topics", []),
            "created_at": _now(),
        }
    )
    # keep only the last N snapshots
    cursor = (
        db[config.COL_VERSIONS]
        .find({"plan_id": plan["id"]})
        .sort("created_at", -1)
        .skip(config.MAX_VERSIONS_KEPT)
    )
    stale = [d["_id"] async for d in cursor]
    if stale:
        await db[config.COL_VERSIONS].delete_many({"_id": {"$in": stale}})


async def list_versions(db: AsyncDatabase, user_id: str, plan_id: str) -> list[dict]:
    cursor = (
        db[config.COL_VERSIONS]
        .find({"plan_id": plan_id, "user_id": user_id})
        .sort("version", -1)
        .limit(config.MAX_VERSIONS_KEPT)
    )
    return [_serialize(d) async for d in cursor]


async def get_version(db: AsyncDatabase, user_id: str, plan_id: str, version: int) -> dict | None:
    doc = await db[config.COL_VERSIONS].find_one(
        {"plan_id": plan_id, "user_id": user_id, "version": version}
    )
    return _serialize(doc)


# ------------------------------------------------------------ schedules ----


async def get_schedule(db: AsyncDatabase, user_id: str, plan_id: str) -> dict | None:
    doc = await db[config.COL_SCHEDULES].find_one({"plan_id": plan_id, "user_id": user_id})
    return _serialize(doc)


async def upsert_schedule(db: AsyncDatabase, user_id: str, schedule: dict) -> dict:
    schedule = {**schedule, "user_id": user_id, "updated_at": _now()}
    await db[config.COL_SCHEDULES].update_one(
        {"plan_id": schedule["plan_id"], "user_id": user_id},
        {"$set": schedule},
        upsert=True,
    )
    return schedule


# -------------------------------------------------------- question banks ----


async def find_question_bank(
    db: AsyncDatabase, user_id: str, plan_id: str, topic_id: str, language: str
) -> dict | None:
    doc = await db[config.COL_QUESTION_BANKS].find_one(
        {
            "user_id": user_id,
            "plan_id": plan_id,
            "topic_id": topic_id,
            "language": language,
        }
    )
    return _serialize(doc)


async def save_question_bank(db: AsyncDatabase, bank: dict) -> None:
    await db[config.COL_QUESTION_BANKS].update_one(
        {
            "user_id": bank["user_id"],
            "plan_id": bank["plan_id"],
            "topic_id": bank["topic_id"],
            "language": bank["language"],
        },
        {"$set": {**bank, "updated_at": _now()}},
        upsert=True,
    )


# -------------------------------------------------------------- attempts ----


async def create_attempt(db: AsyncDatabase, attempt: dict) -> dict:
    attempt = {**attempt, "created_at": _now()}
    result = await db[config.COL_ATTEMPTS].insert_one(attempt)
    return _serialize({**attempt, "_id": result.inserted_id})


async def get_attempt(db: AsyncDatabase, user_id: str, attempt_id: str) -> dict | None:
    doc = await db[config.COL_ATTEMPTS].find_one({"_id": _oid(attempt_id), "user_id": user_id})
    return _serialize(doc)


async def update_attempt(db: AsyncDatabase, user_id: str, attempt_id: str, fields: dict) -> None:
    fields["updated_at"] = _now()
    await db[config.COL_ATTEMPTS].update_one(
        {"_id": _oid(attempt_id), "user_id": user_id}, {"$set": fields}
    )


async def list_attempts(
    db: AsyncDatabase,
    user_id: str,
    *,
    plan_id: str | None = None,
    topic_id: str | None = None,
    limit: int = 50,
) -> list[dict]:
    query: dict[str, Any] = {"user_id": user_id, "status": "submitted"}
    if plan_id:
        query["plan_id"] = plan_id
    if topic_id:
        query["topic_id"] = topic_id
    cursor = db[config.COL_ATTEMPTS].find(query).sort("submitted_at", -1).limit(limit)
    return [_serialize(d) async for d in cursor]


# ----------------------------------------------------------- flashcards ----


async def create_flashcards(db: AsyncDatabase, cards: list[dict]) -> None:
    if cards:
        await db[config.COL_FLASHCARDS].insert_many(cards)


async def due_flashcards(db: AsyncDatabase, user_id: str, limit: int = 20) -> list[dict]:
    now = _now()
    cursor = (
        db[config.COL_FLASHCARDS]
        .find({"user_id": user_id, "due_at": {"$lte": now}})
        .sort("due_at", 1)
        .limit(limit)
    )
    return [_serialize(d) async for d in cursor]


async def get_flashcard(db: AsyncDatabase, user_id: str, card_id: str) -> dict | None:
    doc = await db[config.COL_FLASHCARDS].find_one({"_id": _oid(card_id), "user_id": user_id})
    return _serialize(doc)


async def update_flashcard(
    db: AsyncDatabase, user_id: str, card_id: str, fields: dict
) -> dict | None:
    await db[config.COL_FLASHCARDS].update_one(
        {"_id": _oid(card_id), "user_id": user_id}, {"$set": fields}
    )
    return await get_flashcard(db, user_id, card_id)


async def list_flashcards(
    db: AsyncDatabase, user_id: str, topic_id: str | None = None
) -> list[dict]:
    query: dict[str, Any] = {"user_id": user_id}
    if topic_id:
        query["topic_id"] = topic_id
    cursor = db[config.COL_FLASHCARDS].find(query).sort("created_at", -1)
    return [_serialize(d) async for d in cursor]


# ---------------------------------------------------------- gamification ---


async def get_gamification(db: AsyncDatabase, user_id: str) -> dict:
    coll = db[config.COL_GAMIFICATION]
    doc = await coll.find_one({"user_id": user_id})
    if doc is None:
        doc = {
            "user_id": user_id,
            "xp": 0,
            "streak": 0,
            "freezes": config.STREAK_GRACE_FREEZES_START,
            "last_active_date": None,
            "badges": [],
        }
        await coll.insert_one(doc)
        doc = await coll.find_one({"user_id": user_id})
    return _serialize(doc)


async def update_gamification(db: AsyncDatabase, user_id: str, fields: dict) -> dict:
    await db[config.COL_GAMIFICATION].update_one(
        {"user_id": user_id}, {"$set": fields}, upsert=True
    )
    return await get_gamification(db, user_id)


# ------------------------------------------------------------------ jobs ----


async def create_job(db: AsyncDatabase, job: dict) -> dict:
    job = {**job, "created_at": _now()}
    result = await db[config.COL_JOBS].insert_one(job)
    return _serialize({**job, "_id": result.inserted_id})


async def get_job(db: AsyncDatabase, user_id: str, job_id: str) -> dict | None:
    doc = await db[config.COL_JOBS].find_one({"_id": _oid(job_id), "user_id": user_id})
    return _serialize(doc)


async def update_job(db: AsyncDatabase, job_id: str, fields: dict) -> None:
    await db[config.COL_JOBS].update_one({"_id": _oid(job_id)}, {"$set": fields})


# ------------------------------------------------------- material texts ----


async def save_material_text(
    db: AsyncDatabase, material_id: str, user_id: str, text: str, pages: list[str]
) -> None:
    await db[config.COL_MATERIAL_TEXTS].update_one(
        {"material_id": material_id, "user_id": user_id},
        {
            "$set": {
                "material_id": material_id,
                "user_id": user_id,
                "text": text,
                "pages": pages,
                "updated_at": _now(),
            }
        },
        upsert=True,
    )


async def get_material_text(db: AsyncDatabase, user_id: str, material_id: str) -> dict | None:
    doc = await db[config.COL_MATERIAL_TEXTS].find_one(
        {"material_id": material_id, "user_id": user_id}
    )
    return _serialize(doc)


# -------------------------------------------------------------- materials --


async def create_material(db: AsyncDatabase, material: dict) -> dict:
    material = {**material, "created_at": _now()}
    result = await db[config.COL_MATERIALS].insert_one(material)
    return _serialize({**material, "_id": result.inserted_id})


async def get_material(db: AsyncDatabase, user_id: str, material_id: str) -> dict | None:
    doc = await db[config.COL_MATERIALS].find_one({"_id": _oid(material_id), "user_id": user_id})
    return _serialize(doc)


async def list_materials(db: AsyncDatabase, user_id: str) -> list[dict]:
    cursor = db[config.COL_MATERIALS].find({"user_id": user_id}).sort("created_at", -1).limit(100)
    return [_serialize(d) async for d in cursor]


# ----------------------------------------------------------------- notes ---


async def upsert_note(
    db: AsyncDatabase, user_id: str, plan_id: str, topic_id: str, markdown: str
) -> None:
    await db[config.COL_NOTES].update_one(
        {"user_id": user_id, "plan_id": plan_id, "topic_id": topic_id},
        {
            "$set": {
                "user_id": user_id,
                "plan_id": plan_id,
                "topic_id": topic_id,
                "markdown": markdown,
                "generated_at": _now(),
            }
        },
        upsert=True,
    )


async def get_note(db: AsyncDatabase, user_id: str, plan_id: str, topic_id: str) -> dict | None:
    doc = await db[config.COL_NOTES].find_one(
        {"user_id": user_id, "plan_id": plan_id, "topic_id": topic_id}
    )
    return _serialize(doc)


def new_id() -> str:
    return str(ObjectId())


def is_duplicate_key(exc: Exception) -> bool:
    return isinstance(exc, DuplicateKeyError)
