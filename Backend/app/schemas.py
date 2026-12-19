"""Pydantic schemas for request validation and API responses."""

from __future__ import annotations

from typing import Literal, Optional
from pydantic import BaseModel, Field, field_validator


def _validate_email(value: str) -> str:
    cleaned = value.strip().lower()
    if "@" not in cleaned or "." not in cleaned.split("@")[-1]:
        raise ValueError("Please provide a valid email address.")
    return cleaned


class DemoRegisterRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=120)
    password: str = Field(..., min_length=6, max_length=128)
    full_name: str = Field(..., min_length=2, max_length=80)
    grade_or_major: str = Field(default="Undergraduate / Self-Learner", min_length=2, max_length=100)
    learning_goal: str = Field(default="Understand concepts deeply and ace exams", min_length=2, max_length=200)

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return _validate_email(v)


class DemoLoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=120)
    password: str = Field(..., min_length=6, max_length=128)

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return _validate_email(v)


class DemoGoogleRequest(BaseModel):
    email: str = Field(default="alex.student@simulearn.edu", min_length=5, max_length=120)
    full_name: str = Field(default="Alex Rivera", min_length=2, max_length=80)

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return _validate_email(v)


class FirebaseSyncRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, max_length=80)
    grade_or_major: Optional[str] = Field(default=None, max_length=100)
    learning_goal: Optional[str] = Field(default=None, max_length=200)
    preferred_style: Optional[str] = Field(default=None, max_length=80)


class UserProfileResponse(BaseModel):
    uid: str
    email: str
    full_name: str
    grade_or_major: str
    learning_goal: str
    preferred_style: str
    avatar_url: str = ""
    auth_provider: str
    email_verified: bool = True
    account_status: str = "active"
    created_at: str
    updated_at: str


class OtpSendResponse(BaseModel):
    status: Literal["sent", "already_verified"]
    account_status: Literal["PENDING_VERIFICATION", "ACTIVE"] = "PENDING_VERIFICATION"
    email: str
    email_verified: bool = False
    expires_in_seconds: int = 300
    cooldown_seconds: int = 60
    message: str


class OtpVerifyRequest(BaseModel):
    otp: str = Field(..., min_length=6, max_length=6)

    @field_validator("otp")
    @classmethod
    def check_otp(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned.isdigit() or len(cleaned) != 6:
            raise ValueError("Please enter a valid 6-digit numeric verification code.")
        return cleaned


class OtpVerifyResponse(BaseModel):
    verified: bool
    message: str
    user: UserProfileResponse


class OtpStatusResponse(BaseModel):
    email: str
    email_verified: bool
    account_status: Literal["PENDING_VERIFICATION", "ACTIVE"] = "PENDING_VERIFICATION"
    has_active_otp: bool
    cooldown_remaining: int
    expires_in_remaining: int
    attempts_remaining: int


class UserProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=80)
    grade_or_major: Optional[str] = Field(default=None, min_length=2, max_length=100)
    learning_goal: Optional[str] = Field(default=None, min_length=2, max_length=200)
    preferred_style: Optional[str] = Field(default=None, min_length=2, max_length=80)
    avatar_url: Optional[str] = Field(default=None, max_length=300)


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    auth_mode: Literal["firebase", "local-dev"]
    user: UserProfileResponse


class ConversationCreate(BaseModel):
    title: str = Field(default="New Study Session", min_length=1, max_length=120)
    subject: str = Field(default="General", min_length=1, max_length=60)


class ConversationSummary(BaseModel):
    id: str
    title: str
    subject: str
    message_count: int
    last_message_preview: str
    created_at: str
    updated_at: str


class MessageOut(BaseModel):
    id: str
    conversation_id: str
    role: Literal["user", "assistant"]
    content: str
    provider: str
    created_at: str


class ConversationDetail(BaseModel):
    id: str
    title: str
    subject: str
    created_at: str
    updated_at: str
    messages: list[MessageOut]


class ChatMessageCreate(BaseModel):
    conversation_id: Optional[str] = None
    message: str = Field(..., min_length=1, max_length=4000)
    subject: Optional[str] = Field(default=None, max_length=60)


class ChatResponse(BaseModel):
    conversation_id: str
    conversation_title: str
    subject: str
    user_message: MessageOut
    assistant_message: MessageOut
    ai_mode: str


class ActivityItem(BaseModel):
    id: str
    activity_type: str
    title: str
    subject: str
    summary: str
    created_at: str


class DashboardStats(BaseModel):
    total_questions: int
    total_conversations: int
    subjects_explored: int
    weekly_goal_progress: int


class DashboardOverviewResponse(BaseModel):
    user: UserProfileResponse
    stats: DashboardStats
    recent_activities: list[ActivityItem]
    recent_conversations: list[ConversationSummary]
    suggested_prompts: list[str]
    ai_mode: str
    firebase_configured: bool


class ContactRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    email: str = Field(..., min_length=5, max_length=120)
    subject: str = Field(..., min_length=2, max_length=120)
    message: str = Field(..., min_length=10, max_length=2000)

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return _validate_email(v)


class ContactResponse(BaseModel):
    id: str
    status: str
    message: str


