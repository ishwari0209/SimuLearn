"""AI Virtual Teacher service: Gemini structured classroom lessons, live Q&A, and HeyGen avatar proxy."""

from __future__ import annotations

import asyncio
import json
import logging
import re
from typing import Any, Optional

import httpx
from fastapi import HTTPException, status

from .config import get_settings

logger = logging.getLogger(__name__)

_VOICE_META_CACHE: dict[str, dict[str, str]] = {}
_AVATAR_VOICE_CACHE: dict[str, str] = {}

_FEMALE_NAMES = {
    "ann", "annie", "judy", "june", "elenora", "marieke", "marianne",
    "sofia", "katya", "anna", "elena", "sara", "sarah", "maya", "priya",
}
_MALE_NAMES = {
    "shawn", "dexter", "silas", "bryan", "sawyer", "wayne", "pedro",
    "graham", "tyler", "edward", "josh", "marcus", "alex",
}


def _infer_avatar_gender(avatar_name: str = "", voice_name: str = "", raw_gender: str = "") -> str:
    cleaned = str(raw_gender or "").strip().lower()
    if cleaned in ("female", "male"):
        return cleaned
    for source in (voice_name, avatar_name):
        first = str(source or "").strip().lower().split()[0] if source else ""
        if first in _FEMALE_NAMES:
            return "female"
        if first in _MALE_NAMES:
            return "male"
    return ""


