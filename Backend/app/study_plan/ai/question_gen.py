"""Question generation + normalization.

Generated questions are cached per (plan, topic, language) in sp_question_banks.
Answers are stored server-side only — clients receive QuestionOut without them.
"""

from __future__ import annotations

import json
import logging
import uuid
from typing import Any

from pydantic import BaseModel

from app.study_plan import config
from app.study_plan.ai import prompts
from app.study_plan.ai.client import AIClient

logger = logging.getLogger(__name__)

ALLOWED_TYPES = {
    "mcq",
    "multi_select",
    "true_false",
    "fill_blank",
    "short_answer",
    "match",
    "code_output",
}

# rubric text used for AI-graded short answers
SHORT_ANSWER_RUBRIC = (
    "Award credit for: correct core concept, accurate terminology, and at "
    "least one concrete detail or example. Penalize vagueness and factual "
    "errors."
)


class QuestionPair(BaseModel):
    left: str
    right: str


class AIQuestion(BaseModel):
    # Gemini structured output does not support Any/union/Optional fields,
    # so the polymorphic `correct` value is transported as a JSON string.
    type: str
    prompt: str
    options: list[str]
    correct_json: str
    pairs: list[QuestionPair]
    code: str
    difficulty: str
    concept: str
    explanation: str
    hint1: str
    hint2: str


class QuestionBatch(BaseModel):
    questions: list[AIQuestion]


def _norm(s: Any) -> str:
    return " ".join(str(s).strip().lower().split())


def _question_id() -> str:
    return uuid.uuid4().hex[:12]


def normalize_question(raw: AIQuestion, topic_id: str) -> dict | None:
    """Convert an AI question into the internal stored shape, or reject it."""
    qtype = str(raw.type).strip().lower()
    if qtype not in ALLOWED_TYPES or not raw.prompt.strip():
        return None
    try:
        correct_val = json.loads(raw.correct_json)
    except (json.JSONDecodeError, TypeError):
        return None
    if qtype in {"mcq", "multi_select"}:
        options = [str(o).strip() for o in raw.options if str(o).strip()]
        if len(options) < 2 or len(set(_norm(o) for o in options)) != len(options):
            return None
        correct = correct_val
        if qtype == "mcq":
            if not isinstance(correct, int) or not (0 <= correct < len(options)):
                # tolerate string index
                try:
                    correct = int(correct)
                except (TypeError, ValueError):
                    return None
                if not (0 <= correct < len(options)):
                    return None
        else:
            if not isinstance(correct, list) or not correct:
                return None
            idx = []
            for c in correct:
                try:
                    i = int(c)
                except (TypeError, ValueError):
                    return None
                if not (0 <= i < len(options)) or i in idx:
                    return None
                idx.append(i)
            correct = sorted(idx)
        payload = {
            "type": qtype,
            "prompt": raw.prompt.strip(),
            "options": options,
            "correct": correct,
        }
    elif qtype == "true_false":
        if not isinstance(correct_val, bool):
            return None
        payload = {
            "type": qtype,
            "prompt": raw.prompt.strip(),
            "options": ["True", "False"],
            "correct": correct_val,
        }
    elif qtype == "fill_blank":
        if correct_val in (None, ""):
            return None
        payload = {
            "type": qtype,
            "prompt": raw.prompt.strip(),
            "correct": str(correct_val).strip(),
        }
    elif qtype == "short_answer":
        payload = {
            "type": qtype,
            "prompt": raw.prompt.strip(),
            "rubric": SHORT_ANSWER_RUBRIC,
            "correct": str(correct_val or "").strip(),
        }
    elif qtype == "match":
        pairs = [p.model_dump() for p in raw.pairs]
        if len(pairs) < 2:
            # fall back: options as left items, correct as mapping
            return None
        payload = {
            "type": qtype,
            "prompt": raw.prompt.strip(),
            "pairs": pairs,
            "correct": correct_val if isinstance(correct_val, dict) else {},
        }
    else:  # code_output
        payload = {
            "type": qtype,
            "prompt": raw.prompt.strip(),
            "code": raw.code,
            "correct": str(correct_val or "").strip(),
        }

    hints = [h for h in (raw.hint1, raw.hint2) if h]
    diff = str(raw.difficulty).lower()
    return {
        "id": _question_id(),
        "topic_id": topic_id,
        "type": payload["type"],
        "prompt": payload["prompt"],
        **{k: v for k, v in payload.items() if k not in {"type", "prompt"}},
        "difficulty": diff if diff in {"easy", "medium", "hard"} else "medium",
        "concept": raw.concept or "general",
        "explanation": raw.explanation or "",
        "hints": hints[:2],
        "points": 1,
    }


def to_public_question(q: dict) -> dict:
    """Strip answers — safe to send to the client."""
    return {
        "id": q["id"],
        "type": q["type"],
        "prompt": q["prompt"],
        "options": q.get("options"),
        "pairs": q.get("pairs"),
        "code": q.get("code"),
        "difficulty": q.get("difficulty", "medium"),
        "concept": q.get("concept", ""),
        "source_pages": q.get("source_pages", []),
        "hints": q.get("hints", []),
        "points": q.get("points", 1),
    }


async def generate_question_bank(
    ai: AIClient,
    *,
    plan_id: str,
    topic: dict,
    material_excerpt: str | None,
    language: str,
    count: int,
    difficulty: str | None = None,
    weak_concepts: list[str] | None = None,
) -> list[dict]:
    """Generate + normalize questions. Returns stored-shape dicts."""
    concepts = weak_concepts or topic.get("key_concepts") or [topic["title"]]
    types_hint = "mcq, true_false, fill_blank, short_answer, match" + (
        ", code_output" if _is_programming(topic["title"]) else ""
    )
    prompt = prompts.questions_prompt(
        topic["title"],
        concepts[:8],
        material_excerpt,
        count=count,
        difficulty=difficulty,
        language=language,
        types_hint=types_hint,
    )
    batch = await ai.generate_json(
        system=prompts.SYSTEM_QUESTIONS,
        prompt=prompt,
        schema=QuestionBatch,
        temperature=config.QUESTION_GEN_TEMPERATURE,
    )
    questions = []
    for raw in batch.questions:
        q = normalize_question(raw, topic["id"])
        if q:
            q["source_pages"] = topic.get("source_pages", [])[:3]
            questions.append(q)
        if len(questions) >= count:
            break
    if len(questions) < max(1, count // 2):
        raise RuntimeError("AI produced too few valid questions")
    return questions


def _is_programming(title: str) -> bool:
    keywords = ("program", "code", "python", "javascript", "java", "c++", "algorithm")
    t = title.lower()
    return any(k in t for k in keywords)
