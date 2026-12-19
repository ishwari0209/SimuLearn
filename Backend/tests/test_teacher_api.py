"""Integration tests for AI Virtual Teacher endpoints, Gemini lesson generation, Q&A, and HeyGen proxy."""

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
from app import teacher_service  # noqa: E402
from app.database import get_database, init_db  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture()
def teacher_env(monkeypatch):
    host_auth.reset_firebase_state()
    monkeypatch.setattr(firebase_admin, "_apps", {})

    mongo_uri = f"mongomock://teacher-test-{uuid.uuid4().hex}"
    db_name = f"simulearn_teacher_{uuid.uuid4().hex[:8]}"
    monkeypatch.setenv("MONGODB_URI", mongo_uri)
    monkeypatch.setenv("MONGODB_DB_NAME", db_name)
    monkeypatch.setenv("FIREBASE_PROJECT_ID", "demo-project-id")
    monkeypatch.setenv("FIREBASE_CREDENTIALS_PATH", "")
    monkeypatch.setenv("ALLOW_DEMO_AUTH", "false")
    monkeypatch.setenv("AUTH_DEV_BYPASS", "false")
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setenv("GEMINI_MODEL", "gemini-2.5-flash")
    monkeypatch.setenv("HEYGEN_API_KEY", "")
    monkeypatch.setenv("LIVEAVATAR_API_KEY", "")
    init_db(mongodb_uri=mongo_uri, db_name=db_name)

    monkeypatch.setattr(firebase_admin, "initialize_app", MagicMock())

    def fake_verify_id_token(token: str):
        if token == "teacher-user-a":
            return {
                "uid": "teach-uid-a",
                "email": "a@simulearn.edu",
                "name": "Student A",
                "email_verified": True,
                "firebase": {"sign_in_provider": "password"},
            }
        if token == "teacher-user-b":
            return {
                "uid": "teach-uid-b",
                "email": "b@simulearn.edu",
                "name": "Student B",
                "email_verified": True,
                "firebase": {"sign_in_provider": "password"},
            }
        if token == "teacher-unverified":
            return {
                "uid": "teach-uid-unverified",
                "email": "u@simulearn.edu",
                "name": "Unverified",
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


def test_teacher_auth_and_missing_keys_guards(teacher_env, monkeypatch):
    client: TestClient = teacher_env["client"]
    assert client.get("/api/teacher/lessons").status_code == 401
    assert client.get("/api/teacher/lessons", headers={"Authorization": "Bearer teacher-unverified"}).status_code == 403

    headers_a = {"Authorization": "Bearer teacher-user-a"}

    # Missing GEMINI_API_KEY refuses without mock fallback
    monkeypatch.setenv("GEMINI_API_KEY", "")
    res = client.post(
        "/api/teacher/lessons",
        headers=headers_a,
        json={"topic": "Binary Search"},
    )
    assert res.status_code == 503

    # Missing HEYGEN_API_KEY reports configured=False and returns 503 on session creation
    cfg = client.get("/api/teacher/avatar/config", headers=headers_a)
    assert cfg.status_code == 200
    assert cfg.json()["configured"] is False
    av_res = client.post(
        "/api/teacher/avatar/session",
        headers=headers_a,
        json={"avatar_id": "Wayne_20240711"},
    )
    assert av_res.status_code == 503


def test_teacher_lesson_generation_qa_progress_and_isolation(teacher_env, monkeypatch):
    client: TestClient = teacher_env["client"]
    db = teacher_env["db"]
    headers_a = {"Authorization": "Bearer teacher-user-a"}
    headers_b = {"Authorization": "Bearer teacher-user-b"}

    captured_calls: list[dict] = []

    async def fake_gemini_json(*, system_prompt, user_prompt, temperature=0.45, max_tokens=4096):
        captured_calls.append({"system": system_prompt, "user": user_prompt})
        if "Return strict JSON:\n{\n  \"answer\"" in user_prompt:
            return {
                "answer": "Base case stops the recursion so the call stack unwinds cleanly instead of overflowing.",
                "diagram_note": "if n <= 1: return 1  # base case",
                "resume_line": "Now let us return to tracing the recursive calls.",
            }
        return {
            "title": "Mastering Recursion & Call Stacks",
            "overview": "We will build intuition for recursive calls and trace stack frames visually.",
            "key_terms": ["Base Case", "Recursive Case", "Call Stack"],
            "segments": [
                {
                    "index": 0,
                    "title": "What is Recursion?",
                    "spoken_script": "Recursion is when a function solves a problem by calling itself on smaller inputs. Every recursion needs a base case.",
                    "subtitles": "Recursion solves problems using smaller self-calls plus a base case.",
                    "diagram_title": "Recursion Flow",
                    "diagram_type": "flow",
                    "diagram_steps": ["Check Base Case", "Recurse on n-1", "Combine Results"],
                    "diagram_code": "def fact(n):\n  return 1 if n <= 1 else n * fact(n - 1)",
                    "worked_example": "fact(3) -> 3 * fact(2) -> 3 * 2 * 1 = 6",
                    "key_notes": ["Always define a base case", "Each call pushes a stack frame"],
                },
                {
                    "index": 1,
                    "title": "Tracing the Call Stack",
                    "spoken_script": "Each call waits on the stack until the base case returns.",
                    "subtitles": "Stack frames wait until the base case returns.",
                    "diagram_title": "Call Stack",
                    "diagram_type": "flow",
                    "diagram_steps": ["fact(3)", "fact(2)", "fact(1) -> 1"],
                    "diagram_code": "",
                    "worked_example": "Stack unwinds top-down from fact(1).",
                    "key_notes": ["LIFO stack order"],
                },
            ],
        }

    monkeypatch.setattr(teacher_service, "_call_gemini_json", fake_gemini_json)

    # 1. Generate classroom lesson
    create_res = client.post(
        "/api/teacher/lessons",
        headers=headers_a,
        json={
            "topic": "Recursion",
            "instructions": "Include Python code",
            "difficulty": "beginner",
            "language": "en",
            "duration": "short",
            "avatar_id": "Wayne_20240711",
            "avatar_name": "Prof. Wayne",
        },
    )
    assert create_res.status_code == 201
    session = create_res.json()
    sid = session["id"]
    assert session["title"] == "Mastering Recursion & Call Stacks"
    assert len(session["segments"]) == 2
    assert "Include Python code" in captured_calls[0]["user"]

    # 2. User B isolation enforced
    assert client.get("/api/teacher/lessons", headers=headers_b).json() == []
    assert client.get(f"/api/teacher/lessons/{sid}", headers=headers_b).status_code == 404
    assert client.post(f"/api/teacher/lessons/{sid}/ask", headers=headers_b, json={"question": "Why?"}).status_code == 404
    assert client.delete(f"/api/teacher/lessons/{sid}", headers=headers_b).status_code == 404

    # 3. Update progress to segment 1
    prog = client.patch(
        f"/api/teacher/lessons/{sid}/progress",
        headers=headers_a,
        json={"current_segment_index": 1, "status": "paused"},
    )
    assert prog.status_code == 200
    assert prog.json()["current_segment_index"] == 1
    assert prog.json()["status"] == "paused"

    # 4. Ask live interruption question with segment context
    ask_res = client.post(
        f"/api/teacher/lessons/{sid}/ask",
        headers=headers_a,
        json={"question": "Why do we need a base case?", "current_segment_index": 1},
    )
    assert ask_res.status_code == 200
    ask_body = ask_res.json()
    assert "base case" in ask_body["entry"]["answer"].lower()
    assert len(ask_body["qa_history"]) == 1
    assert "Tracing the Call Stack" in captured_calls[1]["user"]

    # 5. MongoDB persists segments + Q&A + progress
    stored = db.teacher_sessions.find_one({"id": sid})
    assert stored is not None
    assert len(stored["qa_history"]) == 1
    assert stored["current_segment_index"] == 1

    # 6. Delete cleanup
    assert client.delete(f"/api/teacher/lessons/{sid}", headers=headers_a).status_code == 204
    assert client.get(f"/api/teacher/lessons/{sid}", headers=headers_a).status_code == 404


@pytest.mark.asyncio
async def test_heygen_v3_and_liveavatar_proxy_never_leak_keys(teacher_env, monkeypatch, caplog):
    client: TestClient = teacher_env["client"]
    headers_a = {"Authorization": "Bearer teacher-user-a"}
    heygen_secret = "hg_live_super_secret_key"
    liveavatar_secret = "la_live_super_secret_key"
    monkeypatch.setenv("HEYGEN_API_KEY", heygen_secret)
    monkeypatch.setenv("LIVEAVATAR_API_KEY", "")

    class FakeProviderClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url, headers=None):
            if "/v3/avatars" in url:
                assert headers["x-api-key"] == heygen_secret
                return httpx.Response(
                    200,
                    json={
                        "data": [
                            {
                                "id": "e0e84faea390465896db75a83be45085",
                                "name": "Annie",
                                "gender": "female",
                                "default_voice_id": "voice_annie_1",
                                "preview_image_url": "https://static.heygen.ai/annie.webp",
                                "preview_video_url": "https://static.heygen.ai/annie.mp4",
                            }
                        ]
                    },
                )
            raise AssertionError(f"Unexpected GET {url}")

        async def request(self, method, url, headers=None, json=None):
            if "/v3/videos" in url:
                assert headers["x-api-key"] == heygen_secret
                if method == "POST":
                    return httpx.Response(200, json={"data": {"video_id": "vid_hg_123", "status": "pending"}})
                return httpx.Response(
                    200,
                    json={"data": {"status": "completed", "video_url": "https://cdn.heygen.ai/out.mp4"}},
                )
            if "/v1/sessions/token" in url:
                assert headers["X-API-KEY"] == liveavatar_secret
                return httpx.Response(200, json={"data": {"session_id": "la_sess_1", "session_token": "tok_secret"}})
            if "/v1/sessions/start" in url:
                assert headers["Authorization"] == "Bearer tok_secret"
                return httpx.Response(
                    200,
                    json={
                        "data": {
                            "session_id": "la_sess_1",
                            "livekit_url": "wss://livekit.example",
                            "livekit_client_token": "lk_client_tok",
                        }
                    },
                )
            if "/v1/sessions/stop" in url:
                assert headers["X-API-KEY"] == liveavatar_secret
                return httpx.Response(200, json={"data": {"stopped": True}})
            raise AssertionError(f"Unexpected {method} {url}")

    monkeypatch.setattr(teacher_service.httpx, "AsyncClient", FakeProviderClient)

    # 1. With only HEYGEN_API_KEY, config fetches HeyGen v3 avatars and reports streaming_configured=False
    cfg = client.get("/api/teacher/avatar/config", headers=headers_a)
    assert cfg.status_code == 200
    cfg_body = cfg.json()
    assert cfg_body["configured"] is True
    assert cfg_body["video_render_configured"] is True
    assert cfg_body["streaming_configured"] is False
    assert cfg_body["avatars"][0]["name"] == "Annie"

    # 2. Creating streaming session without LIVEAVATAR_API_KEY returns clean 503 (never 502)
    sess_no_la = client.post(
        "/api/teacher/avatar/session",
        headers=headers_a,
        json={"avatar_id": "e0e84faea390465896db75a83be45085"},
    )
    assert sess_no_la.status_code == 503
    assert "LIVEAVATAR_API_KEY" in sess_no_la.json()["detail"]

    # 3. Render & poll HeyGen v3 avatar lesson video
    async def fake_gemini_json(*, system_prompt, user_prompt, temperature=0.45, max_tokens=4096):
        return {
            "title": "Binary Search Lesson",
            "overview": "Learn binary search.",
            "key_terms": ["Midpoint"],
            "segments": [
                {
                    "index": 0,
                    "title": "Intro",
                    "spoken_script": "Binary search halves the array on each step.",
                    "subtitles": "Binary search halves the search range.",
                }
            ],
        }

    monkeypatch.setattr(teacher_service, "_call_gemini_json", fake_gemini_json)
    created = client.post(
        "/api/teacher/lessons",
        headers=headers_a,
        json={"topic": "Binary Search", "avatar_id": "e0e84faea390465896db75a83be45085", "avatar_name": "Annie"},
    ).json()

    render = client.post(f"/api/teacher/lessons/{created['id']}/render-video", headers=headers_a)
    assert render.status_code == 200
    assert render.json()["rendered_video_id"] == "vid_hg_123"

    polled = client.get(f"/api/teacher/lessons/{created['id']}/video-status", headers=headers_a)
    assert polled.status_code == 200
    assert polled.json()["rendered_video_status"] == "completed"
    assert polled.json()["rendered_video_url"] == "https://cdn.heygen.ai/out.mp4"

    # 4. With LIVEAVATAR_API_KEY set, LiveAvatar session initializes & stops cleanly
    monkeypatch.setenv("LIVEAVATAR_API_KEY", liveavatar_secret)
    sess_ok = client.post(
        "/api/teacher/avatar/session",
        headers=headers_a,
        json={"avatar_id": "e0e84faea390465896db75a83be45085"},
    )
    assert sess_ok.status_code == 200
    assert sess_ok.json()["session_id"] == "la_sess_1"
    assert sess_ok.json()["livekit_url"] == "wss://livekit.example"

    stopped = client.post("/api/teacher/avatar/stop", headers=headers_a, json={"session_id": "la_sess_1"})
    assert stopped.status_code == 200

    assert heygen_secret not in caplog.text
    assert liveavatar_secret not in caplog.text


