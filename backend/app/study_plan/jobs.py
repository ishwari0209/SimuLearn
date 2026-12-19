"""Async job runner.

`JobRunner` is the interface routes depend on. `BackgroundJobRunner` uses
asyncio tasks today; swap in a Celery/Redis implementation later without
touching routes or services.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable
from typing import Protocol

from app.core.db import get_db
from app.study_plan import repository

logger = logging.getLogger(__name__)


class JobRunner(Protocol):
    def submit(
        self,
        *,
        job_id: str,
        coro_factory: Callable[[], Awaitable[None]],
    ) -> None: ...


class BackgroundJobRunner:
    """Runs the coroutine as an asyncio task; tracks status in sp_jobs."""

    def submit(
        self,
        *,
        job_id: str,
        coro_factory: Callable[[], Awaitable[None]],
    ) -> None:
        asyncio.create_task(self._run(job_id, coro_factory))

    async def _run(self, job_id: str, coro_factory: Callable[[], Awaitable[None]]) -> None:
        db = get_db()
        try:
            await repository.update_job(db, job_id, {"status": "running"})
            await coro_factory()
            await repository.update_job(db, job_id, {"status": "succeeded"})
        except Exception as exc:  # noqa: BLE001 - surface as job failure
            logger.exception("job %s failed", job_id)
            await repository.update_job(
                db,
                job_id,
                {"status": "failed", "error": str(exc)[:500]},
            )


_runner: JobRunner | None = None


def get_job_runner() -> JobRunner:
    global _runner
    if _runner is None:
        _runner = BackgroundJobRunner()
    return _runner


def set_job_runner(runner: JobRunner) -> None:
    """Test/extension hook (e.g. inject a Celery runner)."""
    global _runner
    _runner = runner
