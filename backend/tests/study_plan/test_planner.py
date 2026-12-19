import pytest

from app.study_plan import schemas
from app.study_plan.ai.client import MockGeminiClient
from app.study_plan.ai.planner import generate_study_plan


def _create(**kw):
    base = {
        "source": {"type": "topic", "topic": "JavaScript"},
        "level": "beginner",
        "daily_minutes": 60,
        "study_days": [0, 1, 2, 3, 4],
        "language": "en",
        "learning_style": "practice",
    }
    base.update(kw)
    return schemas.StudyPlanCreate(**base)


@pytest.mark.asyncio
async def test_mock_generates_valid_plan():
    topics = await generate_study_plan(
        MockGeminiClient(), _create(), topic="JavaScript", material=None
    )
    assert len(topics) >= 2
    for t in topics:
        assert t.title
        assert len(t.tasks) >= 2
        assert all(5 <= task.est_minutes <= 240 for task in t.tasks)


@pytest.mark.asyncio
async def test_plan_respects_time_budget():
    create = _create(daily_minutes=30, study_days=[0], learning_style="reading")
    topics = await generate_study_plan(
        MockGeminiClient(), create, topic="JavaScript", material=None
    )
    total = sum(t.est_minutes for t in topics)
    budget = 30 * 1 * 4 * 1.15  # DEFAULT_PLAN_WEEKS=4, slack 1.15
    assert total <= budget + 10  # small rounding tolerance