@pytest.mark.asyncio
async def test_avatar_insufficient_credits_and_api_errors_return_structured_fallback(teacher_env, monkeypatch, caplog):
    client: TestClient = teacher_env["client"]
    headers_a = {"Authorization": "Bearer teacher-user-a"}
    heygen_secret = "hg_secret_credit_test"
    liveavatar_secret = "la_secret_credit_test"
    monkeypatch.setenv("HEYGEN_API_KEY", heygen_secret)
    monkeypatch.setenv("LIVEAVATAR_API_KEY", liveavatar_secret)

    scenario = {"mode": "credits"}

    class FakeErrorProviderClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url, headers=None):
            if scenario["mode"] == "credits":
                return httpx.Response(
                    402,
                    json={"error": {"code": "insufficient_credits", "message": "Insufficient credits"}},
                )
            return httpx.Response(200, json={"data": []})

        async def request(self, method, url, headers=None, json=None):
            if scenario["mode"] == "credits":
                return httpx.Response(
                    402,
                    json={"code": 4002, "message": "Insufficient credits to create session"},
                )
            if scenario["mode"] == "auth":
                return httpx.Response(
                    401,
                    json={"code": 4001, "message": "Invalid API key"},
                )
            return httpx.Response(
                500,
                json={"message": "Upstream service temporarily unavailable"},
            )

    monkeypatch.setattr(teacher_service.httpx, "AsyncClient", FakeErrorProviderClient)

    # 1. Config reports credits_exhausted when upstream signals insufficient credits
    cfg = client.get("/api/teacher/avatar/config", headers=headers_a)
    assert cfg.status_code == 200
    assert cfg.json()["credits_exhausted"] is True
    assert cfg.json()["fallback_mode"] == "classroom_voice"

    # 2. LiveAvatar session creation with insufficient credits returns 402 + structured fallback
    sess_credits = client.post(
        "/api/teacher/avatar/session",
        headers=headers_a,
        json={"avatar_id": "e0e84faea390465896db75a83be45085"},
    )
    assert sess_credits.status_code == 402
    body_credits = sess_credits.json()
    assert body_credits["fallback_mode"] == "classroom_voice"
    assert body_credits["fallback_reason"] == "insufficient_credits"

    # 3. Authentication failure returns 502 + auth_failed fallback without leaking keys
    scenario["mode"] = "auth"
    sess_auth = client.post(
        "/api/teacher/avatar/session",
        headers=headers_a,
        json={"avatar_id": "e0e84faea390465896db75a83be45085"},
    )
    assert sess_auth.status_code == 502
    assert sess_auth.json()["fallback_mode"] == "classroom_voice"
    assert sess_auth.json()["fallback_reason"] == "auth_failed"

    # 4. Generic session creation failure returns 502 + session_failed fallback
    scenario["mode"] = "upstream"
    sess_fail = client.post(
        "/api/teacher/avatar/session",
        headers=headers_a,
        json={"avatar_id": "e0e84faea390465896db75a83be45085"},
    )
    assert sess_fail.status_code == 502
    assert sess_fail.json()["fallback_mode"] == "classroom_voice"
    assert sess_fail.json()["fallback_reason"] == "session_failed"

    # 5. Gemini lesson generation & Q&A still succeed while avatar credits are exhausted
    async def fake_gemini_json(*, system_prompt, user_prompt, temperature=0.45, max_tokens=4096):
        if "Student's Live Question" in user_prompt:
            return {
                "answer": "Classroom Voice + Board mode answers every question using Gemini.",
                "diagram_note": "Gemini -> Browser TTS -> Interactive Board",
                "resume_line": "Back to our segment.",
            }
        return {
            "title": "Operating Systems Scheduling",
            "overview": "Understand CPU scheduling.",
            "key_terms": ["Scheduler"],
            "segments": [
                {
                    "index": 0,
                    "title": "FIFO & Round Robin",
                    "spoken_script": "CPU scheduling decides which ready process runs next.",
                    "subtitles": "Scheduling picks the next process.",
                    "diagram_title": "Ready Queue",
                    "diagram_steps": ["Ready", "Running"],
                    "worked_example": "Quantum = 10ms",
                    "key_notes": ["Prevents starvation"],
                }
            ],
        }

    monkeypatch.setattr(teacher_service, "_call_gemini_json", fake_gemini_json)
    lesson_res = client.post(
        "/api/teacher/lessons",
        headers=headers_a,
        json={"topic": "CPU Scheduling"},
    )
    assert lesson_res.status_code == 201
    sid = lesson_res.json()["id"]

    # HeyGen v3 render-video insufficient credits does not affect lesson or session Q&A
    scenario["mode"] = "credits"
    render_res = client.post(f"/api/teacher/lessons/{sid}/render-video", headers=headers_a)
    assert render_res.status_code == 402
    assert render_res.json()["fallback_mode"] == "classroom_voice"
    assert render_res.json()["fallback_reason"] == "insufficient_credits"

    ask_res = client.post(
        f"/api/teacher/lessons/{sid}/ask",
        headers=headers_a,
        json={"question": "Does Classroom mode still work?", "current_segment_index": 0},
    )
    assert ask_res.status_code == 200
    assert "gemini" in ask_res.json()["entry"]["answer"].lower()

    assert heygen_secret not in caplog.text
    assert liveavatar_secret not in caplog.text


