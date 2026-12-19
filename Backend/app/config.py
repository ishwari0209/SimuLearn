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


def get_settings() -> Settings:
    """Return fresh settings snapshot (useful when tests override env vars)."""
    return Settings(
        firebase_credentials_path=os.getenv("FIREBASE_CREDENTIALS_PATH", "").strip(),
        firebase_project_id=os.getenv("FIREBASE_PROJECT_ID", "").strip(),
        allow_demo_auth=os.getenv("ALLOW_DEMO_AUTH", "true").lower() in ("1", "true", "yes"),
        demo_auth_secret=os.getenv("DEMO_AUTH_SECRET", "simulearn-local-dev-secret"),
        gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip(),
        gemini_model=os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip(),
        openai_api_key=os.getenv("OPENAI_API_KEY", "").strip(),
        openai_model=os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip(),
        mongodb_uri=os.getenv("MONGODB_URI", DEFAULT_MONGODB_URI).strip() or DEFAULT_MONGODB_URI,
        mongodb_db_name=os.getenv("MONGODB_DB_NAME", DEFAULT_MONGODB_DB_NAME).strip() or DEFAULT_MONGODB_DB_NAME,
        cors_origins=tuple(
            origin.strip()
            for origin in os.getenv(
                "CORS_ORIGINS",
                "http://localhost:5173,http://127.0.0.1:5173",
            ).split(",")
            if origin.strip()
        ),
    )
