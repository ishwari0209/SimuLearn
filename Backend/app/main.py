"""SimuLearn FastAPI application backed by MongoDB (PyMongo)."""

from __future__ import annotations

import uuid
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pymongo import ASCENDING, DESCENDING
from pymongo.database import Database
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from .core.db import ensure_study_plan_indexes
from .study_plan.router import limiter as study_plan_limiter, router as study_plan_router

from .ai_service import (
    detect_subject,
    generate_conversation_title,
    generate_tutor_reply,
    get_ai_mode,
)
from .auth import (
    AuthenticatedUser,
    create_local_token,
    get_current_firebase_or_local_user,
    get_current_user,
    hash_password,
    init_firebase,
    is_firebase_configured,
    is_firebase_credentials_loaded,
    mark_firebase_email_verified,
    verify_password,
)
from .config import get_settings
from .database import get_db, init_db, utc_now_iso
from .otp_service import consume_email_otp, get_email_otp_status, issue_email_otp, verify_email_otp
from .video_service import (
    build_explainer_prompt,
    create_scrimba_explainer,
    extract_embed_url,
    extract_error_message,
    get_scrimba_explainer,
    get_scrimba_transcript,
)
from .teacher_service import (
    AvatarUnavailableError,
    answer_student_question,
    create_heygen_session,
    create_heygen_v3_video,
    generate_teacher_lesson,
    get_heygen_avatar_config,
    get_heygen_v3_video,
    interrupt_heygen_session,
    send_heygen_ice,
    speak_heygen_text,
    start_heygen_session,
    stop_heygen_session,
)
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
    HeyGenIceRequest,
    HeyGenSessionActionRequest,
    HeyGenSessionCreateRequest,
    HeyGenSpeakRequest,
    HeyGenStartRequest,
    MessageOut,
    OtpSendResponse,
    OtpStatusResponse,
    OtpVerifyRequest,
    OtpVerifyResponse,
    TeacherAskRequest,
    TeacherAskResponse,
    TeacherLessonCreateRequest,
    TeacherProgressUpdate,
    TeacherQAEntry,
    TeacherSegmentOut,
    TeacherSessionResponse,
    UserProfileResponse,
    UserProfileUpdate,
    VideoCreateRequest,
    VideoItemResponse,
    VideoTranscriptResponse,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    await ensure_study_plan_indexes()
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
    application.state.limiter = study_plan_limiter
    application.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

    @application.exception_handler(AvatarUnavailableError)
    async def _handle_avatar_unavailable(request: Request, exc: AvatarUnavailableError):
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "detail": exc.detail,
                "fallback_mode": "classroom_voice",
                "fallback_reason": exc.fallback_reason,
            },
        )

    application.include_router(study_plan_router, prefix="/api/v1")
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
        email_verified=bool(doc.get("email_verified", True)),
        account_status=doc.get("account_status", "active"),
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
    *,
    verified_override: bool | None = None,
) -> dict:
    existing = db.users.find_one({"uid": current.uid})
    now = utc_now_iso()

    if existing:
        updates: dict = {}
        if overrides:
            if overrides.full_name:
                updates["full_name"] = overrides.full_name
            if overrides.grade_or_major:
                updates["grade_or_major"] = overrides.grade_or_major
            if overrides.learning_goal:
                updates["learning_goal"] = overrides.learning_goal
            if overrides.preferred_style:
                updates["preferred_style"] = overrides.preferred_style
        if verified_override is True or (current.email_verified is True and not existing.get("email_verified")):
            updates["email_verified"] = True
            updates["account_status"] = "active"
            updates.setdefault("verified_at", now)
        elif verified_override is False and "email_verified" not in existing:
            updates["email_verified"] = False
            updates["account_status"] = "pending_verification"
        if updates:
            updates["updated_at"] = now
            db.users.update_one({"uid": current.uid}, {"$set": updates})
            existing = db.users.find_one({"uid": current.uid})
        return existing

    existing_by_email = db.users.find_one({"email": current.email}) if current.email else None
    if existing_by_email and existing_by_email["uid"] != current.uid:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    is_verified = verified_override if verified_override is not None else (current.email_verified is not False)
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
        "email_verified": is_verified,
        "account_status": "active" if is_verified else "pending_verification",
        "created_at": now,
        "updated_at": now,
    }
    if is_verified:
        doc["verified_at"] = now
    db.users.insert_one(doc)
    if is_verified:
        _record_activity(
            db,
            current.uid,
            "session",
            "Joined SimuLearn",
            "Onboarding",
            "Created personalized student learning workspace.",
        )
    return doc