def _diversify_avatars(avatars: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Put one avatar per persona first so male/female options appear prominently without duplicates."""
    seen_prefixes: set[str] = set()
    primary: list[dict[str, Any]] = []
    remainder: list[dict[str, Any]] = []
    for item in avatars:
        first = str(item.get("name") or item.get("avatar_id") or "").strip().lower().split()[0]
        if first and first not in seen_prefixes:
            seen_prefixes.add(first)
            primary.append(item)
        else:
            remainder.append(item)
    return (primary + remainder)[:18]

_CREDIT_KEYWORDS = (
    "insufficient",
    "credit",
    "credits",
    "balance",
    "quota",
    "payment",
    "billing",
    "out_of_credits",
    "limit_reached",
    "4002",
    "4003",
    "401001",
    "exceeded",
)


class AvatarUnavailableError(Exception):
    """Sanitized avatar provider error carrying structured Classroom Voice fallback metadata."""

    def __init__(self, status_code: int, detail: str, fallback_reason: str):
        self.status_code = status_code
        self.detail = detail
        self.fallback_reason = fallback_reason
        super().__init__(detail)


def _is_insufficient_credits(status_code: int, err_code: str = "", err_msg: str = "") -> bool:
    if status_code == status.HTTP_402_PAYMENT_REQUIRED:
        return True
    haystack = f"{err_code} {err_msg}".lower()
    return any(kw in haystack for kw in _CREDIT_KEYWORDS)


def _classify_avatar_error(provider: str, status_code: int, err_code: str, err_msg: str) -> AvatarUnavailableError:
    if _is_insufficient_credits(status_code, err_code, err_msg):
        return AvatarUnavailableError(
            status.HTTP_402_PAYMENT_REQUIRED,
            f"{provider} credits are insufficient; Classroom Voice + Board mode is active.",
            "insufficient_credits",
        )
    if status_code in (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN):
        return AvatarUnavailableError(
            status.HTTP_502_BAD_GATEWAY,
            f"{provider} authentication failed; Classroom Voice + Board mode is active.",
            "auth_failed",
        )
    if status_code == status.HTTP_429_TOO_MANY_REQUESTS:
        return AvatarUnavailableError(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            f"{provider} rate or quota limit reached; Classroom Voice + Board mode is active.",
            "quota_exceeded",
        )
    if status_code in (status.HTTP_404_NOT_FOUND, status.HTTP_410_GONE):
        return AvatarUnavailableError(
            status.HTTP_404_NOT_FOUND,
            err_msg or f"Requested {provider} resource was not found.",
            "resource_not_found",
        )
    return AvatarUnavailableError(
        status.HTTP_502_BAD_GATEWAY,
        err_msg or f"{provider} service is unavailable; Classroom Voice + Board mode is active.",
        "session_failed",
    )

_SEGMENT_COUNTS = {
    "short": 3,
    "medium": 5,
    "long": 7,
}

_LANGUAGE_NAMES = {
    "en": "English",
    "hi": "Hindi",
    "mr": "Marathi",
    "es": "Spanish",
    "fr": "French",
    "de": "German",
    "pt-BR": "Portuguese (Brazilian)",
    "ja": "Japanese",
    "ko": "Korean",
    "zh": "Chinese",
    "ar": "Arabic",
    "it": "Italian",
    "nl": "Dutch",
    "tr": "Turkish",
    "pl": "Polish",
    "vi": "Vietnamese",
    "id": "Indonesian",
}

_JSON_FENCE_RE = re.compile(r"```(?:json)?\s*([\s\S]*?)```", re.IGNORECASE)


def _language_display(code: str) -> str:
    return _LANGUAGE_NAMES.get(code, code or "English")


def _extract_json_object(raw_text: str) -> dict[str, Any]:
    cleaned = raw_text.strip()
    fence_match = _JSON_FENCE_RE.search(cleaned)
    if fence_match:
        cleaned = fence_match.group(1).strip()
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end > start:
            parsed = json.loads(cleaned[start : end + 1])
            if isinstance(parsed, dict):
                return parsed
    raise ValueError("Model response did not contain valid JSON.")


async def _call_gemini_json(
    *,
    system_prompt: str,
    user_prompt: str,
    temperature: float = 0.45,
    max_tokens: int = 4096,
) -> dict[str, Any]:
    settings = get_settings()
    if not settings.gemini_api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Gemini API key is not configured on the server. Set GEMINI_API_KEY in Backend/.env.",
        )

    model = settings.gemini_model or "gemini-2.5-flash"
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    payload = {
        "system_instruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "generationConfig": {
            "temperature": temperature,
            "maxOutputTokens": max_tokens,
            "responseMimeType": "application/json",
        },
    }

    try:
        async with httpx.AsyncClient(timeout=45.0) as client:
            resp = await client.post(
                url,
                headers={"x-goog-api-key": settings.gemini_api_key, "Content-Type": "application/json"},
                json=payload,
            )
    except httpx.TimeoutException as exc:
        logger.error("Gemini teacher request timed out (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Gemini took too long to prepare the lesson. Please try again.",
        ) from exc
    except httpx.RequestError as exc:
        logger.error("Gemini teacher network error (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to reach Gemini API right now. Please try again shortly.",
        ) from exc

    if resp.status_code >= 400:
        logger.error("Gemini teacher API returned status %s", resp.status_code)
        if resp.status_code in (401, 403):
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Gemini API authentication failed on the server. Please verify GEMINI_API_KEY.",
            )
        if resp.status_code == 429:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Gemini rate limit reached. Please wait a moment and try again.",
            )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to generate classroom lesson from Gemini.",
        )

    data = resp.json()
    candidates = data.get("candidates") or []
    if not candidates:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Gemini returned an empty lesson response. Please try again.",
        )
    parts = candidates[0].get("content", {}).get("parts") or []
    raw_text = "\n".join(part.get("text", "") for part in parts if part.get("text")).strip()
    if not raw_text:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Gemini returned blank lesson content.",
        )

    try:
        return _extract_json_object(raw_text)
    except Exception as exc:
        logger.error("Failed to parse Gemini teacher JSON output (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Received malformed lesson structure from Gemini. Please try generating again.",
        ) from exc


async def generate_teacher_lesson(
    *,
    topic: str,
    difficulty: str,
    language: str,
    duration: str,
    avatar_name: str,
    instructions: Optional[str] = None,
) -> dict[str, Any]:
    """Use Gemini to author a structured multi-segment classroom lesson with diagrams, notes, examples, and subtitles."""
    segment_count = _SEGMENT_COUNTS.get(duration, 5)
    lang_label = _language_display(language)

    system_prompt = (
        f"You are {avatar_name}, an engaging, warm, crystal-clear classroom teacher on SimuLearn.\n"
        "Generate a structured interactive classroom lecture as strict JSON.\n"
        f"Teach entirely in {lang_label} (use natural Unicode script for {lang_label}, such as Devanagari for Hindi/Marathi; keep programming syntax valid where needed).\n"
        "Each segment must feel like a live teacher speaking aloud at a digital smartboard while showing "
        "a crisp definition, formula or code if relevant, visual flow diagram, worked example, key takeaways, and synchronized subtitles."
    )

    extra = f"\nAdditional student instructions: {instructions.strip()}" if instructions and instructions.strip() else ""
    user_prompt = (
        f"Topic: {topic.strip()}\n"
        f"Difficulty: {difficulty}\n"
        f"Target segments: {segment_count}\n"
        f"Language: {lang_label} ({language}){extra}\n\n"
        "Return JSON matching this exact schema:\n"
        "{\n"
        '  "title": "Concise lesson title",\n'
        '  "overview": "2-sentence classroom introduction",\n'
        '  "key_terms": ["Term 1", "Term 2", "Term 3", "Term 4"],\n'
        '  "segments": [\n'
        "    {\n"
        '      "index": 0,\n'
        '      "title": "Segment heading",\n'
        '      "definition": "Clear 1-2 sentence core concept definition shown on the board",\n'
        '      "formula": "Optional key mathematical formula or syntax rule (empty string if not applicable)",\n'
        '      "spoken_script": "Natural 3-5 sentence spoken lecture explanation as if talking directly to a student.",\n'
        '      "subtitles": "Clean subtitle summary matching spoken_script.",\n'
        '      "diagram_title": "Short title for the visual board diagram",\n'
        '      "diagram_type": "flow",\n'
        '      "diagram_steps": ["Step 1: ...", "Step 2: ...", "Step 3: ..."],\n'
        '      "diagram_code": "Optional concise code snippet or pseudocode",\n'
        '      "worked_example": "Concrete step-by-step worked example",\n'
        '      "key_notes": ["Concise takeaway 1", "Concise takeaway 2"]\n'
        "    }\n"
        "  ]\n"
        "}\n"
        f"Create exactly {segment_count} progressive segments from intuition to worked example and recap."
    )

    raw = await _call_gemini_json(
        system_prompt=system_prompt,
        user_prompt=user_prompt,
        temperature=0.45,
        max_tokens=4096,
    )

    raw_segments = raw.get("segments")
    if not isinstance(raw_segments, list) or not raw_segments:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Lesson generation returned no teaching segments. Please try again.",
        )

    normalized_segments: list[dict[str, Any]] = []
    for idx, seg in enumerate(raw_segments[:10]):
        if not isinstance(seg, dict):
            continue
        spoken = str(seg.get("spoken_script") or "").strip()
        if not spoken:
            continue
        steps = [str(s).strip() for s in (seg.get("diagram_steps") or []) if str(s).strip()][:6]
        notes = [str(n).strip() for n in (seg.get("key_notes") or []) if str(n).strip()][:5]
        normalized_segments.append(
            {
                "index": len(normalized_segments),
                "title": str(seg.get("title") or f"Part {idx + 1}").strip(),
                "spoken_script": spoken,
                "subtitles": str(seg.get("subtitles") or spoken).strip(),
                "diagram_title": str(seg.get("diagram_title") or "Concept Board").strip(),
                "diagram_type": str(seg.get("diagram_type") or "flow").strip(),
                "diagram_steps": steps,
                "diagram_code": str(seg.get("diagram_code") or "").strip(),
                "definition": str(seg.get("definition") or "").strip(),
                "formula": str(seg.get("formula") or "").strip(),
                "worked_example": str(seg.get("worked_example") or "").strip(),
                "key_notes": notes,
            }
        )

    if not normalized_segments:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Lesson generation returned empty segments. Please try again.",
        )

    return {
        "title": str(raw.get("title") or topic.strip()).strip(),
        "overview": str(raw.get("overview") or f"Interactive lesson on {topic.strip()}.").strip(),
        "key_terms": [str(k).strip() for k in (raw.get("key_terms") or []) if str(k).strip()][:8],
        "segments": normalized_segments,
    }


async def answer_student_question(
    *,
    session_doc: dict[str, Any],
    question: str,
    current_segment_index: int,
) -> dict[str, str]:
    """Answer a student's live interruption question using full lesson and conversation context."""
    segments = session_doc.get("segments") or []
    safe_idx = min(max(0, current_segment_index), max(0, len(segments) - 1))
    current_seg = segments[safe_idx] if segments else {}

    lang_code = session_doc.get("language", "en")
    lang_label = _language_display(lang_code)
    avatar_name = session_doc.get("avatar_name", "Prof. Wayne")

    qa_recent = (session_doc.get("qa_history") or [])[-5:]
    qa_context_lines = [
        f"Student asked: {item.get('question')}\nTeacher answered: {item.get('answer')}"
        for item in qa_recent
    ]
    qa_context = "\n---\n".join(qa_context_lines) if qa_context_lines else "No previous questions yet."

    system_prompt = (
        f"You are {avatar_name}, an interactive classroom teacher pausing mid-lecture to answer a student's live question.\n"
        f"Respond in {lang_label}. Keep the spoken answer warm, direct, clear, and concise (2-5 sentences) "
        "so it sounds natural when spoken aloud by a virtual teacher, and provide a smooth transition phrase to resume the lesson."
    )

    user_prompt = (
        f"Lesson Topic: {session_doc.get('title') or session_doc.get('topic')}\n"
        f"Difficulty: {session_doc.get('difficulty', 'beginner')}\n"
        f"Paused at Segment {safe_idx + 1}/{len(segments)}: {current_seg.get('title', '')}\n"
        f"Current Segment Script:\n{current_seg.get('spoken_script', '')}\n"
        f"Worked Example:\n{current_seg.get('worked_example', '')}\n\n"
        f"Recent Classroom Q&A:\n{qa_context}\n\n"
        f"Student's Live Question: {question.strip()}\n\n"
        "Return strict JSON:\n"
        "{\n"
        '  "answer": "Clear spoken classroom answer directly addressing the student question",\n'
        '  "diagram_note": "Optional short board note, formula, or mini example (or empty string)",\n'
        '  "resume_line": "One brief natural sentence transitioning back to the paused lesson segment"\n'
        "}"
    )

    raw = await _call_gemini_json(
        system_prompt=system_prompt,
        user_prompt=user_prompt,
        temperature=0.5,
        max_tokens=1000,
    )
    answer = str(raw.get("answer") or "").strip()
    if not answer:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Teacher could not generate an answer right now. Please try asking again.",
        )
    return {
        "answer": answer,
        "diagram_note": str(raw.get("diagram_note") or "").strip(),
        "resume_line": str(raw.get("resume_line") or "Now let us continue right where we left off.").strip(),
    }


