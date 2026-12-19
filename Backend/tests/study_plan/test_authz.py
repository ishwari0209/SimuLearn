import pytest
from fastapi import HTTPException

from app.core.auth import CurrentUser, _dev_user
from app.study_plan import service


def test_dev_user_is_stable_and_scoped():
    a = _dev_user("token-a")
    b = _dev_user("token-b")
    assert a.id == _dev_user("token-a").id
    assert a.id != b.id


@pytest.mark.asyncio
async def test_owned_plan_returns_404_for_other_users_plan(monkeypatch):
    """User B cannot read user A's plan: repository is user-scoped, and the
    service raises 404 when nothing is found."""

    async def fake_get_plan(db, user_id, plan_id):
        assert user_id == "user-b"
        return None  # simulate: plan belongs to user-a

    monkeypatch.setattr(service.repository, "get_plan", fake_get_plan)
    user = CurrentUser(id="user-b")
    with pytest.raises(HTTPException) as exc:
        await service._owned_plan(None, user, "plan-of-user-a")
    assert exc.value.status_code == 404
    assert exc.value.detail["code"] == "PLAN_NOT_FOUND"
