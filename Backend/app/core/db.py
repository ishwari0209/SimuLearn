"""Async MongoDB handle for study-plan (supports real MongoDB and mongomock:// tests)."""

from __future__ import annotations

from typing import Any

from pymongo import ASCENDING, DESCENDING, AsyncMongoClient
from pymongo.asynchronous.database import AsyncDatabase

from app.config import get_settings
from app.database import get_mongo_client as get_sync_mongo_client
from app.study_plan import config as sp_config

_async_clients: dict[str, Any] = {}


class _AsyncMockCursor:
    def __init__(self, sync_cursor) -> None:
        self._cursor = sync_cursor

    def sort(self, key_or_list, direction=None):
        self._cursor = self._cursor.sort(key_or_list, direction)
        return self

    def skip(self, n: int):
        self._cursor = self._cursor.skip(n)
        return self

    def limit(self, n: int):
        self._cursor = self._cursor.limit(n)
        return self

    def __aiter__(self):
        self._iter = iter(self._cursor)
        return self

    async def __anext__(self):
        try:
            return next(self._iter)
        except StopIteration as exc:
            raise StopAsyncIteration from exc


class _AsyncMockCollection:
    def __init__(self, sync_coll) -> None:
        self._coll = sync_coll

    async def find_one(self, *args, **kwargs):
        return self._coll.find_one(*args, **kwargs)

    def find(self, *args, **kwargs):
        return _AsyncMockCursor(self._coll.find(*args, **kwargs))

    async def insert_one(self, *args, **kwargs):
        return self._coll.insert_one(*args, **kwargs)

    async def insert_many(self, *args, **kwargs):
        return self._coll.insert_many(*args, **kwargs)

    async def update_one(self, *args, **kwargs):
        return self._coll.update_one(*args, **kwargs)

    async def delete_one(self, *args, **kwargs):
        return self._coll.delete_one(*args, **kwargs)

    async def delete_many(self, *args, **kwargs):
        return self._coll.delete_many(*args, **kwargs)

    async def count_documents(self, *args, **kwargs):
        return self._coll.count_documents(*args, **kwargs)

    async def create_index(self, *args, **kwargs):
        return self._coll.create_index(*args, **kwargs)


class _AsyncMockDatabase:
    def __init__(self, sync_db) -> None:
        self._db = sync_db

    def __getitem__(self, name: str) -> _AsyncMockCollection:
        return _AsyncMockCollection(self._db[name])

    def __getattr__(self, name: str) -> Any:
        return getattr(self._db, name)


def get_db() -> AsyncDatabase:
    """Return an AsyncDatabase handle for the configured MongoDB URI."""
    settings = get_settings()
    uri = settings.mongodb_uri

    if uri.startswith("mongomock://"):
        sync_client = get_sync_mongo_client(uri)
        return _AsyncMockDatabase(sync_client[settings.mongodb_db_name])  # type: ignore[return-value]

    if uri not in _async_clients:
        _async_clients[uri] = AsyncMongoClient(uri, serverSelectionTimeoutMS=5000)
    return _async_clients[uri][settings.mongodb_db_name]


async def ensure_study_plan_indexes() -> None:
    """Create indexes for all sp_* and materials collections."""
    db = get_db()
    await db[sp_config.COL_PLANS].create_index([("user_id", ASCENDING), ("updated_at", DESCENDING)])
    await db[sp_config.COL_VERSIONS].create_index([("plan_id", ASCENDING), ("version", DESCENDING)])
    await db[sp_config.COL_SCHEDULES].create_index([("plan_id", ASCENDING), ("user_id", ASCENDING)])
    await db[sp_config.COL_QUESTION_BANKS].create_index(
        [("user_id", ASCENDING), ("plan_id", ASCENDING), ("topic_id", ASCENDING)]
    )
    await db[sp_config.COL_ATTEMPTS].create_index([("user_id", ASCENDING), ("plan_id", ASCENDING)])
    await db[sp_config.COL_FLASHCARDS].create_index([("user_id", ASCENDING), ("due_at", ASCENDING)])
    await db[sp_config.COL_GAMIFICATION].create_index([("user_id", ASCENDING)], unique=True)
    await db[sp_config.COL_JOBS].create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])
    await db[sp_config.COL_MATERIAL_TEXTS].create_index(
        [("material_id", ASCENDING), ("user_id", ASCENDING)]
    )
    await db[sp_config.COL_NOTES].create_index(
        [("user_id", ASCENDING), ("plan_id", ASCENDING), ("topic_id", ASCENDING)]
    )
    await db[sp_config.COL_MATERIALS].create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])