def test_marathi_lesson_with_definition_and_formula_fields(teacher_env, monkeypatch):
    client: TestClient = teacher_env["client"]
    headers_a = {"Authorization": "Bearer teacher-user-a"}

    async def fake_gemini_json(*, system_prompt, user_prompt, temperature=0.45, max_tokens=4096):
        assert "Marathi" in system_prompt
        return {
            "title": "गतीचे नियम (Laws of Motion)",
            "overview": "न्यूटनचे गतीचे नियम सोप्या मराठीत समजून घेऊया.",
            "key_terms": ["बल", "जडत्व"],
            "segments": [
                {
                    "index": 0,
                    "title": "न्यूटनचा दुसरा नियम",
                    "definition": "वस्तूच्या संवेग बदलाचा दर लावलेल्या बाह्य बलाच्या समप्रमाणात असतो।",
                    "formula": "F = m × a",
                    "spoken_script": "नमस्कार विद्यार्थ्यांनी, आज आपण न्यूटनचा दुसरा नियम पाहूया। बल हे वस्तुमान आणि त्वरणाचा गुणाकार असते।",
                    "subtitles": "F = m × a हे बलाचे सूत्र आहे।",
                    "diagram_title": "बल आणि त्वरण संबंध",
                    "diagram_steps": ["बल (F)", "वस्तुमान (m)", "त्वरण (a)"],
                    "diagram_code": "force = mass * acceleration",
                    "worked_example": "जर m = 5 kg आणि a = 2 m/s² असेल तर F = 10 N.",
                    "key_notes": ["बल न्यूटन (N) मध्ये मोजतात"],
                }
            ],
        }

    monkeypatch.setattr(teacher_service, "_call_gemini_json", fake_gemini_json)
    res = client.post(
        "/api/teacher/lessons",
        headers=headers_a,
        json={"topic": "Newton Laws of Motion", "language": "mr", "duration": "short"},
    )
    assert res.status_code == 201
    body = res.json()
    assert body["language"] == "mr"
    seg = body["segments"][0]
    assert seg["formula"] == "F = m × a"
    assert "संवेग" in seg["definition"]