class VideoCreateRequest(BaseModel):
    topic: str = Field(..., min_length=3, max_length=500)
    video_type: Literal["animated", "ai_generated"] = "animated"
    difficulty: Literal["beginner", "intermediate", "advanced"] = "beginner"
    language: str = Field(default="en", min_length=2, max_length=15)
    duration: Literal["short", "medium", "long"] = "medium"
    aspect_mode: Literal["landscape", "portrait", "square"] = "landscape"
    notes: Optional[str] = Field(default=None, max_length=1000)

    @field_validator("topic")
    @classmethod
    def check_topic(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 3:
            raise ValueError("Please enter a topic of at least 3 characters.")
        return cleaned

    @field_validator("language")
    @classmethod
    def check_language(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            return "en"
        return cleaned


class VideoItemResponse(BaseModel):
    id: str
    user_uid: str
    topic: str
    title: str
    video_type: Literal["animated", "ai_generated"]
    provider: str
    difficulty: str
    language: str
    duration: str
    aspect_mode: str
    status: Literal["generating", "ready", "failed"]
    scrimba_id: Optional[str] = None
    url: Optional[str] = None
    embed_url: Optional[str] = None
    video_url: Optional[str] = None
    description: Optional[str] = None
    duration_ms: int = 0
    error_message: Optional[str] = None
    created_at: str
    updated_at: str
    finished_at: Optional[str] = None


class VideoTranscriptResponse(BaseModel):
    video_id: str
    entries: list[dict]


class TeacherLessonCreateRequest(BaseModel):
    topic: str = Field(..., min_length=3, max_length=500)
    instructions: Optional[str] = Field(default=None, max_length=1000)
    difficulty: Literal["beginner", "intermediate", "advanced"] = "beginner"
    language: str = Field(default="en", min_length=2, max_length=15)
    duration: Literal["short", "medium", "long"] = "medium"
    avatar_id: str = Field(default="e0e84faea390465896db75a83be45085", min_length=2, max_length=120)
    avatar_name: str = Field(default="Annie", min_length=2, max_length=80)
    avatar_gender: Optional[str] = Field(default="", max_length=20)
    avatar_voice_id: Optional[str] = Field(default=None, max_length=120)
    avatar_preview_image: Optional[str] = Field(default=None, max_length=500)
    avatar_preview_video: Optional[str] = Field(default=None, max_length=500)

    @field_validator("topic")
    @classmethod
    def check_teacher_topic(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 3:
            raise ValueError("Please enter a topic of at least 3 characters.")
        return cleaned


class TeacherSegmentOut(BaseModel):
    index: int
    title: str
    spoken_script: str
    subtitles: str
    diagram_title: str = ""
    diagram_type: str = "flow"
    diagram_steps: list[str] = []
    diagram_code: str = ""
    definition: str = ""
    formula: str = ""
    worked_example: str = ""
    key_notes: list[str] = []


class TeacherQAEntry(BaseModel):
    id: str
    segment_index: int
    question: str
    answer: str
    resume_line: str = ""
    diagram_note: str = ""
    created_at: str


class TeacherSessionResponse(BaseModel):
    id: str
    user_uid: str
    topic: str
    title: str
    overview: str
    key_terms: list[str] = []
    difficulty: str
    language: str
    duration: str
    avatar_id: str
    avatar_name: str
    avatar_gender: str = ""
    avatar_voice_id: str = ""
    avatar_preview_image: str = ""
    avatar_preview_video: str = ""
    status: Literal["ready", "in_progress", "paused", "completed"] = "ready"
    current_segment_index: int = 0
    segments: list[TeacherSegmentOut]
    qa_history: list[TeacherQAEntry] = []
    rendered_video_id: Optional[str] = None
    rendered_video_status: Optional[str] = None
    rendered_video_url: Optional[str] = None
    rendered_video_error: Optional[str] = None
    created_at: str
    updated_at: str


class TeacherProgressUpdate(BaseModel):
    current_segment_index: int = Field(..., ge=0)
    status: Literal["ready", "in_progress", "paused", "completed"] = "in_progress"


class TeacherAskRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=1500)
    current_segment_index: int = Field(default=0, ge=0)


class TeacherAskResponse(BaseModel):
    entry: TeacherQAEntry
    qa_history: list[TeacherQAEntry]


class HeyGenSessionCreateRequest(BaseModel):
    avatar_id: str = Field(default="Wayne_20240711", min_length=2, max_length=120)
    quality: Literal["low", "medium", "high"] = "medium"
    voice_id: Optional[str] = Field(default=None, max_length=120)
    language: str = Field(default="en", min_length=2, max_length=15)


class HeyGenStartRequest(BaseModel):
    session_id: str = Field(..., min_length=3, max_length=200)
    sdp: dict


class HeyGenIceRequest(BaseModel):
    session_id: str = Field(..., min_length=3, max_length=200)
    candidate: dict


class HeyGenSpeakRequest(BaseModel):
    session_id: str = Field(..., min_length=3, max_length=200)
    text: str = Field(..., min_length=1, max_length=4000)
    task_type: Literal["repeat", "talk"] = "repeat"


class HeyGenSessionActionRequest(BaseModel):
    session_id: str = Field(..., min_length=3, max_length=200)
