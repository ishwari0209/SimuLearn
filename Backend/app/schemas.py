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
