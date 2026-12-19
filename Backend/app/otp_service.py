"""Secure 6-digit email OTP generation, HMAC-SHA256 hashing, MongoDB persistence, and Resend API delivery."""

from __future__ import annotations

import hashlib
import hmac
import html
import logging
import secrets
import time
from datetime import datetime, timezone

import httpx
from fastapi import HTTPException, status
from pymongo.database import Database

from .config import get_settings

logger = logging.getLogger(__name__)

OTP_LENGTH = 6
OTP_TTL_SECONDS = 300  # 5 minutes
OTP_RESEND_COOLDOWN_SECONDS = 60  # 1 minute
OTP_MAX_ATTEMPTS = 5
RESEND_API_URL = "https://api.resend.com/emails"


def _iso_from_ts(ts: float) -> str:
    return datetime.fromtimestamp(ts, tz=timezone.utc).isoformat()


def _format_from_address(from_email: str, from_name: str) -> str:
    cleaned = from_email.strip()
    if "<" in cleaned and ">" in cleaned:
        return cleaned
    return f"{from_name} <{cleaned}>"


def generate_otp_code() -> str:
    """Generate a cryptographically random 6-digit numeric OTP."""
    return f"{secrets.randbelow(10 ** OTP_LENGTH):0{OTP_LENGTH}d}"


def hash_otp(otp: str, uid: str, salt: str) -> str:
    """Compute a keyed HMAC-SHA256 digest of the OTP bound to user UID and per-OTP salt."""
    secret = get_settings().otp_hash_secret
    message = f"{uid}:{salt}:{otp}".encode("utf-8")
    return hmac.new(secret.encode("utf-8"), message, hashlib.sha256).hexdigest()


def verify_otp_digest(otp: str, uid: str, salt: str, expected_hash: str) -> bool:
    """Verify a candidate OTP in constant time without storing plaintext OTPs."""
    candidate = hash_otp(otp, uid, salt)
    return hmac.compare_digest(candidate, expected_hash)


def _build_otp_email_html(recipient_name: str, otp: str) -> str:
    safe_name = html.escape(recipient_name)
    safe_otp = html.escape(otp)
    return f"""\
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>Verify your SimuLearn email</title>
  </head>
  <body style="margin:0;padding:32px 16px;background-color:#f0fdfa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:18px;overflow:hidden;box-shadow:0 4px 16px rgba(15,118,110,0.06);">
      <tr>
        <td style="background:linear-gradient(135deg,#0f766e 0%,#115e59 100%);padding:24px 32px;">
          <p style="margin:0;font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#99f6e4;">SimuLearn AI Learning</p>
          <h1 style="margin:6px 0 0 0;font-size:22px;font-weight:700;color:#ffffff;">Confirm your email address</h1>
        </td>
      </tr>
      <tr>
        <td style="padding:30px 32px;">
          <p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;color:#334155;">
            Hi <strong>{safe_name}</strong>,
          </p>
          <p style="margin:0 0 22px 0;font-size:14px;line-height:1.6;color:#475569;">
            Use the 6-digit verification code below to verify your email address and activate your SimuLearn student account:
          </p>
          <div style="margin:0 0 24px 0;padding:20px;border-radius:14px;background-color:#f0fdfa;border:1px solid #99f6e4;text-align:center;">
            <span style="display:inline-block;font-size:34px;font-weight:800;letter-spacing:0.35em;color:#0f766e;font-family:'Courier New',Courier,monospace;">{safe_otp}</span>
          </div>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 20px 0;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">
            <tr>
              <td style="padding:12px 16px;font-size:13px;line-height:1.5;color:#475569;">
                <strong style="color:#0f766e;">Valid for 5 minutes</strong> &bull; Maximum 5 verification attempts.
              </td>
            </tr>
          </table>
          <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;">
            If you did not create a SimuLearn account, no further action is required and you can safely ignore this email.
          </p>
        </td>
      </tr>
      <tr>
        <td style="padding:16px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#94a3b8;text-align:center;">
          &copy; SimuLearn &bull; Personalized AI Study Workspace
        </td>
      </tr>
    </table>
  </body>
</html>
"""


