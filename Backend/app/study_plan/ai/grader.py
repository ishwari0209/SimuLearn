"""Deterministic grading. The LLM is only used for short_answer scoring.

Score weight: base correctness × confidence factor × hint penalty.
"""

from __future__ import annotations

import re
from typing import Any

from app.study_plan import config
from app.study_plan.ai import prompts
from app.study_plan.ai.client import AIClient
from app.study_plan.ai.question_gen import SHORT_ANSWER_RUBRIC


def _norm(s: Any) -> str:
    return " ".join(str(s).strip().lower().split())


def grade_objective(question: dict, answer: Any) -> bool:
    qtype = question["type"]
    correct = question.get("correct")
    if qtype == "mcq":
        return _as_int(answer) == correct
    if qtype == "multi_select":
        try:
            return sorted(_as_int_list(answer)) == sorted(correct or [])
        except (TypeError, ValueError):
            return False
    if qtype == "true_false":
        if isinstance(answer, str):
            answer = answer.strip().lower() in {"true", "yes", "1"}
        return bool(answer) == bool(correct)
    if qtype == "fill_blank":
        return _norm(answer) == _norm(correct)
    if qtype == "match":
        if not isinstance(answer, dict):
            return False
        expected = question.get("correct") or {}
        return all(_norm(answer.get(k)) == _norm(v) for k, v in expected.items())
    if qtype == "code_output":
        return _norm(answer) == _norm(correct)
    return False


def _as_int(v: Any) -> int | None:
    try:
        return int(v)
    except (TypeError, ValueError):
        return None


def _as_int_list(v: Any) -> list[int]:
    if isinstance(v, list | tuple):
        return [int(x) for x in v]
    if isinstance(v, str):
        return [int(x) for x in re.split(r"[,\s]+", v.strip()) if x]
    return [int(v)]


async def grade_short_answer(ai: AIClient, question: dict, answer: Any) -> tuple[float, str]:
    """Returns (score 0-1, feedback)."""
    from pydantic import BaseModel

    class GradeResult(BaseModel):
        score: float
        correct: list[str]
        missing: list[str]

    result = await ai.generate_json(
        system=prompts.SYSTEM_GRADER,
        prompt=prompts.grade_prompt(question, answer, question.get("rubric", SHORT_ANSWER_RUBRIC)),
        schema=GradeResult,
        temperature=0.0,
    )
    score = max(0.0, min(1.0, float(result.score)))
    feedback = ""
    if result.correct:
        feedback += "Right: " + "; ".join(result.correct) + ". "
    if result.missing:
        feedback += "Missing: " + "; ".join(result.missing) + "."
    return score, feedback.strip()


def weighted_score(base: float, confidence: str, hints_used: int) -> float:
    """Apply confidence/hint penalties to a 0-1 base score."""
    conf = config.CONFIDENCE_PENALTY.get(confidence, 1.0)
    hint_penalty = max(0.0, 1.0 - hints_used * config.HINT_PENALTY_EACH)
    return round(base * conf * hint_penalty, 3)


async def grade_answer(ai: AIClient | None, question: dict, answer: Any) -> tuple[bool, float, str]:
    """Grade any question type. Returns (correct, score, feedback)."""
    if question["type"] == "short_answer":
        if ai is None:
            score = 0.0
            feedback = ""
        else:
            score, feedback = await grade_short_answer(ai, question, answer)
        return score >= 0.6, score, feedback

    correct = grade_objective(question, answer)
    explanation = question.get("explanation", "")
    if not correct and question.get("options") and question.get("correct") is not None:
        explanation = _explain_wrong(question)
    return correct, 1.0 if correct else 0.0, explanation or question.get("explanation", "")


def _explain_wrong(question: dict) -> str:
    qtype = question["type"]
    correct = question.get("correct")
    options = question.get("options")
    if qtype in {"mcq", "multi_select"} and options and isinstance(correct, int):
        right = options[correct] if correct < len(options) else "?"
        return f"Correct answer: {right}. {question.get('explanation', '')}"
    if qtype == "true_false":
        verdict = "True" if correct else "False"
        return f"The correct answer is {verdict}. {question.get('explanation', '')}"
    if qtype in {"fill_blank", "code_output"}:
        return f"Expected answer: {correct}. {question.get('explanation', '')}"
    return question.get("explanation", "")
