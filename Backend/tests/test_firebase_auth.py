"""Verification tests for Firebase Admin SDK initialization, token verification, and MongoDB auth flows."""

from __future__ import annotations

import sys
import uuid
from pathlib import Path
from unittest.mock import MagicMock

import firebase_admin
import pytest
from fastapi.testclient import TestClient
from firebase_admin import auth as firebase_auth

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app import auth as host_auth  # noqa: E402
from app.config import BASE_DIR  # noqa: E402
from app.database import get_database, init_db  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(autouse=True)
def reset_firebase(monkeypatch):
    host_auth.reset_firebase_state()
    monkeypatch.setattr(firebase_admin, "_apps", {})
    yield
    host_auth.reset_firebase_state()


def test_resolve_relative_credentials_path():
    resolved = host_auth.resolve_credentials_path("./secrets/firebase-service-account.json")
    assert resolved == (BASE_DIR / "secrets" / "firebase-service-account.json").resolve()
    assert host_auth.resolve_credentials_path("") is None


def test_init_firebase_loads_service_account_from_relative_path(tmp_path, monkeypatch):
    fake_cred_file = tmp_path / "dummy-sa.json"
    fake_cred_file.write_text('{"type": "service_account"}', encoding="utf-8")

    monkeypatch.setenv("FIREBASE_CREDENTIALS_PATH", str(fake_cred_file))
    monkeypatch.setenv("FIREBASE_PROJECT_ID", "demo-project-id")

    mock_cert = MagicMock(return_value="mock-cred-obj")
    mock_init = MagicMock()
    monkeypatch.setattr(host_auth.credentials, "Certificate", mock_cert)
    monkeypatch.setattr(firebase_admin, "initialize_app", mock_init)

    assert host_auth.init_firebase() is True
    assert host_auth.is_firebase_credentials_loaded() is True
    mock_cert.assert_called_once_with(str(fake_cred_file))
    mock_init.assert_called_once_with("mock-cred-obj", options={"projectId": "demo-project-id"})


def test_init_firebase_fails_cleanly_when_configured_credentials_missing(tmp_path, monkeypatch):
    missing_file = tmp_path / "does-not-exist.json"
    monkeypatch.setenv("FIREBASE_CREDENTIALS_PATH", str(missing_file))
    monkeypatch.setenv("FIREBASE_PROJECT_ID", "demo-project-id")

    assert host_auth.init_firebase() is False
    assert host_auth.is_firebase_credentials_loaded() is False


