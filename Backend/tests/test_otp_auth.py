"""Integration tests for Signup OTP verification, hashed MongoDB storage, expiry, cooldown, and access control."""

from __future__ import annotations

import sys
import time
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
from app import otp_service  # noqa: E402
from app.database import get_database, init_db  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture()
def otp_env(monkeypatch):
    host_auth.reset_firebase_state()
    monkeypatch.setattr(firebase_admin, "_apps", {})

    mongo_uri = f"mongomock://otp-test-{uuid.uuid4().hex}"
    db_name = f"simulearn_otp_{uuid.uuid4().hex[:8]}"
    monkeypatch.setenv("MONGODB_URI", mongo_uri)
    monkeypatch.setenv("MONGODB_DB_NAME", db_name)
    monkeypatch.setenv("FIREBASE_PROJECT_ID", "demo-project-id")
    monkeypatch.setenv("FIREBASE_CREDENTIALS_PATH", "")
    monkeypatch.setenv("ALLOW_DEMO_AUTH", "false")
    monkeypatch.setenv("AUTH_DEV_BYPASS", "false")
    monkeypatch.setenv("STUDYPLAN_MOCK_AI", "true")
    monkeypatch.setenv("OTP_HASH_SECRET", "test-otp-hmac-secret")
    init_db(mongodb_uri=mongo_uri, db_name=db_name)

    monkeypatch.setattr(firebase_admin, "initialize_app", MagicMock())

    verified_uids: set[str] = set()
    update_user_mock = MagicMock(side_effect=lambda uid, **kwargs: verified_uids.add(uid) if kwargs.get("email_verified") else None)
    monkeypatch.setattr(firebase_auth, "update_user", update_user_mock)

    def fake_verify_id_token(token: str):
        if token == "unverified-signup-token":
            uid = "fb-unverified-uid"
            return {
                "uid": uid,
                "email": "priya@simulearn.edu",
                "name": "Priya Nair",
                "email_verified": uid in verified_uids,
                "firebase": {"sign_in_provider": "password"},
            }
        if token == "google-verified-token":
            return {
                "uid": "fb-google-verified-uid",
                "email": "arjun@gmail.com",
                "name": "Arjun Mehta",
                "email_verified": True,
                "firebase": {"sign_in_provider": "google.com"},
            }
        raise firebase_auth.InvalidIdTokenError("invalid token")

    monkeypatch.setattr(firebase_auth, "verify_id_token", fake_verify_id_token)

    sent_emails: list[dict] = []

    def fake_send_otp_email(to_email: str, full_name: str, otp: str):
        sent_emails.append({"to_email": to_email, "full_name": full_name, "otp": otp})

    monkeypatch.setattr(otp_service, "send_otp_email", fake_send_otp_email)

    with TestClient(app) as client:
        yield {
            "client": client,
            "db": get_database(mongodb_uri=mongo_uri, db_name=db_name),
            "sent_emails": sent_emails,
            "update_user_mock": update_user_mock,
            "verified_uids": verified_uids,
        }

    host_auth.reset_firebase_state()


def test_resend_required_when_unconfigured(monkeypatch):
    monkeypatch.setenv("RESEND_API_KEY", "")
    monkeypatch.setenv("RESEND_FROM_EMAIL", "")
    with pytest.raises(Exception) as exc_info:
        otp_service.send_otp_email("student@example.edu", "Student", "123456")
    assert getattr(exc_info.value, "status_code", None) == 503