def _save_pending_signup(
    db: Database,
    current: AuthenticatedUser,
    overrides: FirebaseSyncRequest | None = None,
) -> dict:
    """Persist unverified signup details in pending_signups without creating an active db.users profile."""
    existing_by_email = db.users.find_one({"email": current.email}) if current.email else None
    if existing_by_email and existing_by_email["uid"] != current.uid:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    existing_pending = db.pending_signups.find_one({"uid": current.uid}) or {}
    now = utc_now_iso()
    doc = {
        "uid": current.uid,
        "email": current.email,
        "full_name": (
            (overrides.full_name if overrides and overrides.full_name else existing_pending.get("full_name"))
            or current.name
            or "Student"
        ),
        "grade_or_major": (
            (overrides.grade_or_major if overrides and overrides.grade_or_major else existing_pending.get("grade_or_major"))
            or "Undergraduate / Self-Learner"
        ),
        "learning_goal": (
            (overrides.learning_goal if overrides and overrides.learning_goal else existing_pending.get("learning_goal"))
            or "Master core concepts step by step"
        ),
        "preferred_style": (
            (overrides.preferred_style if overrides and overrides.preferred_style else existing_pending.get("preferred_style"))
            or "Step-by-step explanations"
        ),
        "avatar_url": current.picture or existing_pending.get("avatar_url", ""),
        "auth_provider": current.provider,
        "email_verified": False,
        "account_status": "PENDING_VERIFICATION",
        "created_at": existing_pending.get("created_at") or now,
        "updated_at": now,
    }
    db.pending_signups.replace_one({"uid": current.uid}, doc, upsert=True)
    return doc


def _activate_user_profile(db: Database, current: AuthenticatedUser) -> dict:
    """Create or activate a MongoDB student profile after OTP verification."""
    pending = db.pending_signups.find_one({"uid": current.uid})
    overrides = (
        FirebaseSyncRequest(
            full_name=pending.get("full_name"),
            grade_or_major=pending.get("grade_or_major"),
            learning_goal=pending.get("learning_goal"),
            preferred_style=pending.get("preferred_style"),
        )
        if pending
        else None
    )

    existing = db.users.find_one({"uid": current.uid})
    if not existing:
        doc = _ensure_user(db, current, overrides=overrides, verified_override=True)
        db.pending_signups.delete_one({"uid": current.uid})
        return doc

    now = utc_now_iso()
    was_pending = not bool(existing.get("email_verified"))
    updates = {
        "email_verified": True,
        "account_status": "active",
        "verified_at": now,
        "updated_at": now,
    }
    if overrides:
        if overrides.full_name:
            updates["full_name"] = overrides.full_name
        if overrides.grade_or_major:
            updates["grade_or_major"] = overrides.grade_or_major
        if overrides.learning_goal:
            updates["learning_goal"] = overrides.learning_goal
        if overrides.preferred_style:
            updates["preferred_style"] = overrides.preferred_style
    db.users.update_one({"uid": current.uid}, {"$set": updates})
    db.pending_signups.delete_one({"uid": current.uid})
    if was_pending:
        _record_activity(
            db,
            current.uid,
            "session",
            "Joined SimuLearn",
            "Onboarding",
            "Verified email and activated SimuLearn student profile.",
        )
    return db.users.find_one({"uid": current.uid})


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
    """Health, database backend, and service readiness check."""
    settings = get_settings()
    return {
        "status": "ok",
        "service": "SimuLearn API",
        "database": "mongodb",
        "database_name": settings.mongodb_db_name,
        "firebase_configured": is_firebase_configured(),
        "firebase_credentials_loaded": is_firebase_credentials_loaded(),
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


def _send_or_resend_otp(
    current: AuthenticatedUser,
    db: Database,
    payload: FirebaseSyncRequest | None = None,
) -> OtpSendResponse:
    if not current.email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A valid email address is required for verification.",
        )

    existing = db.users.find_one({"uid": current.uid})
    if current.email_verified is True or (existing and existing.get("email_verified") is True):
        _ensure_user(db, current, overrides=payload, verified_override=True)
        return OtpSendResponse(
            status="already_verified",
            account_status="ACTIVE",
            email=current.email,
            email_verified=True,
            expires_in_seconds=0,
            cooldown_seconds=0,
            message="Email is already verified.",
        )

    pending_doc = _save_pending_signup(db, current, overrides=payload)
    otp_meta = issue_email_otp(
        db,
        uid=current.uid,
        email=current.email,
        full_name=pending_doc.get("full_name") or current.name,
    )
    return OtpSendResponse(
        status="sent",
        account_status="PENDING_VERIFICATION",
        email=current.email,
        email_verified=False,
        expires_in_seconds=otp_meta["expires_in_seconds"],
        cooldown_seconds=otp_meta["cooldown_seconds"],
        message="Verification code sent to your email address.",
    )


