from datetime import date

from app.study_plan import gamification


def test_streak_increments_on_consecutive_days():
    g = {"streak": 3, "freezes": 2, "last_active_date": "2026-12-16"}
    out = gamification.touch_streak(g, today=date(2026, 12, 17))
    assert out["streak"] == 4


def test_streak_same_day_unchanged():
    g = {"streak": 3, "freezes": 2, "last_active_date": "2026-12-17"}
    out = gamification.touch_streak(g, today=date(2026, 12, 17))
    assert out["streak"] == 3


def test_streak_reset_after_gap_without_freeze():
    g = {"streak": 5, "freezes": 0, "last_active_date": "2026-12-10"}
    out = gamification.touch_streak(g, today=date(2026, 12, 17))
    assert out["streak"] == 0


def test_streak_freeze_covers_one_missed_day():
    g = {"streak": 5, "freezes": 1, "last_active_date": "2026-12-15"}
    out = gamification.touch_streak(g, today=date(2026, 12, 17))
    assert out["streak"] == 6
    assert out["freezes"] == 0


def test_badges():
    g = {"xp": 100, "streak": 7, "badges": []}
    badges = gamification.check_badges(g, plan_count=1, quiz_count=5)
    assert "first_plan" in badges
    assert "streak_7" in badges
    assert "quiz_master" in badges
