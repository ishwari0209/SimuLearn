"""Integration tests for SimuLearn Backend API (MongoDB + PyMongo)."""

from __future__ import annotations

import os
import sys
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.database import get_database, init_db  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture()
def client(monkeypatch):
    mongo_uri = os.getenv("TEST_MONGODB_URI", f"mongomock://test-{uuid.uuid4().hex}")
    db_name = f"simulearn_test_{uuid.uuid4().hex[:8]}"

    monkeypatch.setenv("MONGODB_URI", mongo_uri)
    monkeypatch.setenv("MONGODB_DB_NAME", db_name)
    monkeypatch.setenv("ALLOW_DEMO_AUTH", "true")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("OPENAI_API_KEY", "")
    init_db(mongodb_uri=mongo_uri, db_name=db_name)

    with TestClient(app) as test_client:
        yield test_client

    if not mongo_uri.startswith("mongomock://"):
        get_database(mongodb_uri=mongo_uri, db_name=db_name).client.drop_database(db_name)


def test_health_and_contact(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["database"] == "mongodb"

    contact = client.post(
        "/api/contact",
        json={
            "name": "Maya Lin",
            "email": "maya@example.edu",
            "subject": "Calculus course support",
            "message": "Can SimuLearn help our study group prepare for midterms?",
        },
    )
    assert contact.status_code == 201
    assert contact.json()["status"] == "received"


def test_auth_dashboard_profile_and_contextual_chat(client: TestClient):
    # 1. Protected endpoints reject unauthenticated callers
    assert client.get("/api/dashboard").status_code == 401

    # 2. Register a new student
    reg = client.post(
        "/api/auth/register",
        json={
            "email": "student@simulearn.edu",
            "password": "password123",
            "full_name": "Jordan Patel",
            "grade_or_major": "Computer Science",
            "learning_goal": "Master algorithms and calculus",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 3. Duplicate registration returns 409
    dup = client.post(
        "/api/auth/register",
        json={
            "email": "student@simulearn.edu",
            "password": "password123",
            "full_name": "Jordan Patel",
            "grade_or_major": "Computer Science",
        },
    )
    assert dup.status_code == 409

    # 4. Login with same credentials
    login = client.post(
        "/api/auth/login",
        json={"email": "student@simulearn.edu", "password": "password123"},
    )
    assert login.status_code == 200

    # 5. Ask an academic question (creates conversation in MongoDB)
    chat1 = client.post(
        "/api/chat/send",
        headers=headers,
        json={"message": "What is a derivative in calculus?"},
    )
    assert chat1.status_code == 200
    chat1_data = chat1.json()
    conv_id = chat1_data["conversation_id"]
    assert chat1_data["subject"] == "Mathematics"
    assert "derivative" in chat1_data["assistant_message"]["content"].lower()

    # 6. Ask a follow-up question in the same conversation
    chat2 = client.post(
        "/api/chat/send",
        headers=headers,
        json={"conversation_id": conv_id, "message": "Explain this simpler please"},
    )
    assert chat2.status_code == 200
    assert chat2.json()["conversation_id"] == conv_id

    # 7. Verify conversation history contains all 4 messages
    detail = client.get(f"/api/chat/conversations/{conv_id}", headers=headers)
    assert detail.status_code == 200
    assert len(detail.json()["messages"]) == 4

    # 8. Update profile settings
    upd = client.put(
        "/api/users/me",
        headers=headers,
        json={"preferred_style": "Visual analogies"},
    )
    assert upd.status_code == 200
    assert upd.json()["preferred_style"] == "Visual analogies"

    # 9. Dashboard reflects updated stats and recent activity
    dash = client.get("/api/dashboard", headers=headers)
    assert dash.status_code == 200
    dash_data = dash.json()
    assert dash_data["user"]["full_name"] == "Jordan Patel"
    assert dash_data["stats"]["total_questions"] == 2
    assert dash_data["stats"]["total_conversations"] == 1
    assert len(dash_data["recent_activities"]) >= 2

    # 10. Delete conversation and verify messages are cleaned up
    delete_res = client.delete(f"/api/chat/conversations/{conv_id}", headers=headers)
    assert delete_res.status_code == 204
    assert client.get(f"/api/chat/conversations/{conv_id}", headers=headers).status_code == 404


def test_study_plan_router_integration(client: TestClient, monkeypatch):
    from app.study_plan.ai.client import reset_ai_client

    monkeypatch.setenv("STUDYPLAN_MOCK_AI", "true")
    monkeypatch.setenv("AUTH_DEV_BYPASS", "false")
    reset_ai_client()

    # Unauthenticated call to study-plan endpoint should be rejected
    assert client.get("/api/v1/study-plans").status_code == 401

    reg = client.post(
        "/api/auth/register",
        json={
            "email": "planner@simulearn.edu",
            "password": "password123",
            "full_name": "Priya Sharma",
            "grade_or_major": "Data Science",
        },
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # Generate a study plan via mock AI background job
    gen = client.post(
        "/api/v1/study-plans/generate",
        headers=headers,
        json={
            "source": {"type": "topic", "topic": "Linear Algebra"},
            "level": "beginner",
            "language": "en",
            "daily_minutes": 45,
            "study_days": [0, 1, 2, 3, 4],
        },
    )
    assert gen.status_code == 202
    job_id = gen.json()["job_id"]

    job = client.get(f"/api/v1/jobs/{job_id}", headers=headers)
    assert job.status_code == 200
    assert job.json()["status"] == "succeeded"
    plan_id = job.json()["result_ref"]["plan_id"]
    assert plan_id

    plans = client.get("/api/v1/study-plans", headers=headers)
    assert plans.status_code == 200
    assert plans.json()["total"] == 1

    today = client.get("/api/v1/study-plans/today-tasks", headers=headers)
    assert today.status_code == 200

    gam = client.get("/api/v1/gamification/me", headers=headers)
    assert gam.status_code == 200
    assert "xp" in gam.json()
