"""Core settings extending host SimuLearn configuration with study-plan settings."""

from __future__ import annotations

import os
from dataclasses import dataclass

from app.config import get_settings as _get_host_settings


@dataclass(frozen=True)
class CoreSettings:
    firebase_credentials_path: str
    firebase_project_id: str
    allow_demo_auth: bool
    demo_auth_secret: str
    gemini_api_key: str
    openai_api_key: str
    openai_model: str
    mongodb_uri: str
    mongodb_db_name: str
    cors_origins: tuple[str, ...]
    # Study Plan specific
    studyplan_mock_ai: bool
    google_api_key: str
    gemini_model: str
    studyplan_max_upload_mb: int
    studyplan_ai_rate_limit: str
    auth_dev_bypass: bool


def get_settings() -> CoreSettings:
    host = _get_host_settings()
    google_key = os.getenv("GOOGLE_API_KEY", "").strip() or host.gemini_api_key
    sp_gemini_model = os.getenv("STUDYPLAN_GEMINI_MODEL", "").strip() or (
        host.gemini_model or "gemini-3.5-flash-lite"
    )

    return CoreSettings(
        firebase_credentials_path=host.firebase_credentials_path,
        firebase_project_id=host.firebase_project_id,
        allow_demo_auth=host.allow_demo_auth,
        demo_auth_secret=host.demo_auth_secret,
        gemini_api_key=host.gemini_api_key,
        openai_api_key=host.openai_api_key,
        openai_model=host.openai_model,
        mongodb_uri=host.mongodb_uri,
        mongodb_db_name=host.mongodb_db_name,
        cors_origins=host.cors_origins,
        studyplan_mock_ai=os.getenv("STUDYPLAN_MOCK_AI", "true").lower() in ("1", "true", "yes"),
        google_api_key=google_key,
        gemini_model=sp_gemini_model,
        studyplan_max_upload_mb=int(os.getenv("STUDYPLAN_MAX_UPLOAD_MB", "20")),
        studyplan_ai_rate_limit=os.getenv("STUDYPLAN_AI_RATE_LIMIT", "10/minute").strip(),
        auth_dev_bypass=os.getenv("AUTH_DEV_BYPASS", "false").lower() in ("1", "true", "yes"),
    )
