"""SimuLearn FastAPI application backed by MongoDB (PyMongo)."""

from __future__ import annotations

import uuid
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pymongo import ASCENDING, DESCENDING
from pymongo.database import Database

from .ai_service import (
    detect_subject,
    generate_conversation_title,
    generate_tutor_reply,
    get_ai_mode,
)
from .auth import (
    AuthenticatedUser,
    create_local_token,
    get_current_user,
    hash_password,
    init_firebase,
    is_firebase_configured,
    verify_password,
)
from .config import get_settings
from .database import get_db, init_db, utc_now_iso
from .schemas import (
    ActivityItem,
    AuthTokenResponse,
    ChatMessageCreate,
    ChatResponse,
    ContactRequest,
    ContactResponse,
    ConversationCreate,
    ConversationDetail,
    ConversationSummary,
    DashboardOverviewResponse,
    DashboardStats,
    DemoGoogleRequest,
    DemoLoginRequest,
    DemoRegisterRequest,
    FirebaseSyncRequest,
    MessageOut,
    UserProfileResponse,
    UserProfileUpdate,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    init_firebase()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    application = FastAPI(
        title="SimuLearn API",
        version="1.0.0",
        description="Backend API for SimuLearn AI-Powered Learning Platform (MongoDB)",
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    return application


app = create_app()


def _doc_to_user(doc: dict) -> UserProfileResponse:
    return UserProfileResponse(
        uid=doc["uid"],
        email=doc["email"],
        full_name=doc["full_name"],
        grade_or_major=doc["grade_or_major"],
        learning_goal=doc["learning_goal"],
        preferred_style=doc["preferred_style"],
        avatar_url=doc.get("avatar_url", ""),
        auth_provider=doc["auth_provider"],
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
    )


def _record_activity(
    db: Database,
    user_uid: str,
    activity_type: str,
    title: str,
    subject: str,
    summary: str,
) -> None:
    db.learning_activities.insert_one(
        {
            "id": str(uuid.uuid4()),
            "user_uid": user_uid,
            "activity_type": activity_type,
            "title": title,
            "subject": subject,
            "summary": summary,
            "created_at": utc_now_iso(),
        }
    )


def _ensure_user(
    db: Database,
    current: AuthenticatedUser,
    overrides: FirebaseSyncRequest | None = None,
) -> dict:
    existing = db.users.find_one({"uid": current.uid})
    now = utc_now_iso()

    if existing:
        if overrides:
            updates: dict = {}
            if overrides.full_name:
                updates["full_name"] = overrides.full_name
            if overrides.grade_or_major:
                updates["grade_or_major"] = overrides.grade_or_major
            if overrides.learning_goal:
                updates["learning_goal"] = overrides.learning_goal
            if overrides.preferred_style:
                updates["preferred_style"] = overrides.preferred_style
            if updates:
                updates["updated_at"] = now
                db.users.update_one({"uid": current.uid}, {"$set": updates})
                existing = db.users.find_one({"uid": current.uid})
        return existing

    doc = {
        "uid": current.uid,
        "email": current.email,
        "full_name": (overrides.full_name if overrides and overrides.full_name else current.name) or "Student",
        "grade_or_major": (
            overrides.grade_or_major
            if overrides and overrides.grade_or_major
            else "Undergraduate / Self-Learner"
        ),
        "learning_goal": (
            overrides.learning_goal
            if overrides and overrides.learning_goal
            else "Master core concepts step by step"
        ),
        "preferred_style": (
            overrides.preferred_style
            if overrides and overrides.preferred_style
            else "Step-by-step explanations"
        ),
        "avatar_url": current.picture,
        "auth_provider": current.provider,
        "password_hash": "",
        "created_at": now,
        "updated_at": now,
    }
    db.users.insert_one(doc)
    _record_activity(
        db,
        current.uid,
        "session",
        "Joined SimuLearn",
        "Onboarding",
        "Created personalized student learning workspace.",
    )
    return doc


def _list_conversation_summaries(db: Database, user_uid: str, limit: int = 50) -> list[ConversationSummary]:
    convs = list(
        db.conversations.find({"user_uid": user_uid}).sort("updated_at", DESCENDING).limit(limit)
    )
    summaries: list[ConversationSummary] = []

    for conv in convs:
        msg_count = db.messages.count_documents({"conversation_id": conv["id"]})
        last_msg = db.messages.find_one(
            {"conversation_id": conv["id"]},
            sort=[("created_at", DESCENDING)],
        )
        preview = (last_msg["content"] if last_msg else "").replace("\n", " ").strip()
        if len(preview) > 95:
            preview = preview[:92].rstrip() + "..."
        summaries.append(
            ConversationSummary(
                id=conv["id"],
                title=conv["title"],
                subject=conv["subject"],
                message_count=msg_count,
                last_message_preview=preview or "No messages yet",
                created_at=conv["created_at"],
                updated_at=conv["updated_at"],
            )
        )
    return summaries


@app.get("/api/health")
def health_check():
    """Health, database backend, and AI capability check."""
    settings = get_settings()
    return {
        "status": "ok",
        "service": "SimuLearn API",
        "database": "mongodb",
        "database_name": settings.mongodb_db_name,
        "firebase_configured": is_firebase_configured(),
        "demo_auth_enabled": settings.allow_demo_auth,
        "ai_mode": get_ai_mode(),
    }


@app.post("/api/contact", response_model=ContactResponse, status_code=status.HTTP_201_CREATED)
def submit_contact_form(payload: ContactRequest, db: Database = Depends(get_db)):
    """Store a public contact inquiry in MongoDB."""
    inquiry_id = str(uuid.uuid4())
    db.contact_messages.insert_one(
        {
            "id": inquiry_id,
            "name": payload.name.strip(),
            "email": payload.email,
            "subject": payload.subject.strip(),
            "message": payload.message.strip(),
            "created_at": utc_now_iso(),
        }
    )
    return ContactResponse(
        id=inquiry_id,
        status="received",
        message="Thank you for reaching out! Our SimuLearn academic support team will reply shortly.",
    )


@app.post("/api/auth/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def demo_register(payload: DemoRegisterRequest, db: Database = Depends(get_db)):
    """Local dev email/password registration when Firebase client config is not set."""
    if not get_settings().allow_demo_auth:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Local registration is disabled.")

    if db.users.find_one({"email": payload.email}):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists.")

    uid = f"local-{uuid.uuid4().hex[:16]}"
    now = utc_now_iso()
    doc = {
        "uid": uid,
        "email": payload.email,
        "full_name": payload.full_name.strip(),
        "grade_or_major": payload.grade_or_major.strip(),
        "learning_goal": payload.learning_goal.strip(),
        "preferred_style": "Step-by-step explanations",
        "avatar_url": "",
        "auth_provider": "password",
        "password_hash": hash_password(payload.password),
        "created_at": now,
        "updated_at": now,
    }
    db.users.insert_one(doc)
    _record_activity(
        db,
        uid,
        "session",
        "Created SimuLearn Account",
        "Onboarding",
        f"Registered as {payload.grade_or_major.strip()}",
    )

    token = create_local_token(uid=doc["uid"], email=doc["email"], name=doc["full_name"], provider="password")
    return AuthTokenResponse(access_token=token, auth_mode="local-dev", user=_doc_to_user(doc))


@app.post("/api/auth/login", response_model=AuthTokenResponse)
def demo_login(payload: DemoLoginRequest, db: Database = Depends(get_db)):
    """Local dev email/password login."""
    if not get_settings().allow_demo_auth:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Local login is disabled.")

    user = db.users.find_one({"email": payload.email})
    if not user or not user.get("password_hash") or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")

    token = create_local_token(uid=user["uid"], email=user["email"], name=user["full_name"], provider="password")
    return AuthTokenResponse(access_token=token, auth_mode="local-dev", user=_doc_to_user(user))


@app.post("/api/auth/google-demo", response_model=AuthTokenResponse)
def demo_google_login(payload: DemoGoogleRequest, db: Database = Depends(get_db)):
    """Local dev simulated Google Sign-In when Firebase client keys are not configured."""
    if not get_settings().allow_demo_auth:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Local Google demo sign-in is disabled.")

    user = db.users.find_one({"email": payload.email})
    if not user:
        uid = f"google-demo-{uuid.uuid4().hex[:12]}"
        now = utc_now_iso()
        user = {
            "uid": uid,
            "email": payload.email,
            "full_name": payload.full_name.strip(),
            "grade_or_major": "Undergraduate / Self-Learner",
            "learning_goal": "Explore AI-guided learning",
            "preferred_style": "Step-by-step explanations",
            "avatar_url": "",
            "auth_provider": "google",
            "password_hash": "",
            "created_at": now,
            "updated_at": now,
        }
        db.users.insert_one(user)
        _record_activity(
            db,
            uid,
            "session",
            "Signed in with Google",
            "Onboarding",
            "Connected Google student profile to SimuLearn.",
        )

    token = create_local_token(uid=user["uid"], email=user["email"], name=user["full_name"], provider="google")
    return AuthTokenResponse(access_token=token, auth_mode="local-dev", user=_doc_to_user(user))


@app.post("/api/auth/sync", response_model=UserProfileResponse)
def sync_firebase_user(
    payload: FirebaseSyncRequest,
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Sync a verified Firebase user profile with MongoDB."""
    user = _ensure_user(db, current, overrides=payload)
    return _doc_to_user(user)


@app.get("/api/users/me", response_model=UserProfileResponse)
def get_my_profile(
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Return the authenticated student's profile."""
    user = _ensure_user(db, current)
    return _doc_to_user(user)


@app.put("/api/users/me", response_model=UserProfileResponse)
def update_my_profile(
    payload: UserProfileUpdate,
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Update student profile and learning preferences."""
    user = _ensure_user(db, current)
    updates: dict = {"updated_at": utc_now_iso()}

    if payload.full_name:
        updates["full_name"] = payload.full_name.strip()
    if payload.grade_or_major:
        updates["grade_or_major"] = payload.grade_or_major.strip()
    if payload.learning_goal:
        updates["learning_goal"] = payload.learning_goal.strip()
    if payload.preferred_style:
        updates["preferred_style"] = payload.preferred_style.strip()
    if payload.avatar_url is not None:
        updates["avatar_url"] = payload.avatar_url.strip()

    db.users.update_one({"uid": current.uid}, {"$set": updates})
    updated = db.users.find_one({"uid": current.uid})

    _record_activity(
        db,
        current.uid,
        "profile_updated",
        "Updated Learning Profile",
        "Settings",
        f"Preferred tutor style set to {updated['preferred_style']}.",
    )
    return _doc_to_user(updated)


@app.get("/api/dashboard", response_model=DashboardOverviewResponse)
def get_dashboard_overview(
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Return personalized dashboard overview, stats, and recent learning activity."""
    user = _ensure_user(db, current)

    q_count = db.messages.count_documents({"user_uid": current.uid, "role": "user"})
    conv_count = db.conversations.count_documents({"user_uid": current.uid})
    subjects_count = len(db.conversations.distinct("subject", {"user_uid": current.uid}))

    activity_rows = list(
        db.learning_activities.find({"user_uid": current.uid})
        .sort("created_at", DESCENDING)
        .limit(8)
    )
    recent_conversations = _list_conversation_summaries(db, current.uid, limit=4)
    weekly_progress = min(100, 15 + q_count * 12 + conv_count * 8) if q_count > 0 else 10

    activities = [
        ActivityItem(
            id=r["id"],
            activity_type=r["activity_type"],
            title=r["title"],
            subject=r["subject"],
            summary=r["summary"],
            created_at=r["created_at"],
        )
        for r in activity_rows
    ]

    return DashboardOverviewResponse(
        user=_doc_to_user(user),
        stats=DashboardStats(
            total_questions=q_count,
            total_conversations=conv_count,
            subjects_explored=subjects_count,
            weekly_goal_progress=weekly_progress,
        ),
        recent_activities=activities,
        recent_conversations=recent_conversations,
        suggested_prompts=[
            "Explain derivatives intuitively with a step-by-step calculus example",
            "How does Newton's Second Law apply to real-world motion?",
            "Break down Binary Search and Big-O time complexity",
            "Walk me through the light-dependent reactions of photosynthesis",
        ],
        ai_mode=get_ai_mode(),
        firebase_configured=is_firebase_configured(),
    )


@app.get("/api/chat/conversations", response_model=list[ConversationSummary])
def list_conversations(
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """List all chat conversations for the authenticated student."""
    _ensure_user(db, current)
    return _list_conversation_summaries(db, current.uid)


@app.post("/api/chat/conversations", response_model=ConversationDetail, status_code=status.HTTP_201_CREATED)
def create_conversation(
    payload: ConversationCreate,
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Create a new empty study conversation."""
    _ensure_user(db, current)
    conv_id = str(uuid.uuid4())
    now = utc_now_iso()
    conv = {
        "id": conv_id,
        "user_uid": current.uid,
        "title": payload.title.strip(),
        "subject": payload.subject.strip(),
        "created_at": now,
        "updated_at": now,
    }
    db.conversations.insert_one(conv)
    return ConversationDetail(
        id=conv["id"],
        title=conv["title"],
        subject=conv["subject"],
        created_at=conv["created_at"],
        updated_at=conv["updated_at"],
        messages=[],
    )


@app.get("/api/chat/conversations/{conversation_id}", response_model=ConversationDetail)
def get_conversation_detail(
    conversation_id: str,
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Return a single conversation and its full message history."""
    conv = db.conversations.find_one({"id": conversation_id, "user_uid": current.uid})
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")

    msg_rows = list(
        db.messages.find({"conversation_id": conversation_id}).sort("created_at", ASCENDING)
    )

    return ConversationDetail(
        id=conv["id"],
        title=conv["title"],
        subject=conv["subject"],
        created_at=conv["created_at"],
        updated_at=conv["updated_at"],
        messages=[
            MessageOut(
                id=m["id"],
                conversation_id=m["conversation_id"],
                role=m["role"],
                content=m["content"],
                provider=m.get("provider") or "simulearn-tutor",
                created_at=m["created_at"],
            )
            for m in msg_rows
        ],
    )


@app.delete("/api/chat/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(
    conversation_id: str,
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Delete a conversation and its messages owned by the student."""
    result = db.conversations.delete_one({"id": conversation_id, "user_uid": current.uid})
    if result.deleted_count == 0:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")
    db.messages.delete_many({"conversation_id": conversation_id})


@app.post("/api/chat/send", response_model=ChatResponse)
async def send_chat_message(
    payload: ChatMessageCreate,
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Send an academic question, preserve conversation context, and return AI response."""
    question = payload.message.strip()
    if not question:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Message cannot be empty.")

    user = _ensure_user(db, current)

    if payload.conversation_id:
        conv = db.conversations.find_one(
            {"id": payload.conversation_id, "user_uid": current.uid}
        )
        if not conv:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")
    else:
        now = utc_now_iso()
        conv = {
            "id": str(uuid.uuid4()),
            "user_uid": current.uid,
            "title": generate_conversation_title(question),
            "subject": payload.subject.strip() if payload.subject else detect_subject(question),
            "created_at": now,
            "updated_at": now,
        }
        db.conversations.insert_one(conv)

    user_msg = {
        "id": str(uuid.uuid4()),
        "conversation_id": conv["id"],
        "user_uid": current.uid,
        "role": "user",
        "content": question,
        "provider": "student",
        "created_at": utc_now_iso(),
    }
    db.messages.insert_one(user_msg)

    history_rows = list(
        db.messages.find({"conversation_id": conv["id"]}).sort("created_at", ASCENDING)
    )
    history = [{"role": r["role"], "content": r["content"]} for r in history_rows]

    ai_text, provider_mode = await generate_tutor_reply(history, user)

    ai_ts = utc_now_iso()
    ai_msg = {
        "id": str(uuid.uuid4()),
        "conversation_id": conv["id"],
        "user_uid": current.uid,
        "role": "assistant",
        "content": ai_text,
        "provider": provider_mode,
        "created_at": ai_ts,
    }
    db.messages.insert_one(ai_msg)
    db.conversations.update_one({"id": conv["id"]}, {"$set": {"updated_at": ai_ts}})
    _record_activity(
        db,
        current.uid,
        "chat",
        conv["title"],
        conv["subject"],
        question[:110],
    )

    return ChatResponse(
        conversation_id=conv["id"],
        conversation_title=conv["title"],
        subject=conv["subject"],
        user_message=MessageOut(
            id=user_msg["id"],
            conversation_id=user_msg["conversation_id"],
            role="user",
            content=user_msg["content"],
            provider=user_msg["provider"],
            created_at=user_msg["created_at"],
        ),
        assistant_message=MessageOut(
            id=ai_msg["id"],
            conversation_id=ai_msg["conversation_id"],
            role="assistant",
            content=ai_msg["content"],
            provider=ai_msg["provider"],
            created_at=ai_msg["created_at"],
        ),
        ai_mode=provider_mode,
    )
