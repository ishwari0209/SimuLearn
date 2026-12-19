"""MongoDB client, database access, and index initialization."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Iterator

from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.database import Database

from .config import get_settings

_clients: dict[str, MongoClient] = {}


def utc_now_iso() -> str:
    """Return current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).isoformat()


def get_mongo_client(mongodb_uri: str | None = None) -> MongoClient:
    """Return a cached MongoClient (or mongomock client when URI uses mongomock://)."""
    uri = (mongodb_uri or get_settings().mongodb_uri).strip()
    if uri not in _clients:
        if uri.startswith("mongomock://"):
            import mongomock

            _clients[uri] = mongomock.MongoClient()
        else:
            _clients[uri] = MongoClient(uri, serverSelectionTimeoutMS=5000)
    return _clients[uri]


def get_database(
    mongodb_uri: str | None = None,
    db_name: str | None = None,
) -> Database:
    """Return the active MongoDB database handle."""
    settings = get_settings()
    client = get_mongo_client(mongodb_uri or settings.mongodb_uri)
    return client[db_name or settings.mongodb_db_name]


def init_db(mongodb_uri: str | None = None, db_name: str | None = None) -> None:
    """Create MongoDB indexes for SimuLearn collections."""
    db = get_database(mongodb_uri=mongodb_uri, db_name=db_name)
    db.users.create_index([("uid", ASCENDING)], unique=True)
    db.users.create_index([("email", ASCENDING)], unique=True)
    db.conversations.create_index([("id", ASCENDING)], unique=True)
    db.conversations.create_index([("user_uid", ASCENDING), ("updated_at", DESCENDING)])
    db.messages.create_index([("id", ASCENDING)], unique=True)
    db.messages.create_index([("conversation_id", ASCENDING), ("created_at", ASCENDING)])
    db.messages.create_index([("user_uid", ASCENDING), ("role", ASCENDING)])
    db.learning_activities.create_index([("user_uid", ASCENDING), ("created_at", DESCENDING)])
    db.contact_messages.create_index([("created_at", DESCENDING)])
    db.email_otps.create_index([("uid", ASCENDING)], unique=True)
    db.email_otps.create_index([("email", ASCENDING)])
    db.pending_signups.create_index([("uid", ASCENDING)], unique=True)
    db.pending_signups.create_index([("email", ASCENDING)])
    db.videos.create_index([("id", ASCENDING)], unique=True)
    db.videos.create_index([("user_uid", ASCENDING), ("created_at", DESCENDING)])
    db.teacher_sessions.create_index([("id", ASCENDING)], unique=True)
    db.teacher_sessions.create_index([("user_uid", ASCENDING), ("created_at", DESCENDING)])


def get_db() -> Iterator[Database]:
    """FastAPI dependency yielding the active MongoDB database."""
    yield get_database()
