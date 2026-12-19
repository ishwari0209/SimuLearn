"""XP, streaks and badges — all deterministic, stored in sp_gamification."""

from __future__ import annotations

from datetime import date

from app.study_plan import config


def touch_streak(gamification: dict, today: date | None = None) -> dict:
    """Update streak for activity today. Uses a freeze day when a single day
    was missed and freezes remain."""
    today = today or date.today()
    last = gamification.get("last_active_date")
    last_date = date.fromisoformat(str(last)) if last else None
    streak = int(gamification.get("streak", 0))
    freezes = int(gamification.get("freezes", config.STREAK_GRACE_FREEZES_START))

    if last_date == today:
        return {"streak": streak, "freezes": freezes, "last_active_date": today.isoformat()}

    if last_date is None or (today - last_date).days <= 1:
        new_streak = streak + 1 if last_date else 1
        return {"streak": new_streak, "freezes": freezes, "last_active_date": today.isoformat()}

    gap = (today - last_date).days
    if gap == 2 and freezes > 0:
        return {"streak": streak + 1, "freezes": freezes - 1, "last_active_date": today.isoformat()}
    return {"streak": 0, "freezes": freezes, "last_active_date": today.isoformat()}


def award_xp(gamification: dict, amount: int, reason: str) -> dict:
    return {"xp": int(gamification.get("xp", 0)) + amount, "last_reason": reason}


def check_badges(gamification: dict, *, plan_count: int, quiz_count: int) -> list[str]:
    badges = set(gamification.get("badges", []))
    streak = int(gamification.get("streak", 0))
    if plan_count >= 1:
        badges.add(config.BADGE_FIRST_PLAN)
    if streak >= 7:
        badges.add(config.BADGE_STREAK_7)
    if quiz_count >= 5:
        badges.add(config.BADGE_QUIZ_MASTER)
    if streak == 0 and int(gamification.get("xp", 0)) > 0:
        badges.add(config.BADGE_COMEBACK)
    return sorted(badges)
