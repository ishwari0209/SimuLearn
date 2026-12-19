"""Plan generation: outline → detailed draft → validated topics.

Map-reduce for long documents: chunk → outline per chunk → merged outline →
draft. One automatic retry with the validation error if output is unusable.
"""

from __future__ import annotations

import logging
import uuid
from datetime import date

from pydantic import BaseModel

from app.study_plan import config, schemas
from app.study_plan.ai import prompts
from app.study_plan.ai.client import AIClient
from app.study_plan.ai.validator import validate_plan_draft

logger = logging.getLogger(__name__)


# ------------------------------------------------------- AI output shapes ---


class OutlineTopic(BaseModel):
    title: str
    summary: str
    difficulty: str
    key_concepts: list[str]
    prerequisites: list[str]
    source_pages: list[int]


class PlanOutline(BaseModel):
    topics: list[OutlineTopic]


class AITask(BaseModel):
    type: str
    title: str
    est_minutes: int


class AITopicDraft(BaseModel):
    title: str
    summary: str
    difficulty: str
    est_minutes: int
    key_concepts: list[str]
    prerequisites: list[str]
    source_pages: list[int]
    tasks: list[AITask]


class StudyPlanDraft(BaseModel):
    topics: list[AITopicDraft]


class RemedialTask(BaseModel):
    type: str
    title: str
    est_minutes: int


class RemedialPlan(BaseModel):
    tasks: list[RemedialTask]


# ------------------------------------------------------------ orchestration -


def build_student_ctx(create: schemas.StudyPlanCreate, extra: dict | None = None) -> dict:
    ctx = {
        "level": create.level,
        "language": create.language,
        "learning_style": create.learning_style,
        "daily_minutes": create.daily_minutes,
        "study_days": len(create.study_days),
        "deadline": create.deadline.isoformat() if create.deadline else None,
        "goal_type": create.goal_type,
        "focus": create.source.focus,
        "plan_weeks": _weeks_until(create.deadline),
    }
    if extra:
        ctx.update(extra)
    return ctx


def _weeks_until(deadline: date | None) -> int:
    if not deadline:
        return config.DEFAULT_PLAN_WEEKS
    from datetime import date as _date

    days = max((deadline - _date.today()).days, 7)
    return max(1, round(days / 7))


def _chunks(text: str, size: int = config.AI_CHUNK_CHARS) -> list[str]:
    if len(text) <= size:
        return [text]
    return [text[i : i + size] for i in range(0, len(text), size)]


async def _outline_for_material(
    ai: AIClient, topic: str, material: str | None, ctx: dict
) -> PlanOutline:
    """Map-reduce outline: per-chunk outlines merged for long documents."""
    if not material or len(material) <= config.AI_CHUNK_CHARS:
        return await ai.generate_json(
            system=prompts.SYSTEM_PLANNER,
            prompt=prompts.outline_prompt(topic, material, ctx),
            schema=PlanOutline,
            temperature=config.PLAN_GEN_TEMPERATURE,
        )

    partials: list[PlanOutline] = []
    for chunk in _chunks(material):
        partials.append(
            await ai.generate_json(
                system=prompts.SYSTEM_PLANNER,
                prompt=prompts.outline_prompt(topic, chunk, ctx),
                schema=PlanOutline,
                temperature=config.PLAN_GEN_TEMPERATURE,
            )
        )
    merged = [t for p in partials for t in p.topics]
    # second pass: ask the model to merge/dedupe the combined outline
    merged_prompt = (
        f"{prompts.student_context_block(ctx)}\n\n"
        f'Topic: "{topic}"\n'
        "Merge these outline fragments into one ordered learning path "
        "(remove duplicates, fix prerequisites):\n"
        + "\n".join(f"- {t.title}: {t.summary}" for t in merged[:60])
        + "\nOutput the same JSON schema."
    )
    return await ai.generate_json(
        system=prompts.SYSTEM_PLANNER,
        prompt=merged_prompt,
        schema=PlanOutline,
        temperature=config.PLAN_GEN_TEMPERATURE,
    )


async def generate_study_plan(
    ai: AIClient,
    create: schemas.StudyPlanCreate,
    *,
    topic: str,
    material: str | None,
    student_ctx_extra: dict | None = None,
) -> list[schemas.Topic]:
    """Outline → draft → validate. One retry with the error on failure."""
    ctx = build_student_ctx(create, student_ctx_extra)

    outline = await _outline_for_material(ai, topic, material, ctx)
    outline_dicts = [t.model_dump() for t in outline.topics]

    last_error: Exception | None = None
    for attempt in range(config.AI_MAX_RETRIES + 1):
        prompt = prompts.plan_prompt(outline_dicts, topic, material, ctx)
        if last_error is not None:
            prompt += (
                "\n\nYour previous output failed validation: "
                f"{last_error}. Fix it and return valid JSON."
            )
        try:
            draft = await ai.generate_json(
                system=prompts.SYSTEM_PLANNER,
                prompt=prompt,
                schema=StudyPlanDraft,
                temperature=config.PLAN_GEN_TEMPERATURE,
            )
            return validate_plan_draft(draft, ctx)
        except Exception as exc:  # noqa: BLE001 - validation or AI failure
            last_error = exc
            logger.warning("plan draft attempt %s failed: %s", attempt, exc)
    raise RuntimeError(f"Could not generate a valid study plan: {last_error}")


async def suggest_remedial(
    ai: AIClient, topic_title: str, missed_concepts: list[str]
) -> list[schemas.Task]:
    plan = await ai.generate_json(
        system=prompts.SYSTEM_PLANNER,
        prompt=prompts.remedial_prompt(topic_title, missed_concepts),
        schema=RemedialPlan,
        temperature=config.PLAN_GEN_TEMPERATURE,
    )
    out = []
    for t in plan.tasks[:3]:
        out.append(
            schemas.Task(
                id=uuid.uuid4().hex[:12],
                type=(
                    t.type
                    if t.type in {"read", "watch", "practice", "quiz", "revise"}
                    else "practice"
                ),
                title=t.title.strip() or f"Review {topic_title}",
                est_minutes=max(5, min(60, int(t.est_minutes or 15))),
            )
        )
    return out