def test_send_otp_email_via_resend_api(monkeypatch):
    monkeypatch.setenv("RESEND_API_KEY", "re_test_secret_key_123")
    monkeypatch.setenv("RESEND_FROM_EMAIL", "no-reply@simulearn.edu")
    monkeypatch.setenv("RESEND_FROM_NAME", "SimuLearn")

    captured: dict = {}

    def fake_post(url, json=None, headers=None, timeout=None):
        captured["url"] = url
        captured["json"] = json
        captured["headers"] = headers
        captured["timeout"] = timeout
        return httpx.Response(200, json={"id": "email_resend_123"})

    monkeypatch.setattr(otp_service.httpx, "post", fake_post)

    email_id = otp_service.send_otp_email("priya@simulearn.edu", "Priya <Admin>", "482913")
    assert email_id == "email_resend_123"
    assert captured["url"] == "https://api.resend.com/emails"
    assert captured["headers"]["Authorization"] == "Bearer re_test_secret_key_123"
    assert captured["json"]["from"] == "SimuLearn <no-reply@simulearn.edu>"
    assert captured["json"]["to"] == ["priya@simulearn.edu"]
    assert captured["json"]["subject"] == "Verify your SimuLearn email address"
    assert "482913" in captured["json"]["html"]
    assert "482913" in captured["json"]["text"]
    assert "Priya &lt;Admin&gt;" in captured["json"]["html"]
    assert "SimuLearn" in captured["json"]["html"]


def test_resend_delivery_failures_handled_without_leaking_key(monkeypatch, caplog):
    secret_key = "re_super_secret_do_not_leak"
    monkeypatch.setenv("RESEND_API_KEY", secret_key)
    monkeypatch.setenv("RESEND_FROM_EMAIL", "onboarding@resend.dev")

    # 1. Resend 401 unauthorized -> 502 without leaking API key
    monkeypatch.setattr(
        otp_service.httpx,
        "post",
        lambda *a, **kw: httpx.Response(401, json={"name": "invalid_api_key", "message": "Invalid API key"}),
    )
    with pytest.raises(Exception) as exc_401:
        otp_service.send_otp_email("student@example.edu", "Student", "654321")
    assert getattr(exc_401.value, "status_code", None) == 502
    assert "authentication failed" in str(getattr(exc_401.value, "detail", "")).lower()
    assert secret_key not in str(getattr(exc_401.value, "detail", ""))

    # 2. Resend 403 sandbox domain restriction -> clear domain verification guidance (not auth failure)
    monkeypatch.setattr(
        otp_service.httpx,
        "post",
        lambda *a, **kw: httpx.Response(
            403,
            json={
                "name": "validation_error",
                "message": "You can only send testing emails to your own email address. To send emails to other recipients, please verify a domain at resend.com/domains.",
            },
        ),
    )
    with pytest.raises(Exception) as exc_403:
        otp_service.send_otp_email("student@example.edu", "Student", "654321")
    assert getattr(exc_403.value, "status_code", None) == 502
    assert "verify a domain" in str(getattr(exc_403.value, "detail", "")).lower()
    assert "authentication failed" not in str(getattr(exc_403.value, "detail", "")).lower()

    # 3. Resend 429 rate limit -> 503
    monkeypatch.setattr(
        otp_service.httpx,
        "post",
        lambda *a, **kw: httpx.Response(429, json={"name": "rate_limit_exceeded"}),
    )
    with pytest.raises(Exception) as exc_429:
        otp_service.send_otp_email("student@example.edu", "Student", "654321")
    assert getattr(exc_429.value, "status_code", None) == 503

    # 4. Network timeout -> 504
    def raise_timeout(*args, **kwargs):
        raise httpx.ReadTimeout("timed out")

    monkeypatch.setattr(otp_service.httpx, "post", raise_timeout)
    with pytest.raises(Exception) as exc_to:
        otp_service.send_otp_email("student@example.edu", "Student", "654321")
    assert getattr(exc_to.value, "status_code", None) == 504

    assert secret_key not in caplog.text


def test_quoted_resend_env_vars_cleaned(monkeypatch):
    from app.config import get_settings

    monkeypatch.setenv("RESEND_API_KEY", '  "re_quoted_key_999"  ')
    monkeypatch.setenv("RESEND_FROM_EMAIL", " 'SimuLearn <onboarding@resend.dev>' ")
    settings = get_settings()
    assert settings.resend_api_key == "re_quoted_key_999"
    assert settings.resend_from_email == "SimuLearn <onboarding@resend.dev>"