def _extract_provider_error(resp: httpx.Response) -> tuple[str, str]:
    """Safely extract sanitized error code and message from upstream JSON without exposing secrets."""
    try:
        body = resp.json()
    except Exception:
        return ("", "")
    if not isinstance(body, dict):
        return ("", "")
    err = body.get("error")
    if isinstance(err, dict):
        return (str(err.get("code") or ""), str(err.get("message") or ""))
    return (str(body.get("code") or ""), str(body.get("message") or ""))


def _require_heygen_headers() -> tuple[str, dict[str, str]]:
    settings = get_settings()
    if not settings.heygen_api_key:
        raise AvatarUnavailableError(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "HeyGen v3 avatar features require HEYGEN_API_KEY in Backend/.env.",
            "not_configured",
        )
    return settings.heygen_base_url, {
        "x-api-key": settings.heygen_api_key,
        "Content-Type": "application/json",
    }


async def _heygen_request(method: str, path: str, json_body: Optional[dict] = None) -> dict[str, Any]:
    base_url, headers = _require_heygen_headers()
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.request(method, f"{base_url}{path}", headers=headers, json=json_body)
    except httpx.TimeoutException as exc:
        logger.error("HeyGen request %s timed out (%s)", path, type(exc).__name__)
        raise AvatarUnavailableError(
            status.HTTP_504_GATEWAY_TIMEOUT,
            "HeyGen service timed out; Classroom Voice + Board mode is active.",
            "session_failed",
        ) from exc
    except httpx.RequestError as exc:
        logger.error("HeyGen request %s network error (%s)", path, type(exc).__name__)
        raise AvatarUnavailableError(
            status.HTTP_502_BAD_GATEWAY,
            "Unable to reach HeyGen service; Classroom Voice + Board mode is active.",
            "session_failed",
        ) from exc

    if resp.status_code >= 400:
        err_code, err_msg = _extract_provider_error(resp)
        logger.error("HeyGen API %s failed (status=%s, code=%s)", path, resp.status_code, err_code or "http_error")
        raise _classify_avatar_error("HeyGen", resp.status_code, err_code, err_msg)

    data = resp.json()
    return data.get("data") if isinstance(data, dict) and isinstance(data.get("data"), dict) else data