@app.post("/api/auth/otp/send", response_model=OtpSendResponse)
def send_signup_otp(
    payload: FirebaseSyncRequest | None = None,
    current: AuthenticatedUser = Depends(get_current_firebase_or_local_user),
    db: Database = Depends(get_db),
):
    """Store PENDING_VERIFICATION signup state (outside users collection) and email a 6-digit OTP."""
    return _send_or_resend_otp(current, db, payload=payload)


@app.post("/api/auth/otp/resend", response_model=OtpSendResponse)
def resend_signup_otp(
    current: AuthenticatedUser = Depends(get_current_firebase_or_local_user),
    db: Database = Depends(get_db),
):
    """Resend a fresh 6-digit OTP after the 60-second cooldown."""
    return _send_or_resend_otp(current, db, payload=None)


@app.post("/api/auth/otp/verify", response_model=OtpVerifyResponse)
def verify_signup_otp(
    payload: OtpVerifyRequest,
    current: AuthenticatedUser = Depends(get_current_firebase_or_local_user),
    db: Database = Depends(get_db),
):
    """Verify the 6-digit OTP, mark Firebase email_verified=True, and create/activate the MongoDB profile."""
    existing = db.users.find_one({"uid": current.uid})
    if existing and existing.get("email_verified") is True:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email is already verified. Please log in.",
        )

    otp_hash = verify_email_otp(db, current.uid, payload.otp, delete_on_success=False)
    if current.auth_mode == "firebase":
        mark_firebase_email_verified(current.uid)
    if not consume_email_otp(db, current.uid, otp_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification code has already been used. Please request a new OTP.",
        )
    user_doc = _activate_user_profile(db, current)
    return OtpVerifyResponse(
        verified=True,
        message="Email verified! Your SimuLearn account is now active.",
        user=_doc_to_user(user_doc),
    )


@app.get("/api/auth/otp/status", response_model=OtpStatusResponse)
def get_otp_verification_status(
    current: AuthenticatedUser = Depends(get_current_firebase_or_local_user),
    db: Database = Depends(get_db),
):
    """Return remaining OTP expiry, resend cooldown, and verification attempts for the current session."""
    existing = db.users.find_one({"uid": current.uid})
    is_verified = bool(current.email_verified is True or (existing and existing.get("email_verified") is True))
    otp_status = get_email_otp_status(db, current.uid)
    return OtpStatusResponse(
        email=current.email,
        email_verified=is_verified,
        account_status="ACTIVE" if is_verified else "PENDING_VERIFICATION",
        has_active_otp=otp_status["has_active_otp"],
        cooldown_remaining=otp_status["cooldown_remaining"],
        expires_in_remaining=otp_status["expires_in_remaining"],
        attempts_remaining=otp_status["attempts_remaining"],
    )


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


def _doc_to_video(doc: dict) -> VideoItemResponse:
    return VideoItemResponse(
        id=doc["id"],
        user_uid=doc["user_uid"],
        topic=doc["topic"],
        title=doc.get("title") or doc["topic"],
        video_type=doc.get("video_type", "animated"),
        provider=doc.get("provider", "scrimba"),
        difficulty=doc.get("difficulty", "beginner"),
        language=doc.get("language", "en"),
        duration=doc.get("duration", "medium"),
        aspect_mode=doc.get("aspect_mode", "landscape"),
        status=doc.get("status", "generating"),
        scrimba_id=doc.get("scrimba_id"),
        url=doc.get("url"),
        embed_url=doc.get("embed_url"),
        video_url=doc.get("video_url"),
        description=doc.get("description"),
        duration_ms=int(doc.get("duration_ms") or 0),
        error_message=doc.get("error_message"),
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
        finished_at=doc.get("finished_at"),
    )


