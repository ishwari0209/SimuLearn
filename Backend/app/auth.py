"""Authentication helpers: Firebase Admin SDK verification + local dev HMAC fallback."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from dataclasses import dataclass
from typing import Optional

import firebase_admin
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from firebase_admin import auth as firebase_auth
from firebase_admin import credentials

from .config import get_settings

security_scheme = HTTPBearer(auto_error=False)
_firebase_initialized = False
_firebase_available = False


@dataclass(frozen=True)
class AuthenticatedUser:
    uid: str
    email: str
    name: str
    provider: str
    picture: str = ""
    auth_mode: str = "firebase"


def init_firebase() -> bool:
    """Initialize Firebase Admin SDK once if credentials or project ID are configured."""
    global _firebase_initialized, _firebase_available
    if _firebase_initialized:
        return _firebase_available

    settings = get_settings()
    _firebase_initialized = True

    try:
        if firebase_admin._apps:
            _firebase_available = True
            return True

        if settings.firebase_credentials_path and os.path.isfile(settings.firebase_credentials_path):
            cred = credentials.Certificate(settings.firebase_credentials_path)
            firebase_admin.initialize_app(cred)
            _firebase_available = True
            return True

        if settings.firebase_project_id:
            firebase_admin.initialize_app(options={"projectId": settings.firebase_project_id})
            _firebase_available = True
            return True
    except Exception:
        _firebase_available = False
        return False

    _firebase_available = False
    return False


def is_firebase_configured() -> bool:
    """Return True if Firebase Admin SDK is initialized and ready."""
    return init_firebase()


def hash_password(password: str, salt: Optional[str] = None) -> str:
    """Hash a password using PBKDF2-HMAC-SHA256."""
    actual_salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), actual_salt.encode("utf-8"), 100_000)
    return f"{actual_salt}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a stored PBKDF2 hash."""
    if "$" not in stored_hash:
        return False
    salt, expected = stored_hash.split("$", 1)
    candidate = hash_password(password, salt=salt).split("$", 1)[1]
    return hmac.compare_digest(candidate, expected)


def create_local_token(uid: str, email: str, name: str, provider: str = "password", ttl_seconds: int = 86400 * 7) -> str:
    """Create a signed HMAC token for local development when Firebase keys are not configured."""
    settings = get_settings()
    payload = {
        "uid": uid,
        "email": email,
        "name": name,
        "provider": provider,
        "exp": int(time.time()) + ttl_seconds,
    }
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    b64_payload = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(settings.demo_auth_secret.encode("utf-8"), b64_payload.encode("ascii"), hashlib.sha256).hexdigest()
    return f"local.{b64_payload}.{sig}"


def verify_local_token(token: str) -> AuthenticatedUser:
    """Validate and decode a signed local development token."""
    settings = get_settings()
    parts = token.split(".")
    if len(parts) != 3 or parts[0] != "local":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid authentication token.")

    _, b64_payload, sig = parts
    expected_sig = hmac.new(
        settings.demo_auth_secret.encode("utf-8"), b64_payload.encode("ascii"), hashlib.sha256
    ).hexdigest()
    if not hmac.compare_digest(sig, expected_sig):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token signature mismatch.")

    padding = "=" * (-len(b64_payload) % 4)
    try:
        payload = json.loads(base64.urlsafe_b64decode(b64_payload + padding).decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Malformed token payload.") from exc

    if int(payload.get("exp", 0)) < int(time.time()):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired. Please log in again.")

    return AuthenticatedUser(
        uid=str(payload["uid"]),
        email=str(payload["email"]),
        name=str(payload.get("name", "Student")),
        provider=str(payload.get("provider", "password")),
        auth_mode="local-dev",
    )


def get_current_user(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(security_scheme),
) -> AuthenticatedUser:
    """FastAPI dependency that verifies either Firebase ID tokens or local dev tokens."""
    if creds is None or not creds.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided.",
        )

    token = creds.credentials.strip()
    settings = get_settings()

    if token.startswith("local."):
        if not settings.allow_demo_auth:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Local development authentication is disabled.",
            )
        return verify_local_token(token)

    if not is_firebase_configured():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Firebase Admin SDK is not configured on the server.",
        )

    try:
        decoded = firebase_auth.verify_id_token(token)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid or expired Firebase ID token: {exc}",
        ) from exc

    firebase_meta = decoded.get("firebase", {})
    sign_in_provider = firebase_meta.get("sign_in_provider", "password")
    provider = "google" if "google" in sign_in_provider else "password"

    return AuthenticatedUser(
        uid=decoded["uid"],
        email=decoded.get("email", ""),
        name=decoded.get("name") or decoded.get("email", "Student").split("@")[0],
        provider=provider,
        picture=decoded.get("picture", ""),
        auth_mode="firebase",
    )