async def _liveavatar_request(
    method: str,
    path: str,
    *,
    bearer_token: Optional[str] = None,
    json_body: Optional[dict] = None,
) -> dict[str, Any]:
    settings = get_settings()
    if not settings.liveavatar_api_key and not bearer_token:
        raise AvatarUnavailableError(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            (
                "Real-time WebRTC avatar streaming requires LIVEAVATAR_API_KEY from app.liveavatar.com "
                "(HeyGen retired legacy /v1/streaming.new). Your HEYGEN_API_KEY powers HeyGen v3 avatars "
                "and video rendering alongside SimuLearn Classroom Voice mode."
            ),
            "not_configured",
        )

    headers = {"Content-Type": "application/json"}
    if bearer_token:
        headers["Authorization"] = f"Bearer {bearer_token}"
    else:
        headers["X-API-KEY"] = settings.liveavatar_api_key

    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.request(method, f"{settings.liveavatar_base_url}{path}", headers=headers, json=json_body)
    except httpx.TimeoutException as exc:
        logger.error("LiveAvatar request %s timed out (%s)", path, type(exc).__name__)
        raise AvatarUnavailableError(
            status.HTTP_504_GATEWAY_TIMEOUT,
            "LiveAvatar service timed out; Classroom Voice + Board mode is active.",
            "session_failed",
        ) from exc
    except httpx.RequestError as exc:
        logger.error("LiveAvatar request %s network error (%s)", path, type(exc).__name__)
        raise AvatarUnavailableError(
            status.HTTP_502_BAD_GATEWAY,
            "Unable to reach LiveAvatar service; Classroom Voice + Board mode is active.",
            "session_failed",
        ) from exc

    if resp.status_code >= 400:
        err_code, err_msg = _extract_provider_error(resp)
        logger.error("LiveAvatar API %s failed (status=%s, code=%s)", path, resp.status_code, err_code or "http_error")
        raise _classify_avatar_error("LiveAvatar", resp.status_code, err_code, err_msg)

    body = resp.json()
    return body.get("data") if isinstance(body, dict) and isinstance(body.get("data"), dict) else body