def send_otp_email(to_email: str, full_name: str, otp: str) -> str | None:
    """Send a 6-digit verification OTP to the student's email via the Resend API."""
    settings = get_settings()
    if not settings.resend_api_key or not settings.resend_from_email:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Email delivery service is not configured on the server. Please set RESEND_API_KEY and RESEND_FROM_EMAIL.",
        )

    recipient_name = (full_name or "Student").strip() or "Student"
    from_address = _format_from_address(settings.resend_from_email, settings.resend_from_name)

    plain_body = (
        f"Hi {recipient_name},\n\n"
        f"Your SimuLearn email verification code is: {otp}\n\n"
        f"This 6-digit code expires in 5 minutes and allows up to 5 attempts.\n"
        f"If you did not create a SimuLearn account, you can safely ignore this email.\n\n"
        f"— SimuLearn"
    )
    html_body = _build_otp_email_html(recipient_name, otp)

    payload = {
        "from": from_address,
        "to": [to_email],
        "subject": "Verify your SimuLearn email address",
        "html": html_body,
        "text": plain_body,
    }
    headers = {
        "Authorization": f"Bearer {settings.resend_api_key}",
        "Content-Type": "application/json",
    }

    try:
        response = httpx.post(RESEND_API_URL, json=payload, headers=headers, timeout=15.0)
    except httpx.TimeoutException as exc:
        logger.error("Resend email request timed out (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Email delivery request timed out. Please try again.",
        ) from exc
    except httpx.RequestError as exc:
        logger.error("Resend email network error (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to reach the email delivery service. Please try again shortly.",
        ) from exc

    if response.status_code >= 400:
        err_name = "resend_error"
        err_message = ""
        try:
            err_body = response.json()
            if isinstance(err_body, dict):
                err_name = str(err_body.get("name") or err_body.get("error") or err_name)
                err_message = str(err_body.get("message") or "")
        except Exception:
            pass
        logger.error("Resend API rejected email send (status=%s, type=%s)", response.status_code, err_name)
        if response.status_code == 401 or err_name in ("invalid_api_key", "missing_api_key"):
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Email delivery authentication failed on the server. Please verify RESEND_API_KEY.",
            )
        if response.status_code == 403:
            lower_msg = err_message.lower()
            if "only send testing emails" in lower_msg or "verify a domain" in lower_msg:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="Resend testing mode can only send emails to your Resend account owner address. Verify a domain at resend.com/domains and set RESEND_FROM_EMAIL to send to any student email.",
                )
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Email sender is not authorized in Resend. Verify your sending domain and RESEND_FROM_EMAIL.",
            )
        if response.status_code == 429:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Email delivery rate limit reached. Please try again in a moment.",
            )
        if response.status_code in (400, 422):
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=err_message or "Email delivery request was rejected by Resend. Please verify recipient and sender address.",
            )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to deliver verification email via Resend. Please try again.",
        )

    try:
        data = response.json()
        if isinstance(data, dict):
            return data.get("id")
    except Exception:
        pass
    return None


