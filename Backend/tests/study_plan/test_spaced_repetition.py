from datetime import UTC, datetime

from app.study_plan import spaced_repetition as sr


def _card(**kw):
    return {"ease": 2.5, "interval_days": 0, "reps": 0, **kw}


def test_again_resets_interval_and_lowers_ease():
    out = sr.schedule_review(_card(), 0)
    assert out["interval_days"] == 0
    assert out["ease"] < 2.5
    assert out["reps"] == 1


def test_good_grows_interval():
    out = sr.schedule_review(_card(), 4)
    assert out["interval_days"] >= 1
    assert out["due_at"] > datetime.now(UTC)


def test_easy_grows_faster_and_raises_ease():
    hard = sr.schedule_review(_card(), 3)
    easy = sr.schedule_review(_card(), 5)
    assert easy["ease"] > hard["ease"]


def test_long_term_interval_uses_ease():
    card = _card(ease=2.5, interval_days=10, reps=5)
    out = sr.schedule_review(card, 4)
    assert out["interval_days"] == 25


def test_quality_is_clamped():
    assert sr.schedule_review(_card(), 99)["reps"] == 1
    assert sr.schedule_review(_card(), -5)["interval_days"] == 0