async def get_heygen_avatar_config() -> dict[str, Any]:
    """Fetch HeyGen v3 avatars (and LiveAvatar readiness if configured) without exposing secrets."""
    settings = get_settings()
    streaming_configured = bool(settings.liveavatar_api_key)
    video_render_configured = bool(settings.heygen_api_key)
    credits_exhausted = False
    avatars: list[dict[str, Any]] = []

    if settings.liveavatar_api_key:
        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                resp = await client.get(
                    f"{settings.liveavatar_base_url}/v1/avatars/public",
                    headers={"X-API-KEY": settings.liveavatar_api_key},
                )
                if resp.status_code < 400:
                    results = (resp.json().get("data") or {}).get("results") or []
                    voice_ids_to_lookup: list[str] = []
                    for item in results:
                        if not isinstance(item, dict) or not item.get("id"):
                            continue
                        dv = item.get("default_voice")
                        vid = dv.get("id") if isinstance(dv, dict) else (dv or item.get("default_voice_id") or "")
                        if vid:
                            _AVATAR_VOICE_CACHE[item["id"]] = vid
                            if vid not in _VOICE_META_CACHE and vid not in voice_ids_to_lookup:
                                voice_ids_to_lookup.append(vid)

                    if voice_ids_to_lookup:
                        voice_resps = await asyncio.gather(
                            *[
                                client.get(
                                    f"{settings.liveavatar_base_url}/v1/voices/{vid}",
                                    headers={"X-API-KEY": settings.liveavatar_api_key},
                                )
                                for vid in voice_ids_to_lookup[:16]
                            ],
                            return_exceptions=True,
                        )
                        for vid, vr in zip(voice_ids_to_lookup[:16], voice_resps):
                            if isinstance(vr, httpx.Response) and vr.status_code < 400:
                                vd = (vr.json().get("data") or {}) if isinstance(vr.json(), dict) else {}
                                _VOICE_META_CACHE[vid] = {
                                    "gender": str(vd.get("gender") or "").lower(),
                                    "language": str(vd.get("language") or "en").lower(),
                                    "name": str(vd.get("name") or ""),
                                }

                    raw_avatars: list[dict[str, Any]] = []
                    for item in results:
                        if not isinstance(item, dict) or not item.get("id"):
                            continue
                        dv = item.get("default_voice")
                        default_voice = dv.get("id") if isinstance(dv, dict) else (dv or item.get("default_voice_id") or "")
                        vname = dv.get("name") if isinstance(dv, dict) else ""
                        vmeta = _VOICE_META_CACHE.get(default_voice, {})
                        gender = _infer_avatar_gender(
                            item.get("name") or "",
                            vmeta.get("name") or vname,
                            vmeta.get("gender") or item.get("gender") or "",
                        )
                        raw_avatars.append(
                            {
                                "avatar_id": item["id"],
                                "name": item.get("name") or item["id"],
                                "gender": gender,
                                "preview_image": item.get("preview_url") or "",
                                "preview_video": "",
                                "default_voice": default_voice,
                                "voice_name": vmeta.get("name") or vname or "",
                            }
                        )
                    avatars = _diversify_avatars(raw_avatars)
                else:
                    err_code, err_msg = _extract_provider_error(resp)
                    if _is_insufficient_credits(resp.status_code, err_code, err_msg):
                        credits_exhausted = True
        except Exception as exc:
            logger.warning("Could not fetch LiveAvatar public list (%s)", type(exc).__name__)

    if not avatars and settings.heygen_api_key:
        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                resp = await client.get(
                    f"{settings.heygen_base_url}/v3/avatars",
                    headers={"x-api-key": settings.heygen_api_key},
                )
            if resp.status_code < 400:
                body = resp.json()
                raw_list = body.get("data") if isinstance(body, dict) else []
                if isinstance(raw_list, list):
                    for item in raw_list[:18]:
                        if not isinstance(item, dict):
                            continue
                        aid = item.get("id") or item.get("avatar_id")
                        if aid:
                            avatars.append(
                                {
                                    "avatar_id": aid,
                                    "name": item.get("name") or aid,
                                    "gender": item.get("gender") or "",
                                    "preview_image": item.get("preview_image_url") or "",
                                    "preview_video": item.get("preview_video_url") or "",
                                    "default_voice": item.get("default_voice_id") or "",
                                }
                            )
            else:
                err_code, err_msg = _extract_provider_error(resp)
                if _is_insufficient_credits(resp.status_code, err_code, err_msg):
                    credits_exhausted = True
        except Exception as exc:
            logger.warning("Could not fetch HeyGen v3 avatar list (%s)", type(exc).__name__)

    streaming_notice = (
        ""
        if (streaming_configured and not credits_exhausted)
        else (
            "Real-time WebRTC streaming uses LiveAvatar (LIVEAVATAR_API_KEY); "
            "HeyGen v3 avatars and lesson video rendering use HEYGEN_API_KEY alongside Classroom Voice mode."
        )
    )

    return {
        "configured": bool(streaming_configured or video_render_configured),
        "streaming_configured": streaming_configured,
        "video_render_configured": video_render_configured,
        "credits_exhausted": credits_exhausted,
        "fallback_mode": "classroom_voice",
        "provider": "liveavatar" if streaming_configured else ("heygen-v3" if video_render_configured else "none"),
        "streaming_notice": streaming_notice,
        "avatars": avatars,
    }