def issue_email_otp(
    db: Database,
    uid: str,
    email: str,
    full_name: str,
    *,
    now_ts: float | None = None,
) -> dict:
    """Create and email a fresh 6-digit OTP via Resend, enforcing the 60-second resend cooldown."""
    current_ts = now_ts if now_ts is not None else time.time()
    existing = db.email_otps.find_one({"uid": uid})
    if existing:
        elapsed = current_ts - float(existing.get("last_sent_ts", 0))
        if elapsed < OTP_RESEND_COOLDOWN_SECONDS:
            retry_after = max(1, int(OTP_RESEND_COOLDOWN_SECONDS - elapsed + 0.999))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Please wait {retry_after} seconds before requesting another OTP.",
                headers={"Retry-After": str(retry_after)},
            )

    otp = generate_otp_code()
    salt = secrets.token_hex(16)
    otp_hash = hash_otp(otp, uid, salt)

    send_otp_email(to_email=email, full_name=full_name, otp=otp)

    expires_ts = current_ts + OTP_TTL_SECONDS
    doc = {
        "uid": uid,
        "email": email.strip().lower(),
        "otp_hash": otp_hash,
        "otp_salt": salt,
        "attempts": 0,
        "max_attempts": OTP_MAX_ATTEMPTS,
        "last_sent_ts": current_ts,
        "last_sent_at": _iso_from_ts(current_ts),
        "expires_at_ts": expires_ts,
        "expires_at": _iso_from_ts(expires_ts),
        "created_at": existing.get("created_at") if existing else _iso_from_ts(current_ts),
    }
    db.email_otps.replace_one({"uid": uid}, doc, upsert=True)
    return {
        "expires_in_seconds": OTP_TTL_SECONDS,
        "cooldown_seconds": OTP_RESEND_COOLDOWN_SECONDS,
    }


def verify_email_otp(
    db: Database,
    uid: str,
    otp: str,
    *,
    delete_on_success: bool = True,
    now_ts: float | None = None,
) -> str:
    """Verify a submitted 6-digit OTP against the hashed MongoDB record and return its hash."""
    current_ts = now_ts if now_ts is not None else time.time()
    doc = db.email_otps.find_one({"uid": uid})
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No active verification code found. Please request a new OTP.",
        )

    if current_ts > float(doc.get("expires_at_ts", 0)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification code has expired. Please request a new OTP.",
        )

    attempts = int(doc.get("attempts", 0))
    if attempts >= OTP_MAX_ATTEMPTS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Maximum verification attempts (5) reached. Please request a new OTP.",
        )

    cleaned_otp = otp.strip()
    if not verify_otp_digest(cleaned_otp, uid, doc["otp_salt"], doc["otp_hash"]):
        new_attempts = attempts + 1
        db.email_otps.update_one({"uid": uid}, {"$set": {"attempts": new_attempts}})
        remaining = max(0, OTP_MAX_ATTEMPTS - new_attempts)
        if remaining == 0:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Incorrect OTP. Maximum attempts (5) reached. Please request a new OTP.",
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid verification code. {remaining} attempt(s) remaining.",
        )

    if delete_on_success:
        db.email_otps.delete_one({"uid": uid, "otp_hash": doc["otp_hash"]})
    return doc["otp_hash"]


def consume_email_otp(db: Database, uid: str, otp_hash: str) -> bool:
    """Atomically consume a verified OTP so it can never be reused."""
    res = db.email_otps.delete_one({"uid": uid, "otp_hash": otp_hash})
    return res.deleted_count == 1


def get_email_otp_status(
    db: Database,
    uid: str,
    *,
    now_ts: float | None = None,
) -> dict:
    """Return current OTP expiry countdown, resend cooldown, and remaining attempts."""
    current_ts = now_ts if now_ts is not None else time.time()
    doc = db.email_otps.find_one({"uid": uid})
    if not doc:
        return {
            "has_active_otp": False,
            "cooldown_remaining": 0,
            "expires_in_remaining": 0,
            "attempts_remaining": OTP_MAX_ATTEMPTS,
        }

    expires_remaining = max(0, int(float(doc.get("expires_at_ts", 0)) - current_ts))
    cooldown_remaining = max(
        0,
        int(OTP_RESEND_COOLDOWN_SECONDS - (current_ts - float(doc.get("last_sent_ts", 0))) + 0.999),
    )
    attempts_remaining = max(0, OTP_MAX_ATTEMPTS - int(doc.get("attempts", 0)))
    return {
        "has_active_otp": expires_remaining > 0 and attempts_remaining > 0,
        "cooldown_remaining": cooldown_remaining,
        "expires_in_remaining": expires_remaining,
        "attempts_remaining": attempts_remaining,
    }
