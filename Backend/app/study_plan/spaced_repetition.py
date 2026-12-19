"""SM-2 lite spaced repetition for flashcards."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from app.study_plan import config


def _now() -> datetime:
    return datetime.now(UTC)


def schedule_review(card: dict, quality: int) -> dict:
    """quality: 0-5 (Again=0..1, Hard=2..3? we use 0-5 SM-2 style).

    Returns fields to $set on the card.
    """
    q = max(0, min(5, int(quality)))
    ease = float(card.get("ease", config.SM2_EASE_START))
    reps = int(card.get("reps", 0)) + 1

    if q < config.SM2_QUALITY_AGAIN:
        interval = 0  # due again now
        ease = max(config.SM2_EASE_MIN, ease - 0.2)
    else:
        if reps <= 1:
            interval = 1 if q < config.SM2_QUALITY_EASY else 2
        elif reps == 2:
            interval = 6
        else:
            interval = max(1, round(card.get("interval_days", 1) * ease))
        if q == config.SM2_QUALITY_HARD:
            ease = max(config.SM2_EASE_MIN, ease - 0.15)
            interval = max(1, interval - 1)
        elif q == config.SM2_QUALITY_EASY:
            ease = min(3.0, ease + 0.15)
            interval = round(interval * 1.3)

    due = _now() + timedelta(days=max(interval, 0))
    if interval == 0:
        due = _now()
    return {
        "ease": round(ease, 2),
        "interval_days": interval,
        "reps": reps,
        "due_at": due,
        "last_reviewed_at": _now(),
    }
