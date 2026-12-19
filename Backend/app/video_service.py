"""Scrimba Explainer API client for SimuLearn narrated educational video generation."""

from __future__ import annotations

import logging
import re
from typing import Any, Optional

import httpx
from fastapi import HTTPException, status

from .config import get_settings

logger = logging.getLogger(__name__)

_EMBED_SRC_RE = re.compile(r'src=["\'](https://[^"\']+)["\']', re.IGNORECASE)

_DIFFICULTY_GUIDANCE = {
    "beginner": (
        "Target audience: Beginner learners. Start from intuition and everyday analogies, "
        "define every key term clearly, avoid unnecessary jargon, and walk through one simple concrete example."
    ),
    "intermediate": (
        "Target audience: Intermediate university students. Connect core principles to practical mechanics, "
        "walk through step-by-step reasoning or code/diagrams, and highlight common pitfalls."
    ),
    "advanced": (
        "Target audience: Advanced learners. Dive straight into formal mechanics, edge cases, trade-offs, "
        "complexity/performance implications, and rigorous examples."
    ),
}

_DURATION_GUIDANCE = {
    "short": "Keep the explanation concise and focused (roughly 1 to 2 minutes, 3-4 crisp slides).",
    "medium": "Provide a balanced walkthrough with clear steps and examples (roughly 3 to 5 minutes).",
    "long": "Deliver a comprehensive, deep-dive lesson with multiple worked examples (roughly 6 to 8 minutes).",
}


def build_explainer_prompt(
    topic: str,
    difficulty: str = "beginner",
    duration: str = "medium",
    notes: Optional[str] = None,
) -> str:
    """Build a structured educational prompt for Scrimba Explainers within the 12,000-char limit."""
    diff_text = _DIFFICULTY_GUIDANCE.get(difficulty, _DIFFICULTY_GUIDANCE["beginner"])
    dur_text = _DURATION_GUIDANCE.get(duration, _DURATION_GUIDANCE["medium"])
    parts = [
        f"Create a clear, structured, narrated educational explainer lesson on: {topic.strip()}",
        diff_text,
        dur_text,
        "Include visual diagrams, step-by-step breakdowns, and a quick recap of key takeaways at the end.",
    ]
    if notes and notes.strip():
        parts.append(f"Additional learner focus notes: {notes.strip()}")
    return "\n\n".join(parts)[:11500]


def _require_scrimba_headers() -> tuple[str, dict[str, str]]:
    settings = get_settings()
    if not settings.scrimba_api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Scrimba video generation is not configured on the server. Please set SCRIMBA_API_KEY.",
        )
    headers = {
        "Authorization": f"Bearer {settings.scrimba_api_key}",
        "Content-Type": "application/json",
    }
    return settings.scrimba_base_url, headers


def _handle_scrimba_error(response: httpx.Response, action: str) -> None:
    err_msg = ""
    try:
        body = response.json()
        if isinstance(body, dict):
            err = body.get("error")
            if isinstance(err, dict):
                err_msg = str(err.get("message") or "")
            else:
                err_msg = str(body.get("message") or body.get("detail") or "")
    except Exception:
        pass

    logger.error("Scrimba API %s failed (status=%s)", action, response.status_code)

    if response.status_code in (401, 403):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Scrimba API authentication failed on the server. Please verify SCRIMBA_API_KEY.",
        )
    if response.status_code == 404:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Scrimba explainer video was not found.",
        )
    if response.status_code == 429:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Scrimba API rate or quota limit reached. Please try again shortly.",
        )
    if response.status_code in (400, 422):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=err_msg or "Invalid video generation request parameters.",
        )
    raise HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail=err_msg or "Scrimba video service returned an unexpected error. Please try again.",
    )


def extract_embed_url(data: dict[str, Any]) -> Optional[str]:
    """Extract a safe HTTPS iframe embed URL from Scrimba explainer metadata."""
    embed_html = data.get("embed")
    if isinstance(embed_html, str):
        match = _EMBED_SRC_RE.search(embed_html)
        if match:
            return match.group(1)

    explainer_id = data.get("id")
    if isinstance(explainer_id, str) and explainer_id.strip():
        return f"https://scrimba.com/explain/{explainer_id.strip()}"

    url = data.get("url")
    if isinstance(url, str) and url.startswith("https://"):
        return url
    return None


def extract_error_message(data: dict[str, Any]) -> Optional[str]:
    """Normalize Scrimba error field (object or string) to a human-readable string."""
    err = data.get("error")
    if not err:
        return None
    if isinstance(err, dict):
        return str(err.get("message") or err.get("code") or "Video generation failed.")
    return str(err)


async def create_scrimba_explainer(
    *,
    prompt: str,
    language: str = "en",
    mode: str = "landscape",
    privacy: str = "unlisted",
) -> dict[str, Any]:
    """Call POST /api/v1/explainers on Scrimba to start async animated explainer generation."""
    base_url, headers = _require_scrimba_headers()
    payload: dict[str, Any] = {
        "prompt": prompt,
        "mode": mode,
        "privacy": privacy,
        "language": language,
    }

    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            response = await client.post(f"{base_url}/explainers", json=payload, headers=headers)
    except httpx.TimeoutException as exc:
        logger.error("Scrimba create explainer timed out (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Scrimba video service timed out while starting generation. Please try again.",
        ) from exc
    except httpx.RequestError as exc:
        logger.error("Scrimba create explainer network error (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to reach Scrimba video service. Please try again shortly.",
        ) from exc

    if response.status_code >= 400:
        _handle_scrimba_error(response, "create_explainer")

    return response.json()


async def get_scrimba_explainer(scrimba_id: str) -> dict[str, Any]:
    """Poll GET /api/v1/explainers/{id} on Scrimba for generation status and playback metadata."""
    base_url, headers = _require_scrimba_headers()
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.get(f"{base_url}/explainers/{scrimba_id}", headers=headers)
    except httpx.TimeoutException as exc:
        logger.error("Scrimba get explainer timed out (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Timed out checking Scrimba video status.",
        ) from exc
    except httpx.RequestError as exc:
        logger.error("Scrimba get explainer network error (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to reach Scrimba while checking video status.",
        ) from exc

    if response.status_code >= 400:
        _handle_scrimba_error(response, "get_explainer")

    return response.json()


async def get_scrimba_transcript(scrimba_id: str) -> list[dict[str, Any]]:
    """Fetch optional structured transcript entries from GET /api/v1/explainers/{id}/transcript."""
    base_url, headers = _require_scrimba_headers()
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.get(f"{base_url}/explainers/{scrimba_id}/transcript", headers=headers)
    except httpx.RequestError:
        return []

    if response.status_code >= 400:
        return []

    try:
        data = response.json()
        if isinstance(data, list):
            return data
        if isinstance(data, dict):
            for key in ("entries", "transcript", "segments", "items"):
                if isinstance(data.get(key), list):
                    return data[key]
    except Exception:
        pass
    return []
