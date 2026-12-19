"""Rule-based topic mastery, computed from attempt history (deterministic)."""

from __future__ import annotations

from app.study_plan import config

LEVELS = ("not_started", "learning", "practicing", "mastered")


def compute_mastery(attempts: list[dict]) -> tuple[str, float]:
    """attempts: submitted attempts for ONE topic, any order.

    Returns (mastery_level, avg_accuracy over the last N attempts).
    """
    submitted = [a for a in attempts if a.get("status") == "submitted"]
    if not submitted:
        return "not_started", 0.0

    submitted.sort(key=lambda a: str(a.get("submitted_at") or ""), reverse=True)
    window = submitted[: config.MASTERY_WINDOW]
    avg = sum(float(a.get("accuracy", 0.0)) for a in window) / len(window)

    if avg >= config.MASTERY_MASTERED_SCORE and len(submitted) >= 2:
        return "mastered", round(avg, 3)
    if avg >= config.MASTERY_PRACTICING_SCORE:
        return "practicing", round(avg, 3)
    return "learning", round(avg, 3)


def weakest_concepts(attempts: list[dict], limit: int = 5) -> list[str]:
    """Concepts the student got wrong most often — feeds weak-spot quizzes."""
    scores: dict[str, list[float]] = {}
    for attempt in attempts:
        for res in attempt.get("results", []):
            concept = res.get("question", {}).get("concept") or "general"
            scores.setdefault(concept, []).append(1.0 if res.get("correct") else 0.0)
    ranked = sorted(scores.items(), key=lambda kv: sum(kv[1]) / len(kv[1]))
    return [c for c, _ in ranked[:limit]]