def test_liveavatar_gender_and_voice_matching_resolved_per_avatar(teacher_env, monkeypatch):
    client: TestClient = teacher_env["client"]
    headers_a = {"Authorization": "Bearer teacher-user-a"}
    teacher_service._AVATAR_VOICE_CACHE.clear()
    teacher_service._VOICE_META_CACHE.clear()
    monkeypatch.setenv("LIVEAVATAR_API_KEY", "la_test_gender_key")
    monkeypatch.setenv("HEYGEN_API_KEY", "")

    captured_tokens = []

    class FakeVoiceCatalogClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url, headers=None):
            if "/v1/avatars/public" in url:
                return httpx.Response(
                    200,
                    json={
                        "data": {
                            "results": [
                                {
                                    "id": "av_ann_1",
                                    "name": "Ann Therapist",
                                    "preview_url": "https://cdn.example/ann.webp",
                                    "default_voice": {"id": "v_ann_f", "name": "Ann"},
                                },
                                {
                                    "id": "av_shawn_1",
                                    "name": "Shawn Therapist",
                                    "preview_url": "https://cdn.example/shawn.webp",
                                    "default_voice": {"id": "v_shawn_m", "name": "Shawn"},
                                },
                            ]
                        }
                    },
                )
            if "/v1/voices/v_ann_f" in url:
                return httpx.Response(200, json={"data": {"id": "v_ann_f", "name": "Ann", "gender": "female", "language": "en"}})
            if "/v1/voices/v_shawn_m" in url:
                return httpx.Response(200, json={"data": {"id": "v_shawn_m", "name": "Shawn", "gender": "male", "language": "en"}})
            raise AssertionError(f"Unexpected GET {url}")

        async def request(self, method, url, headers=None, json=None):
            if "/v1/sessions/token" in url:
                captured_tokens.append(json)
                return httpx.Response(200, json={"data": {"session_id": "la_s", "session_token": "tok"}})
            if "/v1/sessions/start" in url:
                return httpx.Response(200, json={"data": {"session_id": "la_s", "livekit_url": "wss://lk", "livekit_client_token": "lkt"}})
            raise AssertionError(f"Unexpected {method} {url}")

    monkeypatch.setattr(teacher_service.httpx, "AsyncClient", FakeVoiceCatalogClient)

    cfg = client.get("/api/teacher/avatar/config", headers=headers_a)
    assert cfg.status_code == 200
    avs = cfg.json()["avatars"]
    assert avs[0]["name"] == "Ann Therapist"
    assert avs[0]["gender"] == "female"
    assert avs[0]["default_voice"] == "v_ann_f"
    assert avs[1]["name"] == "Shawn Therapist"
    assert avs[1]["gender"] == "male"
    assert avs[1]["default_voice"] == "v_shawn_m"

    # Even if caller omits voice_id or swaps, session resolves avatar's canonical matched voice
    res_ann = client.post("/api/teacher/avatar/session", headers=headers_a, json={"avatar_id": "av_ann_1"})
    assert res_ann.status_code == 200
    assert captured_tokens[0]["avatar_persona"]["voice_id"] == "v_ann_f"

    res_shawn = client.post("/api/teacher/avatar/session", headers=headers_a, json={"avatar_id": "av_shawn_1", "voice_id": "v_ann_f"})
    assert res_shawn.status_code == 200
    assert captured_tokens[1]["avatar_persona"]["voice_id"] == "v_shawn_m"
