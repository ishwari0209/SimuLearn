"""Authentication helpers: Firebase Admin SDK verification + local dev HMAC fallback."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import secrets
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

import firebase_admin
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from firebase_admin import auth as firebase_auth
from firebase_admin import credentials
from google.auth.exceptions import DefaultCredentialsError

from .config import BASE_DIR, get_settings

logger = logging.getLogger(__name__)

security_scheme = HTTPBearer(auto_error=False)
_firebase_initialized = False
_firebase_available = False
_firebase_credentials_loaded = False


@dataclass(frozen=True)
class AuthenticatedUser:
    uid: str
    email: str
    name: str
    provider: str
    picture: str = ""
    auth_mode: str = "firebase"
    email_verified: Optional[bool] = None


def resolve_credentials_path(raw_path: str) -> Optional[Path]:
    """Resolve FIREBASE_CREDENTIALS_PATH relative to Backend/ when not absolute."""
    cleaned = (raw_path or "").strip()
    if not cleaned:
        return None
    candidate = Path(cleaned)
    return candidate if candidate.is_absolute() else (BASE_DIR / candidate).resolve()


def reset_firebase_state() -> None:
    """Reset cached initialization flags (intended for tests)."""
    global _firebase_initialized, _firebase_available, _firebase_credentials_loaded
    _firebase_initialized = False
    _firebase_available = False
    _firebase_credentials_loaded = False


def init_firebase() -> bool:
    """Initialize Firebase Admin SDK safely once if credentials or project ID are configured."""
    global _firebase_initialized, _firebase_available, _firebase_credentials_loaded
    if _firebase_initialized:
        return _firebase_available

    settings = get_settings()
    _firebase_initialized = True

    try:
        if firebase_admin._apps:
            app = firebase_admin.get_app()
            _firebase_available = True
            _firebase_credentials_loaded = isinstance(app.credential, credentials.Certificate)
            return True

        cred_path = resolve_credentials_path(settings.firebase_credentials_path)
        options = {"projectId": settings.firebase_project_id} if settings.firebase_project_id else None

        if cred_path is not None:
            if not cred_path.is_file():
                logger.error("Configured FIREBASE_CREDENTIALS_PATH file not found at %s", cred_path)
                _firebase_available = False
                _firebase_credentials_loaded = False
                return False

            cred = credentials.Certificate(str(cred_path))
            firebase_admin.initialize_app(cred, options=options)
            _firebase_available = True
            _firebase_credentials_loaded = True
            return True

        if settings.firebase_project_id:
            firebase_admin.initialize_app(options={"projectId": settings.firebase_project_id})
            _firebase_available = True
            _firebase_credentials_loaded = False
            return True
    except Exception as exc:
        logger.warning("Firebase Admin SDK initialization failed (%s): %s", type(exc).__name__, exc)
        _firebase_available = False
        _firebase_credentials_loaded = False
        return False

    _firebase_available = False
    _firebase_credentials_loaded = False
    return False


def is_firebase_configured() -> bool:
    """Return True if Firebase Admin SDK is initialized and ready."""
    return init_firebase()


def is_firebase_credentials_loaded() -> bool:
    """Return True if Firebase Admin SDK initialized using a service-account certificate file."""
    init_firebase()
    return _firebase_credentials_loaded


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
        email_verified=True,
    )


def verify_firebase_token(token: str) -> AuthenticatedUser:
    """Verify a Firebase ID token using Firebase Admin SDK and return AuthenticatedUser."""
    if not is_firebase_configured():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Firebase Admin SDK is not configured on the server.",
        )

    try:
        decoded = firebase_auth.verify_id_token(token)
    except firebase_auth.ExpiredIdTokenError as exc:
        logger.warning("Firebase ID token expired: %s", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Firebase ID token has expired. Please sign in again.",
        ) from exc
    except firebase_auth.RevokedIdTokenError as exc:
        logger.warning("Firebase ID token revoked: %s", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Firebase ID token has been revoked.",
        ) from exc
    except firebase_auth.InvalidIdTokenError as exc:
        logger.warning("Invalid Firebase ID token (%s): %s", type(exc).__name__, exc)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Firebase ID token.",
        ) from exc
    except firebase_auth.CertificateFetchError as exc:
        logger.error("Failed to fetch Firebase public certificates (%s): %s", type(exc).__name__, exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to verify Firebase token due to certificate fetch error.",
        ) from exc
    except DefaultCredentialsError as exc:
        logger.error("Firebase Admin credentials unavailable (%s): %s", type(exc).__name__, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Firebase Admin SDK credentials are not properly configured on the server.",
        ) from exc
    except Exception as exc:
        logger.error("Unexpected Firebase token verification error (%s): %s", type(exc).__name__, exc)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Firebase token verification failed.",
        ) from exc

    firebase_meta = decoded.get("firebase", {})
    sign_in_provider = firebase_meta.get("sign_in_provider", "password")
    provider = "google" if "google" in sign_in_provider else "password"

    return AuthenticatedUser(
        uid=decoded["uid"],
        email=decoded.get("email", ""),
        name=decoded.get("name") or decoded.get("email", "Student").split("@")[0] or "Student",
        provider=provider,
        picture=decoded.get("picture", ""),
        auth_mode="firebase",
        email_verified=decoded.get("email_verified"),
    )


def mark_firebase_email_verified(uid: str) -> None:
    """Mark a Firebase user's email_verified flag as True via Firebase Admin SDK."""
    if not is_firebase_configured():
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Firebase Admin SDK is not configured on the server.",
        )
    try:
        firebase_auth.update_user(uid, email_verified=True)
    except Exception as exc:
        logger.error("Failed to mark Firebase email verified (%s): %s", type(exc).__name__, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to update Firebase email verification status. Please try again.",
        ) from exc


def get_current_firebase_or_local_user(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(security_scheme),
) -> AuthenticatedUser:
    """Verify Firebase or local dev token without blocking unverified accounts (used by OTP routes)."""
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

    return verify_firebase_token(token)


def get_current_user(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(security_scheme),
) -> AuthenticatedUser:
    """FastAPI dependency that verifies token AND enforces verified-email status for protected routes."""
    auth_user = get_current_firebase_or_local_user(creds)

    if auth_user.auth_mode == "firebase":
        if auth_user.email_verified is False:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Email verification required. Please verify your email with the 6-digit OTP.",
                headers={"X-Auth-Code": "EMAIL_NOT_VERIFIED"},
            )

        from .database import get_database

        db = get_database()
        existing = db.users.find_one({"uid": auth_user.uid})
        if existing and auth_user.email_verified is not True:
            if existing.get("email_verified") is False or existing.get("account_status") == "pending_verification":
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Email verification required. Please verify your email with the 6-digit OTP.",
                    headers={"X-Auth-Code": "EMAIL_NOT_VERIFIED"},
                )

        if not existing and auth_user.email_verified is not True:
            pending = db.pending_signups.find_one({"uid": auth_user.uid})
            if pending:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Email verification required. Please verify your email with the 6-digit OTP.",
                    headers={"X-Auth-Code": "EMAIL_NOT_VERIFIED"},
                )

    return auth_user
