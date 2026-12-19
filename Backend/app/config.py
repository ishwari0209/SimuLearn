"""Application settings loaded from environment variables."""

import os
from dataclasses import dataclass
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

DEFAULT_MONGODB_URI = "mongodb://localhost:27017"
DEFAULT_MONGODB_DB_NAME = "simulearn"


@dataclass(frozen=True)
class Settings:
    firebase_credentials_path: str
    firebase_project_id: str
    allow_demo_auth: bool
    demo_auth_secret: str
    gemini_api_key: str
    gemini_model: str
    openai_api_key: str
    openai_model: str
    mongodb_uri: str
    mongodb_db_name: str
    cors_origins: tuple[str, ...]
    resend_api_key: str = ""
    resend_from_email: str = ""
    resend_from_name: str = "SimuLearn"
    otp_hash_secret: str = ""
    scrimba_api_key: str = ""
    scrimba_base_url: str = "https://scrimba.com/api/v1"
    heygen_api_key: str = ""
    heygen_base_url: str = "https://api.heygen.com"
    liveavatar_api_key: str = ""
    liveavatar_base_url: str = "https://api.liveavatar.com"


def _clean_env(name: str, default: str = "") -> str:
    val = os.getenv(name, default).strip()
    if len(val) >= 2 and val[0] == val[-1] and val[0] in ('"', "'"):
        val = val[1:-1].strip()
    return val


def get_settings() -> Settings:
    """Return fresh settings snapshot (useful when tests override env vars)."""
    demo_secret = _clean_env("DEMO_AUTH_SECRET", "simulearn-local-dev-secret") or "simulearn-local-dev-secret"
    return Settings(
        firebase_credentials_path=_clean_env("FIREBASE_CREDENTIALS_PATH"),
        firebase_project_id=_clean_env("FIREBASE_PROJECT_ID"),
        allow_demo_auth=_clean_env("ALLOW_DEMO_AUTH", "false").lower() in ("1", "true", "yes"),
        demo_auth_secret=demo_secret,
        gemini_api_key=_clean_env("GEMINI_API_KEY"),
        gemini_model=_clean_env("GEMINI_MODEL", "gemini-3.5-flash-lite") or "gemini-3.5-flash-lite",
        openai_api_key=_clean_env("OPENAI_API_KEY"),
        openai_model=_clean_env("OPENAI_MODEL", "gpt-4o-mini") or "gpt-4o-mini",
        mongodb_uri=_clean_env("MONGODB_URI", DEFAULT_MONGODB_URI) or DEFAULT_MONGODB_URI,
        mongodb_db_name=_clean_env("MONGODB_DB_NAME", DEFAULT_MONGODB_DB_NAME) or DEFAULT_MONGODB_DB_NAME,
        cors_origins=tuple(
            origin.strip()
            for origin in _clean_env(
                "CORS_ORIGINS",
                "http://localhost:5173,http://127.0.0.1:5173",
            ).split(",")
            if origin.strip()
        ),
        resend_api_key=_clean_env("RESEND_API_KEY"),
        resend_from_email=_clean_env("RESEND_FROM_EMAIL"),
        resend_from_name=_clean_env("RESEND_FROM_NAME", "SimuLearn") or "SimuLearn",
        otp_hash_secret=_clean_env("OTP_HASH_SECRET") or demo_secret,
        scrimba_api_key=_clean_env("SCRIMBA_API_KEY"),
        scrimba_base_url=(_clean_env("SCRIMBA_BASE_URL", "https://scrimba.com/api/v1") or "https://scrimba.com/api/v1").rstrip("/"),
        heygen_api_key=_clean_env("HEYGEN_API_KEY"),
        heygen_base_url=(_clean_env("HEYGEN_BASE_URL", "https://api.heygen.com") or "https://api.heygen.com").rstrip("/"),
        liveavatar_api_key=_clean_env("LIVEAVATAR_API_KEY"),
        liveavatar_base_url=(_clean_env("LIVEAVATAR_BASE_URL", "https://api.liveavatar.com") or "https://api.liveavatar.com").rstrip("/"),
    )
