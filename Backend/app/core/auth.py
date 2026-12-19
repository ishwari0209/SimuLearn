"""Core authentication adapter bridging host Firebase/local auth to study-plan."""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from typing import Optional

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials

from app.auth import get_current_user as _host_get_current_user
from app.auth import security_scheme
from app.core.config import get_settings


@dataclass(frozen=True)
class CurrentUser:
    id: str
    email: str = ""
    name: str = "Student"
    provider: str = "password"


_override_user: Optional[CurrentUser] = None


def _set_current_user(user: Optional[CurrentUser]) -> None:
    """Test hook allowing integration tests to override the active user."""
    global _override_user
    _override_user = user


def _dev_user(token: str = "dev-user") -> CurrentUser:
    """Derive a stable, deterministic user identity for dev-bypass mode."""
    digest = hashlib.sha256((token or "dev-user").encode("utf-8")).hexdigest()[:12]
    return CurrentUser(
        id=f"dev-{digest}",
        email=f"dev-{digest}@simulearn.local",
        name="Dev Student",
        provider="dev-bypass",
    )


def get_current_user(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(security_scheme),
) -> CurrentUser:
    """Resolve authenticated user via SimuLearn host auth (or dev bypass if enabled)."""
    if _override_user is not None:
        return _override_user

    settings = get_settings()
    if settings.auth_dev_bypass and (creds is None or not creds.credentials.startswith("local.")):
        token = creds.credentials if creds else "dev-user"
        return _dev_user(token)

    auth_user = _host_get_current_user(creds)
    return CurrentUser(
        id=auth_user.uid,
        email=auth_user.email,
        name=auth_user.name,
        provider=auth_user.provider,
    )