async def create_heygen_v3_video(
    *,
    avatar_id: str,
    script: str,
    title: str,
    voice_id: Optional[str] = None,
) -> dict[str, Any]:
    """Start a HeyGen v3 avatar lesson render via POST /v3/videos."""
    payload: dict[str, Any] = {
        "type": "avatar",
        "avatar_id": avatar_id,
        "script": script[:5000],
        "title": title[:120],
        "aspect_ratio": "16:9",
    }
    if voice_id:
        payload["voice_id"] = voice_id
    return await _heygen_request("POST", "/v3/videos", payload)


async def get_heygen_v3_video(video_id: str) -> dict[str, Any]:
    """Poll HeyGen v3 avatar video status via GET /v3/videos/{video_id}."""
    return await _heygen_request("GET", f"/v3/videos/{video_id}")


async def create_heygen_session(
    *,
    avatar_id: str,
    quality: str = "medium",
    voice_id: Optional[str] = None,
    language: str = "en",
) -> dict[str, Any]:
    """Create and start a LiveAvatar streaming session when LIVEAVATAR_API_KEY is configured."""
    short_lang = (language or "en").split("-")[0].lower()
    canonical_voice = _AVATAR_VOICE_CACHE.get(avatar_id)
    resolved_voice_id = canonical_voice or voice_id
    token_payload: dict[str, Any] = (
        {
            "mode": "FULL",
            "avatar_id": avatar_id,
            "avatar_persona": {"voice_id": resolved_voice_id, "language": short_lang},
        }
        if resolved_voice_id
        else {
            "mode": "LITE",
            "avatar_id": avatar_id,
        }
    )
    token_data = await _liveavatar_request(
        "POST",
        "/v1/sessions/token",
        json_body=token_payload,
    )
    session_token = token_data.get("session_token")
    session_id = token_data.get("session_id")
    if not session_token:
        raise AvatarUnavailableError(
            status.HTTP_502_BAD_GATEWAY,
            "LiveAvatar did not return a session token; Classroom Voice + Board mode is active.",
            "session_failed",
        )

    started = await _liveavatar_request(
        "POST",
        "/v1/sessions/start",
        bearer_token=session_token,
        json_body={"session_id": session_id} if session_id else {},
    )
    return {
        "session_id": started.get("session_id") or session_id,
        "livekit_url": started.get("livekit_url"),
        "livekit_client_token": started.get("livekit_client_token"),
        "sdp": started.get("sdp"),
        "ice_servers": started.get("ice_servers2") or started.get("ice_servers"),
    }


