"""AI client abstraction.

`get_ai_client()` returns a Gemini-backed client in production or a
`MockGeminiClient` (deterministic fixtures, zero cost) when
STUDYPLAN_MOCK_AI=true — which is the default for local dev, tests and CI.

All calls use structured JSON output validated against a Pydantic schema.
Retries use exponential backoff; callers handle *schema* retries themselves.
"""

from __future__ import annotations

import asyncio
import logging
import random
from typing import Protocol, TypeVar

from pydantic import BaseModel

from app.core.config import get_settings
from app.study_plan import config

logger = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)


class AIClient(Protocol):
    async def generate_json(
        self,
        *,
        system: str,
        prompt: str,
        schema: type[T],
        temperature: float = 0.4,
    ) -> T: ...

    async def generate_text(self, *, system: str, prompt: str, temperature: float = 0.4) -> str: ...


def _backoff(attempt: int) -> float:
    return min(2**attempt, 8) + random.uniform(0, 0.5)


class GeminiClient:
    """Real client backed by google-genai structured output."""

    def __init__(self, api_key: str, model: str) -> None:
        from google import genai
        from google.genai import types

        self._client = genai.Client(api_key=api_key)
        self._model = model
        self._types = types

    async def generate_json(
        self,
        *,
        system: str,
        prompt: str,
        schema: type[T],
        temperature: float = 0.4,
    ) -> T:
        from google.genai import types

        last_exc: Exception | None = None
        for attempt in range(config.AI_MAX_RETRIES + 1):
            try:
                response = await asyncio.to_thread(
                    self._client.models.generate_content,
                    model=self._model,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        system_instruction=system,
                        response_mime_type="application/json",
                        response_schema=schema,
                        temperature=temperature,
                    ),
                )
                return schema.model_validate_json(response.text)
            except Exception as exc:  # noqa: BLE001 - retry then surface
                last_exc = exc
                logger.warning("gemini call failed (attempt %s): %s", attempt, exc)
                if attempt < config.AI_MAX_RETRIES:
                    await asyncio.sleep(_backoff(attempt))
        raise RuntimeError(f"AI request failed: {last_exc}") from last_exc

    async def generate_text(self, *, system: str, prompt: str, temperature: float = 0.4) -> str:
        from google.genai import types

        last_exc: Exception | None = None
        for attempt in range(config.AI_MAX_RETRIES + 1):
            try:
                response = await asyncio.to_thread(
                    self._client.models.generate_content,
                    model=self._model,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        system_instruction=system, temperature=temperature
                    ),
                )
                return response.text or ""
            except Exception as exc:  # noqa: BLE001
                last_exc = exc
                if attempt < config.AI_MAX_RETRIES:
                    await asyncio.sleep(_backoff(attempt))
        raise RuntimeError(f"AI request failed: {last_exc}") from last_exc


class MockGeminiClient:
    """Deterministic offline client. Dispatches on the requested schema."""

    async def generate_json(
        self,
        *,
        system: str,
        prompt: str,
        schema: type[T],
        temperature: float = 0.4,
    ) -> T:
        from app.study_plan.ai import fixtures

        name = schema.__name__
        builder = {
            "PlanOutline": fixtures.mock_plan_outline,
            "StudyPlanDraft": fixtures.mock_study_plan_draft,
            "QuestionBatch": fixtures.mock_question_batch,
            "ShortAnswerGrade": fixtures.mock_short_answer_grade,
            "GradeResult": fixtures.mock_short_answer_grade,
            "RemedialPlan": fixtures.mock_remedial_plan,
        }.get(name)
        if builder is None:
            raise RuntimeError(f"MockGeminiClient: no fixture for {name}")
        return schema.model_validate(builder(prompt))

    async def generate_text(self, *, system: str, prompt: str, temperature: float = 0.4) -> str:
        from app.study_plan.ai import fixtures

        if "cheat" in system.lower() or "notes" in system.lower():
            return fixtures.mock_cheat_sheet(prompt)
        return fixtures.mock_generic_text(prompt)


_client: AIClient | None = None


def get_ai_client() -> AIClient:
    global _client
    if _client is None:
        settings = get_settings()
        if settings.studyplan_mock_ai or not settings.google_api_key:
            logger.info("study-plan: using MockGeminiClient")
            _client = MockGeminiClient()
        else:
            _client = GeminiClient(settings.google_api_key, settings.gemini_model)
    return _client


def reset_ai_client() -> None:
    """Test hook."""
    global _client
    _client = None
