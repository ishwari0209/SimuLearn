"""Integration tests for Scrimba AI Video Explainer endpoints and MongoDB persistence."""

from __future__ import annotations

import sys
import uuid
from pathlib import Path
from unittest.mock import MagicMock

import firebase_admin
import httpx
import pytest
from fastapi.testclient import TestClient
from firebase_admin import auth as firebase_auth

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app import auth as host_auth  # noqa: E402
from app import video_service  # noqa: E402
from app.database import get_database, init_db  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture()
def video_env(monkeypatch):
    host_auth.reset_firebase_state()
    monkeypatch.setattr(firebase_admin, "_apps", {})

    mongo_uri = f"mongomock://video-test-{uuid.uuid4().hex}"
    db_name = f"simulearn_vid_{uuid.uuid4().hex[:8]}"
    monkeypatch.setenv("MONGODB_URI", mongo_uri)
    monkeypatch.setenv("MONGODB_DB_NAME", db_name)
    monkeypatch.setenv("FIREBASE_PROJECT_ID", "demo-project-id")
    monkeypatch.setenv("FIREBASE_CREDENTIALS_PATH", "")
    monkeypatch.setenv("ALLOW_DEMO_AUTH", "false")
    monkeypatch.setenv("AUTH_DEV_BYPASS", "false")
    monkeypatch.setenv("SCRIMBA_API_KEY", "scr_test_secret_key_abc")
    monkeypatch.setenv("SCRIMBA_BASE_URL", "https://scrimba.com/api/v1")
    init_db(mongodb_uri=mongo_uri, db_name=db_name)

    monkeypatch.setattr(firebase_admin, "initialize_app", MagicMock())

    def fake_verify_id_token(token: str):
        if token == "user-a-token":
            return {
                "uid": "vid-uid-a",
                "email": "studenta@simulearn.edu",
                "name": "Student A",
                "email_verified": True,
                "firebase": {"sign_in_provider": "password"},
            }
        if token == "user-b-token":
            return {
                "uid": "vid-uid-b",
                "email": "studentb@simulearn.edu",
                "name": "Student B",
                "email_verified": True,
                "firebase": {"sign_in_provider": "password"},
            }
        if token == "unverified-token":
            return {
                "uid": "vid-uid-unverified",
                "email": "pending@simulearn.edu",
                "name": "Pending",
                "email_verified": False,
                "firebase": {"sign_in_provider": "password"},
            }
        raise firebase_auth.InvalidIdTokenError("invalid")

    monkeypatch.setattr(firebase_auth, "verify_id_token", fake_verify_id_token)

    with TestClient(app) as client:
        yield {
            "client": client,
            "db": get_database(mongodb_uri=mongo_uri, db_name=db_name),
        }

    host_auth.reset_firebase_state()


def test_video_requires_auth_and_verified_user(video_env):
    client: TestClient = video_env["client"]
    assert client.get("/api/videos").status_code == 401
    assert client.post("/api/videos/generate", json={"topic": "Binary Search"}).status_code == 401
    assert client.get("/api/videos", headers={"Authorization": "Bearer unverified-token"}).status_code == 403


def test_video_missing_scrimba_key_returns_503(video_env, monkeypatch):
    client: TestClient = video_env["client"]
    monkeypatch.setenv("SCRIMBA_API_KEY", "")
    res = client.post(
        "/api/videos/generate",
        headers={"Authorization": "Bearer user-a-token"},
        json={"topic": "HTTP Caching Headers", "video_type": "animated"},
    )
    assert res.status_code == 503


def test_ai_generated_mode_reserved_without_mock(video_env):
    client: TestClient = video_env["client"]
    res = client.post(
        "/api/videos/generate",
        headers={"Authorization": "Bearer user-a-token"},
        json={"topic": "Quantum Entanglement", "video_type": "ai_generated"},
    )
    assert res.status_code == 501
    assert "coming soon" in res.json()["detail"].lower()