def test_production_auth_flows_email_google_mongodb_and_protected_routes(monkeypatch):
    mongo_uri = f"mongomock://fb-test-{uuid.uuid4().hex}"
    db_name = f"simulearn_fb_{uuid.uuid4().hex[:8]}"
    monkeypatch.setenv("MONGODB_URI", mongo_uri)
    monkeypatch.setenv("MONGODB_DB_NAME", db_name)
    monkeypatch.setenv("FIREBASE_PROJECT_ID", "demo-project-id")
    monkeypatch.setenv("FIREBASE_CREDENTIALS_PATH", "")
    monkeypatch.setenv("ALLOW_DEMO_AUTH", "false")
    monkeypatch.setenv("AUTH_DEV_BYPASS", "false")
    monkeypatch.setenv("STUDYPLAN_MOCK_AI", "true")
    init_db(mongodb_uri=mongo_uri, db_name=db_name)

    monkeypatch.setattr(firebase_admin, "initialize_app", MagicMock())

    token_claims = {
        "email-user-token": {
            "uid": "fb-email-uid-1",
            "email": "student1@simulearn.edu",
            "name": "Rohan Kulkarni",
            "firebase": {"sign_in_provider": "password"},
        },
        "duplicate-email-uid-token": {
            "uid": "fb-email-uid-other",
            "email": "student1@simulearn.edu",
            "name": "Other User",
            "firebase": {"sign_in_provider": "password"},
        },
        "google-new-token": {
            "uid": "fb-google-uid-1",
            "email": "ananya@gmail.com",
            "name": "Ananya Verma",
            "picture": "https://example.com/ananya.png",
            "firebase": {"sign_in_provider": "google.com"},
        },
        "google-switched-token": {
            "uid": "fb-google-uid-2",
            "email": "ananya.work@gmail.com",
            "name": "Ananya Work",
            "picture": "https://example.com/work.png",
            "firebase": {"sign_in_provider": "google.com"},
        },
    }

    def fake_verify_id_token(token: str):
        if token in token_claims:
            return token_claims[token]
        if token == "expired-id-token":
            raise firebase_auth.ExpiredIdTokenError("token expired", cause=None)
        raise firebase_auth.InvalidIdTokenError("invalid token")

    monkeypatch.setattr(firebase_auth, "verify_id_token", fake_verify_id_token)

    with TestClient(app) as client:
        # Local dev auth endpoints are disabled in production mode
        assert client.post(
            "/api/auth/register",
            json={"email": "x@y.com", "password": "password123", "full_name": "Test User"},
        ).status_code == 403
        assert client.post(
            "/api/auth/google-demo",
            json={"email": "x@y.com", "full_name": "Test User"},
        ).status_code == 403

        # Unauthenticated dashboard access is rejected
        assert client.get("/api/dashboard").status_code == 401
        assert client.get("/api/v1/study-plans").status_code == 401

        # 1. New email/password Firebase signup -> MongoDB profile created without password
        email_headers = {"Authorization": "Bearer email-user-token"}
        sync_email = client.post(
            "/api/auth/sync",
            headers=email_headers,
            json={
                "full_name": "Rohan Kulkarni",
                "grade_or_major": "Computer Science",
                "learning_goal": "Master AI systems",
            },
        )
        assert sync_email.status_code == 200
        assert sync_email.json()["uid"] == "fb-email-uid-1"
        assert sync_email.json()["auth_provider"] == "password"

        db = get_database(mongodb_uri=mongo_uri, db_name=db_name)
        stored_email_user = db.users.find_one({"uid": "fb-email-uid-1"})
        assert stored_email_user is not None
        assert "password" not in stored_email_user
        assert "password_hash" not in stored_email_user

        # Duplicate email under a different UID returns 409 cleanly
        dup_res = client.post(
            "/api/auth/sync",
            headers={"Authorization": "Bearer duplicate-email-uid-token"},
            json={},
        )
        assert dup_res.status_code == 409

        # 2. Existing email/password login (sync + dashboard access)
        assert client.get("/api/dashboard", headers=email_headers).json()["user"]["uid"] == "fb-email-uid-1"

        # 3 & 4. New Google account selection & registration
        google_headers_1 = {"Authorization": "Bearer google-new-token"}
        sync_g1 = client.post(
            "/api/auth/sync",
            headers=google_headers_1,
            json={"grade_or_major": "Data Science"},
        )
        assert sync_g1.status_code == 200
        assert sync_g1.json()["uid"] == "fb-google-uid-1"
        assert sync_g1.json()["auth_provider"] == "google"
        assert sync_g1.json()["email"] == "ananya@gmail.com"
        stored_g1 = db.users.find_one({"uid": "fb-google-uid-1"})
        assert "password" not in stored_g1
        assert "password_hash" not in stored_g1

        # 5. Switching to a second Google account creates separate profile by UID
        google_headers_2 = {"Authorization": "Bearer google-switched-token"}
        sync_g2 = client.post("/api/auth/sync", headers=google_headers_2, json={})
        assert sync_g2.status_code == 200
        assert sync_g2.json()["uid"] == "fb-google-uid-2"
        assert sync_g2.json()["email"] == "ananya.work@gmail.com"

        # 6. Existing Google account login preserves profile & learning data
        chat_res = client.post(
            "/api/chat/send",
            headers=google_headers_1,
            json={"message": "Explain Newton's laws briefly"},
        )
        assert chat_res.status_code == 200
        sp_res = client.get("/api/v1/study-plans", headers=google_headers_1)
        assert sp_res.status_code == 200

        # 7 & 8. Logout (no token -> 401) and re-login (dashboard retrieves MongoDB data)
        assert client.get("/api/dashboard").status_code == 401
        dash_after_relogin = client.get("/api/dashboard", headers=google_headers_1)
        assert dash_after_relogin.status_code == 200
        assert dash_after_relogin.json()["user"]["uid"] == "fb-google-uid-1"
        assert dash_after_relogin.json()["stats"]["total_questions"] == 1

        # Expired and invalid Firebase tokens rejected
        assert client.get("/api/users/me", headers={"Authorization": "Bearer expired-id-token"}).status_code == 401
        assert client.get("/api/users/me", headers={"Authorization": "Bearer bad-token"}).status_code == 401