def test_signup_otp_hash_blocking_cooldown_attempts_expiry_and_activation(otp_env, monkeypatch):
    client: TestClient = otp_env["client"]
    db = otp_env["db"]
    sent_emails: list[dict] = otp_env["sent_emails"]

    base_ts = 1_750_000_000.0
    monkeypatch.setattr(otp_service.time, "time", lambda: base_ts)

    headers = {"Authorization": "Bearer unverified-signup-token"}

    # 1. Unverified user cannot access dashboard, profile, or study plan
    dash_blocked = client.get("/api/dashboard", headers=headers)
    assert dash_blocked.status_code == 403
    assert dash_blocked.headers.get("X-Auth-Code") == "EMAIL_NOT_VERIFIED"
    assert client.post("/api/auth/sync", headers=headers, json={}).status_code == 403
    assert client.get("/api/v1/study-plans", headers=headers).status_code == 403

    # 2. Send signup OTP creates PENDING_VERIFICATION record without creating db.users profile
    send_res = client.post(
        "/api/auth/otp/send",
        headers=headers,
        json={
            "full_name": "Priya Nair",
            "grade_or_major": "B.Tech AI",
            "learning_goal": "Prepare for ML finals",
        },
    )
    assert send_res.status_code == 200
    assert send_res.json()["status"] == "sent"
    assert send_res.json()["account_status"] == "PENDING_VERIFICATION"
    assert send_res.json()["expires_in_seconds"] == 300
    assert send_res.json()["cooldown_seconds"] == 60
    assert len(sent_emails) == 1

    first_otp = sent_emails[0]["otp"]
    assert len(first_otp) == 6 and first_otp.isdigit()

    otp_doc = db.email_otps.find_one({"uid": "fb-unverified-uid"})
    assert otp_doc is not None
    assert "otp" not in otp_doc
    assert first_otp not in str(otp_doc.values())
    assert otp_doc["otp_hash"] != first_otp

    # Unverified user MUST NOT have an entry in db.users yet
    assert db.users.find_one({"uid": "fb-unverified-uid"}) is None
    pending_signup = db.pending_signups.find_one({"uid": "fb-unverified-uid"})
    assert pending_signup is not None
    assert pending_signup["email_verified"] is False
    assert pending_signup["account_status"] == "PENDING_VERIFICATION"
    assert "password" not in pending_signup
    assert "password_hash" not in pending_signup

    # 3. Resend within 60 seconds is rejected with 429 + Retry-After
    too_soon = client.post("/api/auth/otp/resend", headers=headers)
    assert too_soon.status_code == 429
    assert int(too_soon.headers["Retry-After"]) >= 1

    # 4. Five incorrect attempts lock verification for that OTP
    wrong_otp = "000000" if first_otp != "000000" else "999999"
    for attempt_num in range(1, 5):
        bad = client.post("/api/auth/otp/verify", headers=headers, json={"otp": wrong_otp})
        assert bad.status_code == 400
        assert f"{5 - attempt_num} attempt(s) remaining" in bad.json()["detail"]

    fifth = client.post("/api/auth/otp/verify", headers=headers, json={"otp": wrong_otp})
    assert fifth.status_code == 429

    # Even valid first OTP is blocked after 5 failed attempts
    after_lock = client.post("/api/auth/otp/verify", headers=headers, json={"otp": first_otp})
    assert after_lock.status_code == 429

    # 5. Advance 65s -> resend succeeds and issues fresh OTP; check expiry after 5 minutes
    monkeypatch.setattr(otp_service.time, "time", lambda: base_ts + 65.0)
    resend_ok = client.post("/api/auth/otp/resend", headers=headers)
    assert resend_ok.status_code == 200
    assert len(sent_emails) == 2
    second_otp = sent_emails[1]["otp"]

    # Expired OTP after 301s
    monkeypatch.setattr(otp_service.time, "time", lambda: base_ts + 65.0 + 301.0)
    expired_res = client.post("/api/auth/otp/verify", headers=headers, json={"otp": second_otp})
    assert expired_res.status_code == 400
    assert "expired" in expired_res.json()["detail"].lower()

    # 6. Request another fresh OTP after expiry and verify within 5 minutes
    monkeypatch.setattr(otp_service.time, "time", lambda: base_ts + 400.0)
    resend_3 = client.post("/api/auth/otp/resend", headers=headers)
    assert resend_3.status_code == 200
    third_otp = sent_emails[2]["otp"]

    verify_ok = client.post("/api/auth/otp/verify", headers=headers, json={"otp": third_otp})
    assert verify_ok.status_code == 200
    verify_body = verify_ok.json()
    assert verify_body["verified"] is True
    assert verify_body["user"]["email_verified"] is True
    assert verify_body["user"]["account_status"] == "active"
    assert verify_body["user"]["grade_or_major"] == "B.Tech AI"
    assert verify_body["user"]["learning_goal"] == "Prepare for ML finals"

    otp_env["update_user_mock"].assert_called_once_with("fb-unverified-uid", email_verified=True)
    assert db.email_otps.find_one({"uid": "fb-unverified-uid"}) is None
    assert db.pending_signups.find_one({"uid": "fb-unverified-uid"}) is None
    assert db.users.find_one({"uid": "fb-unverified-uid"}) is not None

    # Reusing the same OTP must be rejected
    reused = client.post("/api/auth/otp/verify", headers=headers, json={"otp": third_otp})
    assert reused.status_code == 400

    # 7. Now verified user can access dashboard, profile, and study plans
    dash_ok = client.get("/api/dashboard", headers=headers)
    assert dash_ok.status_code == 200
    assert dash_ok.json()["user"]["email_verified"] is True
    assert client.get("/api/v1/study-plans", headers=headers).status_code == 200