@app.post("/api/videos/generate", response_model=VideoItemResponse, status_code=status.HTTP_201_CREATED)
async def generate_educational_video(
    payload: VideoCreateRequest,
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Generate a narrated educational explainer video via Scrimba API and save metadata in MongoDB."""
    if payload.video_type == "ai_generated":
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="Realistic AI-generated video mode is coming soon. Please select Animated (Scrimba) to generate an explainer video now.",
        )

    _ensure_user(db, current)
    prompt = build_explainer_prompt(
        topic=payload.topic,
        difficulty=payload.difficulty,
        duration=payload.duration,
        notes=payload.notes,
    )
    scrimba_data = await create_scrimba_explainer(
        prompt=prompt,
        language=payload.language,
        mode=payload.aspect_mode,
        privacy="unlisted",
    )

    now = utc_now_iso()
    video_id = str(uuid.uuid4())
    raw_status = str(scrimba_data.get("status") or "generating").lower()
    normalized_status = raw_status if raw_status in ("generating", "ready", "failed") else "generating"

    doc = {
        "id": video_id,
        "user_uid": current.uid,
        "topic": payload.topic,
        "title": scrimba_data.get("title") or payload.topic,
        "video_type": "animated",
        "provider": "scrimba",
        "difficulty": payload.difficulty,
        "language": scrimba_data.get("language") or payload.language,
        "duration": payload.duration,
        "aspect_mode": scrimba_data.get("mode") or payload.aspect_mode,
        "status": normalized_status,
        "scrimba_id": scrimba_data.get("id"),
        "url": scrimba_data.get("url"),
        "embed_url": extract_embed_url(scrimba_data),
        "video_url": scrimba_data.get("video_url"),
        "description": scrimba_data.get("description") or scrimba_data.get("synopsis"),
        "duration_ms": int(scrimba_data.get("duration_ms") or 0),
        "error_message": extract_error_message(scrimba_data),
        "created_at": now,
        "updated_at": now,
        "finished_at": scrimba_data.get("finished_at"),
    }
    db.videos.insert_one(doc)
    _record_activity(
        db,
        current.uid,
        "video",
        doc["title"],
        "AI Video",
        f"Generated {payload.difficulty} animated explainer ({payload.language}).",
    )
    return _doc_to_video(doc)


@app.get("/api/videos", response_model=list[VideoItemResponse])
def list_user_videos(
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """List saved educational videos for the authenticated user."""
    _ensure_user(db, current)
    rows = list(db.videos.find({"user_uid": current.uid}).sort("created_at", DESCENDING).limit(50))
    return [_doc_to_video(row) for row in rows]


@app.get("/api/videos/{video_id}", response_model=VideoItemResponse)
async def get_video_status(
    video_id: str,
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Return video metadata, polling Scrimba and updating MongoDB while status is generating."""
    doc = db.videos.find_one({"id": video_id, "user_uid": current.uid})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found.")

    if doc.get("status") == "generating" and doc.get("scrimba_id"):
        scrimba_data = await get_scrimba_explainer(doc["scrimba_id"])
        raw_status = str(scrimba_data.get("status") or "generating").lower()
        normalized_status = raw_status if raw_status in ("generating", "ready", "failed") else "generating"
        updates = {
            "status": normalized_status,
            "title": scrimba_data.get("title") or doc.get("title") or doc["topic"],
            "url": scrimba_data.get("url") or doc.get("url"),
            "embed_url": extract_embed_url(scrimba_data) or doc.get("embed_url"),
            "video_url": scrimba_data.get("video_url") or doc.get("video_url"),
            "description": scrimba_data.get("description") or scrimba_data.get("synopsis") or doc.get("description"),
            "language": scrimba_data.get("language") or doc.get("language", "en"),
            "duration_ms": int(scrimba_data.get("duration_ms") or doc.get("duration_ms") or 0),
            "error_message": extract_error_message(scrimba_data),
            "finished_at": scrimba_data.get("finished_at") or doc.get("finished_at"),
            "updated_at": utc_now_iso(),
        }
        db.videos.update_one({"id": video_id, "user_uid": current.uid}, {"$set": updates})
        doc = db.videos.find_one({"id": video_id, "user_uid": current.uid})

    return _doc_to_video(doc)


@app.get("/api/videos/{video_id}/transcript", response_model=VideoTranscriptResponse)
async def get_video_transcript(
    video_id: str,
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Fetch narration transcript entries for a completed Scrimba explainer video."""
    doc = db.videos.find_one({"id": video_id, "user_uid": current.uid})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found.")
    if not doc.get("scrimba_id") or doc.get("status") != "ready":
        return VideoTranscriptResponse(video_id=video_id, entries=[])

    entries = await get_scrimba_transcript(doc["scrimba_id"])
    return VideoTranscriptResponse(video_id=video_id, entries=entries)


@app.delete("/api/videos/{video_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user_video(
    video_id: str,
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Delete a saved video entry owned by the authenticated student."""
    result = db.videos.delete_one({"id": video_id, "user_uid": current.uid})
    if result.deleted_count == 0:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found.")


def _doc_to_teacher_session(doc: dict) -> TeacherSessionResponse:
    return TeacherSessionResponse(
        id=doc["id"],
        user_uid=doc["user_uid"],
        topic=doc["topic"],
        title=doc.get("title") or doc["topic"],
        overview=doc.get("overview", ""),
        key_terms=list(doc.get("key_terms") or []),
        difficulty=doc.get("difficulty", "beginner"),
        language=doc.get("language", "en"),
        duration=doc.get("duration", "medium"),
        avatar_id=doc.get("avatar_id", "e0e84faea390465896db75a83be45085"),
        avatar_name=doc.get("avatar_name", "Annie"),
        avatar_gender=doc.get("avatar_gender", ""),
        avatar_voice_id=doc.get("avatar_voice_id", ""),
        avatar_preview_image=doc.get("avatar_preview_image", ""),
        avatar_preview_video=doc.get("avatar_preview_video", ""),
        status=doc.get("status", "ready"),
        current_segment_index=int(doc.get("current_segment_index") or 0),
        segments=[TeacherSegmentOut(**seg) for seg in (doc.get("segments") or [])],
        qa_history=[TeacherQAEntry(**item) for item in (doc.get("qa_history") or [])],
        rendered_video_id=doc.get("rendered_video_id"),
        rendered_video_status=doc.get("rendered_video_status"),
        rendered_video_url=doc.get("rendered_video_url"),
        rendered_video_error=doc.get("rendered_video_error"),
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
    )


@app.post("/api/teacher/lessons", response_model=TeacherSessionResponse, status_code=status.HTTP_201_CREATED)
async def create_teacher_lesson(
    payload: TeacherLessonCreateRequest,
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Generate a structured Gemini classroom lesson and save the interactive session in MongoDB."""
    _ensure_user(db, current)
    lesson = await generate_teacher_lesson(
        topic=payload.topic,
        difficulty=payload.difficulty,
        language=payload.language,
        duration=payload.duration,
        avatar_name=payload.avatar_name,
        instructions=payload.instructions,
    )

    now = utc_now_iso()
    session_id = str(uuid.uuid4())
    doc = {
        "id": session_id,
        "user_uid": current.uid,
        "topic": payload.topic,
        "title": lesson["title"],
        "overview": lesson["overview"],
        "key_terms": lesson["key_terms"],
        "difficulty": payload.difficulty,
        "language": payload.language,
        "duration": payload.duration,
        "avatar_id": payload.avatar_id,
        "avatar_name": payload.avatar_name,
        "avatar_gender": payload.avatar_gender or "",
        "avatar_voice_id": payload.avatar_voice_id or "",
        "avatar_preview_image": payload.avatar_preview_image or "",
        "avatar_preview_video": payload.avatar_preview_video or "",
        "status": "ready",
        "current_segment_index": 0,
        "segments": lesson["segments"],
        "qa_history": [],
        "created_at": now,
        "updated_at": now,
    }
    db.teacher_sessions.insert_one(doc)
    _record_activity(
        db,
        current.uid,
        "teacher",
        doc["title"],
        "AI Virtual Teacher",
        f"Started {payload.difficulty} classroom session with {payload.avatar_name}.",
    )
    return _doc_to_teacher_session(doc)


@app.get("/api/teacher/lessons", response_model=list[TeacherSessionResponse])
def list_teacher_lessons(
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """List saved AI Virtual Teacher sessions owned by the authenticated student."""
    _ensure_user(db, current)
    rows = list(db.teacher_sessions.find({"user_uid": current.uid}).sort("created_at", DESCENDING).limit(40))
    return [_doc_to_teacher_session(r) for r in rows]


@app.get("/api/teacher/lessons/{session_id}", response_model=TeacherSessionResponse)
def get_teacher_lesson(
    session_id: str,
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Retrieve a saved AI Virtual Teacher classroom session with Q&A history and segment position."""
    doc = db.teacher_sessions.find_one({"id": session_id, "user_uid": current.uid})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Classroom session not found.")
    return _doc_to_teacher_session(doc)


@app.patch("/api/teacher/lessons/{session_id}/progress", response_model=TeacherSessionResponse)
def update_teacher_lesson_progress(
    session_id: str,
    payload: TeacherProgressUpdate,
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Persist current segment index and playback state for resuming the classroom lesson."""
    doc = db.teacher_sessions.find_one({"id": session_id, "user_uid": current.uid})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Classroom session not found.")

    segments = doc.get("segments") or []
    max_idx = max(0, len(segments) - 1)
    clamped_idx = min(payload.current_segment_index, max_idx)
    db.teacher_sessions.update_one(
        {"id": session_id, "user_uid": current.uid},
        {
            "$set": {
                "current_segment_index": clamped_idx,
                "status": payload.status,
                "updated_at": utc_now_iso(),
            }
        },
    )
    updated = db.teacher_sessions.find_one({"id": session_id, "user_uid": current.uid})
    return _doc_to_teacher_session(updated)


@app.post("/api/teacher/lessons/{session_id}/ask", response_model=TeacherAskResponse)
async def ask_teacher_question(
    session_id: str,
    payload: TeacherAskRequest,
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Answer a student's live question in context and persist Q&A history in MongoDB."""
    doc = db.teacher_sessions.find_one({"id": session_id, "user_uid": current.uid})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Classroom session not found.")

    reply = await answer_student_question(
        session_doc=doc,
        question=payload.question,
        current_segment_index=payload.current_segment_index,
    )
    now = utc_now_iso()
    entry = {
        "id": str(uuid.uuid4()),
        "segment_index": payload.current_segment_index,
        "question": payload.question.strip(),
        "answer": reply["answer"],
        "resume_line": reply["resume_line"],
        "diagram_note": reply["diagram_note"],
        "created_at": now,
    }
    db.teacher_sessions.update_one(
        {"id": session_id, "user_uid": current.uid},
        {
            "$push": {"qa_history": entry},
            "$set": {
                "current_segment_index": payload.current_segment_index,
                "updated_at": now,
            },
        },
    )
    updated = db.teacher_sessions.find_one({"id": session_id, "user_uid": current.uid})
    return TeacherAskResponse(
        entry=TeacherQAEntry(**entry),
        qa_history=[TeacherQAEntry(**item) for item in (updated.get("qa_history") or [])],
    )


@app.delete("/api/teacher/lessons/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_teacher_lesson(
    session_id: str,
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Delete a saved AI Virtual Teacher session owned by the student."""
    result = db.teacher_sessions.delete_one({"id": session_id, "user_uid": current.uid})
    if result.deleted_count == 0:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Classroom session not found.")


@app.post("/api/teacher/lessons/{session_id}/render-video", response_model=TeacherSessionResponse)
async def render_teacher_lesson_video(
    session_id: str,
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Render an avatar lip-sync lecture MP4 via HeyGen v3 /v3/videos using the lesson script."""
    doc = db.teacher_sessions.find_one({"id": session_id, "user_uid": current.uid})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Classroom session not found.")

    script = " ".join(
        str(seg.get("spoken_script") or "").strip()
        for seg in (doc.get("segments") or [])
        if seg.get("spoken_script")
    ).strip()
    if not script:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Lesson has no spoken script to render.")

    data = await create_heygen_v3_video(
        avatar_id=doc.get("avatar_id") or "e0e84faea390465896db75a83be45085",
        script=script,
        title=doc.get("title") or doc["topic"],
        voice_id=doc.get("avatar_voice_id") or None,
    )
    video_id = data.get("video_id") or data.get("id")
    status_val = str(data.get("status") or "pending").lower()
    db.teacher_sessions.update_one(
        {"id": session_id, "user_uid": current.uid},
        {
            "$set": {
                "rendered_video_id": video_id,
                "rendered_video_status": status_val,
                "rendered_video_url": data.get("video_url"),
                "rendered_video_error": None,
                "updated_at": utc_now_iso(),
            }
        },
    )
    updated = db.teacher_sessions.find_one({"id": session_id, "user_uid": current.uid})
    return _doc_to_teacher_session(updated)


@app.get("/api/teacher/lessons/{session_id}/video-status", response_model=TeacherSessionResponse)
async def poll_teacher_lesson_video(
    session_id: str,
    current: AuthenticatedUser = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Poll HeyGen v3 /v3/videos/{video_id} and persist rendered MP4 URL when completed."""
    doc = db.teacher_sessions.find_one({"id": session_id, "user_uid": current.uid})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Classroom session not found.")
    vid = doc.get("rendered_video_id")
    if not vid:
        return _doc_to_teacher_session(doc)

    if doc.get("rendered_video_status") not in ("completed", "failed", "cancelled"):
        data = await get_heygen_v3_video(vid)
        db.teacher_sessions.update_one(
            {"id": session_id, "user_uid": current.uid},
            {
                "$set": {
                    "rendered_video_status": str(data.get("status") or "processing").lower(),
                    "rendered_video_url": data.get("video_url") or doc.get("rendered_video_url"),
                    "rendered_video_error": data.get("failure_message"),
                    "updated_at": utc_now_iso(),
                }
            },
        )
        doc = db.teacher_sessions.find_one({"id": session_id, "user_uid": current.uid})

    return _doc_to_teacher_session(doc)


@app.get("/api/teacher/avatar/config")
async def get_avatar_config(current: AuthenticatedUser = Depends(get_current_user)):
    """Return HeyGen streaming avatar readiness and available avatars without exposing secrets."""
    return await get_heygen_avatar_config()


@app.post("/api/teacher/avatar/session")
async def create_avatar_stream_session(
    payload: HeyGenSessionCreateRequest,
    current: AuthenticatedUser = Depends(get_current_user),
):
    """Initialize a HeyGen/LiveAvatar streaming session server-side."""
    return await create_heygen_session(
        avatar_id=payload.avatar_id,
        quality=payload.quality,
        voice_id=payload.voice_id,
        language=payload.language,
    )


@app.post("/api/teacher/avatar/start")
async def start_avatar_stream(
    payload: HeyGenStartRequest,
    current: AuthenticatedUser = Depends(get_current_user),
):
    """Complete WebRTC SDP handshake with HeyGen."""
    return await start_heygen_session(session_id=payload.session_id, sdp=payload.sdp)


@app.post("/api/teacher/avatar/ice")
async def send_avatar_ice_candidate(
    payload: HeyGenIceRequest,
    current: AuthenticatedUser = Depends(get_current_user),
):
    """Forward WebRTC ICE candidate to HeyGen."""
    return await send_heygen_ice(session_id=payload.session_id, candidate=payload.candidate)


@app.post("/api/teacher/avatar/speak")
async def speak_avatar_stream(
    payload: HeyGenSpeakRequest,
    current: AuthenticatedUser = Depends(get_current_user),
):
    """Send spoken script to the active HeyGen streaming avatar."""
    return await speak_heygen_text(
        session_id=payload.session_id,
        text=payload.text,
        task_type=payload.task_type,
    )


@app.post("/api/teacher/avatar/interrupt")
async def interrupt_avatar_stream(
    payload: HeyGenSessionActionRequest,
    current: AuthenticatedUser = Depends(get_current_user),
):
    """Immediately interrupt the active HeyGen avatar speech for student barge-in."""
    return await interrupt_heygen_session(session_id=payload.session_id)


@app.post("/api/teacher/avatar/stop")
async def stop_avatar_stream(
    payload: HeyGenSessionActionRequest,
    current: AuthenticatedUser = Depends(get_current_user),
):
    """Close and clean up an active HeyGen streaming avatar session."""
    return await stop_heygen_session(session_id=payload.session_id)