def test_scrimba_generate_poll_transcript_and_mongodb_isolation(video_env, monkeypatch):
    client: TestClient = video_env["client"]
    db = video_env["db"]
    headers_a = {"Authorization": "Bearer user-a-token"}
    headers_b = {"Authorization": "Bearer user-b-token"}

    captured_create: dict = {}

    async def fake_create(*, prompt, language, mode, privacy):
        captured_create.update({"prompt": prompt, "language": language, "mode": mode, "privacy": privacy})
        return {
            "id": "scrimba_exp_001",
            "url": "https://scrimba.com/explain/scrimba_exp_001",
            "status": "generating",
            "title": "Binary Search & Big-O",
            "mode": mode,
            "privacy": privacy,
            "language": None,
            "duration_ms": 0,
        }

    poll_count = {"n": 0}

    async def fake_get(scrimba_id: str):
        poll_count["n"] += 1
        assert scrimba_id == "scrimba_exp_001"
        return {
            "id": "scrimba_exp_001",
            "url": "https://scrimba.com/explain/scrimba_exp_001",
            "embed": '<iframe src="https://scrimba.com/explain/scrimba_exp_001" allowfullscreen></iframe>',
            "status": "ready",
            "title": "Binary Search & Big-O",
            "description": "Visual walkthrough of binary search and logarithmic time complexity.",
            "language": "es",
            "duration_ms": 184000,
            "finished_at": "2026-12-19T18:20:00Z",
            "error": None,
        }

    async def fake_transcript(scrimba_id: str):
        return [{"text": "Let us see how binary search halves the search space."}]

    monkeypatch.setattr(video_service, "create_scrimba_explainer", fake_create)
    monkeypatch.setattr(video_service, "get_scrimba_explainer", fake_get)
    monkeypatch.setattr(video_service, "get_scrimba_transcript", fake_transcript)
    # Also patch imported references inside app.main
    import app.main as main_mod

    monkeypatch.setattr(main_mod, "create_scrimba_explainer", fake_create)
    monkeypatch.setattr(main_mod, "get_scrimba_explainer", fake_get)
    monkeypatch.setattr(main_mod, "get_scrimba_transcript", fake_transcript)

    # 1. Create explainer video
    create_res = client.post(
        "/api/videos/generate",
        headers=headers_a,
        json={
            "topic": "Binary Search",
            "video_type": "animated",
            "difficulty": "intermediate",
            "language": "es",
            "duration": "short",
            "aspect_mode": "landscape",
            "notes": "Include Python code",
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["status"] == "generating"
    assert created["scrimba_id"] == "scrimba_exp_001"
    assert created["embed_url"] == "https://scrimba.com/explain/scrimba_exp_001"
    assert captured_create["privacy"] == "unlisted"
    assert captured_create["language"] == "es"
    assert "Intermediate" in captured_create["prompt"]
    assert "Include Python code" in captured_create["prompt"]

    vid_id = created["id"]

    # 2. User B cannot see or fetch or delete User A's video
    assert client.get("/api/videos", headers=headers_b).json() == []
    assert client.get(f"/api/videos/{vid_id}", headers=headers_b).status_code == 404
    assert client.delete(f"/api/videos/{vid_id}", headers=headers_b).status_code == 404

    # 3. Poll GET /api/videos/{id} updates MongoDB to ready
    status_res = client.get(f"/api/videos/{vid_id}", headers=headers_a)
    assert status_res.status_code == 200
    ready = status_res.json()
    assert ready["status"] == "ready"
    assert ready["duration_ms"] == 184000
    assert ready["embed_url"] == "https://scrimba.com/explain/scrimba_exp_001"
    assert poll_count["n"] == 1

    stored = db.videos.find_one({"id": vid_id})
    assert stored["status"] == "ready"
    assert stored["duration_ms"] == 184000

    # 4. Transcript retrieval works for owner
    tr_res = client.get(f"/api/videos/{vid_id}/transcript", headers=headers_a)
    assert tr_res.status_code == 200
    assert len(tr_res.json()["entries"]) == 1

    # 5. List & delete
    assert len(client.get("/api/videos", headers=headers_a).json()) == 1
    assert client.delete(f"/api/videos/{vid_id}", headers=headers_a).status_code == 204
    assert client.get("/api/videos", headers=headers_a).json() == []


@pytest.mark.asyncio
async def test_scrimba_http_errors_never_leak_api_key(monkeypatch, caplog):
    secret = "scr_live_super_secret_999"
    monkeypatch.setenv("SCRIMBA_API_KEY", secret)
    monkeypatch.setenv("SCRIMBA_BASE_URL", "https://scrimba.com/api/v1")

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, json=None, headers=None):
            assert headers["Authorization"] == f"Bearer {secret}"
            return httpx.Response(401, json={"error": {"message": "Invalid Scrimba API key"}})

    monkeypatch.setattr(video_service.httpx, "AsyncClient", FakeClient)

    with pytest.raises(Exception) as exc:
        await video_service.create_scrimba_explainer(prompt="Explain closures", language="en")
    assert getattr(exc.value, "status_code", None) == 502
    assert secret not in str(getattr(exc.value, "detail", ""))
    assert secret not in caplog.text