def test_failed_email_delivery_leaves_pending_state_and_allows_retry(otp_env, monkeypatch):
    from fastapi import HTTPException

    client: TestClient = otp_env["client"]
    db = otp_env["db"]
    headers = {"Authorization": "Bearer unverified-signup-token"}

    def fail_send(*args, **kwargs):
        raise HTTPException(status_code=502, detail="Simulated Resend failure")

    monkeypatch.setattr(otp_service, "send_otp_email", fail_send)

    failed = client.post(
        "/api/auth/otp/send",
        headers=headers,
        json={"full_name": "Priya Nair", "grade_or_major": "CS"},
    )
    assert failed.status_code == 502
    assert db.users.find_one({"uid": "fb-unverified-uid"}) is None
    assert db.pending_signups.find_one({"uid": "fb-unverified-uid"}) is not None
    assert db.email_otps.find_one({"uid": "fb-unverified-uid"}) is None
    assert client.get("/api/dashboard", headers=headers).status_code == 403

    # Retry succeeds immediately without 60s cooldown once email delivery recovers
    delivered: list[str] = []
    monkeypatch.setattr(otp_service, "send_otp_email", lambda to_email, full_name, otp: delivered.append(otp))
    retry_ok = client.post("/api/auth/otp/send", headers=headers, json={"full_name": "Priya Nair"})
    assert retry_ok.status_code == 200
    assert len(delivered) == 1
    assert db.users.find_one({"uid": "fb-unverified-uid"}) is None


def test_google_verified_user_skips_otp(otp_env):
    client: TestClient = otp_env["client"]
    sent_emails: list[dict] = otp_env["sent_emails"]
    google_headers = {"Authorization": "Bearer google-verified-token"}

    sync_res = client.post("/api/auth/sync", headers=google_headers, json={})
    assert sync_res.status_code == 200
    assert sync_res.json()["auth_provider"] == "google"
    assert sync_res.json()["email_verified"] is True

    otp_res = client.post("/api/auth/otp/send", headers=google_headers, json={})
    assert otp_res.status_code == 200
    assert otp_res.json()["status"] == "already_verified"
    assert len(sent_emails) == 0

    assert client.get("/api/dashboard", headers=google_headers).status_code == 200