async def start_heygen_session(*, session_id: str, sdp: dict) -> dict[str, Any]:
    raise HTTPException(
        status_code=status.HTTP_410_GONE,
        detail="Legacy HeyGen /v1/streaming.start has been retired; use LiveAvatar sessions.",
    )


async def send_heygen_ice(*, session_id: str, candidate: dict) -> dict[str, Any]:
    raise HTTPException(
        status_code=status.HTTP_410_GONE,
        detail="Legacy HeyGen /v1/streaming.ice has been retired; use LiveAvatar sessions.",
    )


async def speak_heygen_text(*, session_id: str, text: str, task_type: str = "repeat") -> dict[str, Any]:
    raise HTTPException(
        status_code=status.HTTP_410_GONE,
        detail="Legacy HeyGen /v1/streaming.task has been retired; use LiveAvatar LiveKit events.",
    )


async def interrupt_heygen_session(*, session_id: str) -> dict[str, Any]:
    raise HTTPException(
        status_code=status.HTTP_410_GONE,
        detail="Legacy HeyGen /v1/streaming.interrupt has been retired; use LiveAvatar LiveKit events.",
    )


async def stop_heygen_session(*, session_id: str) -> dict[str, Any]:
    return await _liveavatar_request("POST", "/v1/sessions/stop", json_body={"session_id": session_id})
