"""Pydantic request/response models for the study-plan API."""

from __future__ import annotations

from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

TaskType = Literal["read", "watch", "practice", "quiz", "revise"]
TaskStatus = Literal["pending", "done"]
Difficulty = Literal["easy", "medium", "hard"]
Level = Literal["beginner", "intermediate", "advanced"]
Language = Literal["en", "hi", "mr"]
GoalType = Literal["exam", "finish_by", "none"]
SourceType = Literal["topic", "upload", "material"]
PlanStatus = Literal["active", "completed", "archived"]
Mastery = Literal["not_started", "learning", "practicing", "mastered"]
Confidence = Literal["guess", "sure", "very_sure"]

QuestionType = Literal[
    "mcq",
    "multi_select",
    "true_false",
    "fill_blank",
    "short_answer",
    "match",
    "code_output",
]
QuizMode = Literal["practice", "test"]
QuizScope = Literal["topic", "plan"]


# ---------------------------------------------------------------- plans ----


class PlanSource(BaseModel):
    type: SourceType
    topic: str | None = None
    focus: str | None = None
    material_id: str | None = None


class StudyPlanCreate(BaseModel):
    source: PlanSource
    level: Level = "beginner"
    daily_minutes: int = Field(30, ge=5, le=600)
    study_days: list[int] = Field(default_factory=lambda: [0, 1, 2, 3, 4, 5, 6])
    deadline: date | None = None
    goal_type: GoalType = "none"
    language: Language = "en"
    learning_style: Literal["visual", "reading", "practice"] = "reading"
    title: str | None = Field(default=None, max_length=200)


class StudyPlanPatch(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    status: PlanStatus | None = None
    deadline: date | None = None
    daily_minutes: int | None = Field(default=None, ge=5, le=600)
    study_days: list[int] | None = None


class TaskIn(BaseModel):
    type: TaskType
    title: str = Field(min_length=1, max_length=300)
    est_minutes: int = Field(ge=5, le=240)


class Task(TaskIn):
    id: str
    status: TaskStatus = "pending"
    actual_minutes: int = 0
    completed_at: datetime | None = None


class TopicDraft(BaseModel):
    """AI-proposed topic (validated, then ids/order/status are assigned)."""

    title: str = Field(min_length=1, max_length=200)
    summary: str = ""
    difficulty: Difficulty = "medium"
    est_minutes: int = Field(ge=15, le=600)
    key_concepts: list[str] = Field(default_factory=list)
    prerequisites: list[str] = Field(default_factory=list)
    source_pages: list[int] = Field(default_factory=list)
    tasks: list[TaskIn] = Field(default_factory=list)


class Topic(TopicDraft):
    id: str
    order: int = 0
    status: TaskStatus = "pending"
    mastery: Mastery = "not_started"
    tasks: list[Task] = Field(default_factory=list)


class Progress(BaseModel):
    percent: float = 0.0
    minutes_done: int = 0
    minutes_total: int = 0


class StudyPlanOut(BaseModel):
    id: str
    user_id: str
    title: str
    source: PlanSource
    level: Level
    language: Language
    daily_minutes: int
    study_days: list[int]
    deadline: date | None
    goal_type: GoalType
    learning_style: str = "reading"
    status: PlanStatus = "active"
    topics: list[Topic] = Field(default_factory=list)
    progress: Progress = Field(default_factory=Progress)
    version: int = 1
    created_at: datetime | None = None
    updated_at: datetime | None = None


class StudyPlanSummary(BaseModel):
    id: str
    title: str
    status: PlanStatus
    language: Language
    progress: Progress
    topic_count: int
    deadline: date | None
    last_studied_at: datetime | None = None
    updated_at: datetime | None = None


class TopicsUpdate(BaseModel):
    """Bulk topic edit/reorder with optimistic concurrency."""

    version: int
    topics: list[Topic]


class TaskPatch(BaseModel):
    status: TaskStatus | None = None
    est_minutes: int | None = Field(default=None, ge=5, le=240)
    title: str | None = Field(default=None, max_length=300)
    actual_minutes: int | None = Field(default=None, ge=0, le=10000)


# ----------------------------------------------------------------- jobs ----


class JobOut(BaseModel):
    id: str
    type: str
    status: Literal["pending", "running", "succeeded", "failed"]
    stage: str = ""
    error: str | None = None
    result_ref: dict[str, Any] | None = None
    created_at: datetime | None = None


class GenerateAccepted(BaseModel):
    job_id: str


# ------------------------------------------------------------ materials ----


class MaterialOut(BaseModel):
    id: str
    filename: str
    type: str
    size: int
    cloudinary_url: str | None = None
    page_count: int | None = None
    created_at: datetime | None = None


# -------------------------------------------------------------- quizzes ----


class QuizStartIn(BaseModel):
    scope: QuizScope = "topic"
    topic_id: str | None = None
    mode: QuizMode = "practice"
    count: int = Field(default=5, ge=1, le=20)
    difficulty: Difficulty | None = None


class QuestionOut(BaseModel):
    id: str
    type: QuestionType
    prompt: str
    options: list[str] | None = None
    pairs: list[dict[str, str]] | None = None  # match type: [{left, right}]
    code: str | None = None  # code_output type
    difficulty: Difficulty = "medium"
    concept: str = ""
    source_pages: list[int] = Field(default_factory=list)
    hints: list[str] = Field(default_factory=list, max_length=2)
    points: int = 1


class AnswerIn(BaseModel):
    question_id: str
    answer: Any = None
    confidence: Confidence = "sure"
    hints_used: int = Field(default=0, ge=0, le=2)
    time_ms: int = Field(default=0, ge=0)


class QuizStartOut(BaseModel):
    attempt_id: str
    mode: QuizMode
    questions: list[QuestionOut]


class PracticeAnswerOut(BaseModel):
    question_id: str
    correct: bool
    correct_answer: Any
    explanation: str = ""
    score: float = 0.0


class SubmitIn(BaseModel):
    answers: list[AnswerIn] = Field(default_factory=list)


class QuestionResult(BaseModel):
    question: QuestionOut
    chosen: Any = None
    correct: bool = False
    correct_answer: Any = None
    explanation: str = ""
    confidence: Confidence = "sure"
    hints_used: int = 0
    score: float = 0.0


class QuizResultOut(BaseModel):
    attempt_id: str
    score: float
    accuracy: float
    total_questions: int
    correct_count: int
    time_ms: int
    xp_earned: int = 0
    results: list[QuestionResult] = Field(default_factory=list)
    per_topic: dict[str, float] = Field(default_factory=dict)
    mastery: Mastery = "not_started"


class AttemptSummary(BaseModel):
    id: str
    topic_id: str | None
    mode: str
    score: float
    accuracy: float
    total_questions: int
    submitted_at: datetime | None
    created_at: datetime | None = None


# --------------------------------------------------------- flashcards ------


class FlashcardOut(BaseModel):
    id: str
    topic_id: str
    front: str
    back: str
    ease: float = 2.5
    interval_days: int = 0
    due_at: datetime | None = None
    reps: int = 0


class FlashcardReviewIn(BaseModel):
    quality: Literal[0, 1, 2, 3, 4, 5]


class NoteOut(BaseModel):
    topic_id: str
    markdown: str
    generated_at: datetime | None = None


# ---------------------------------------------------------- gamification ---


class GamificationOut(BaseModel):
    xp: int = 0
    streak: int = 0
    freezes: int = 0
    last_active_date: date | None = None
    badges: list[str] = Field(default_factory=list)


# -------------------------------------------------------------- schedule ---


class ScheduleDay(BaseModel):
    date: date
    task_ids: list[str] = Field(default_factory=list)
    topic_ids: list[str] = Field(default_factory=list)
    minutes_planned: int = 0


class ScheduleOut(BaseModel):
    plan_id: str
    days: list[ScheduleDay] = Field(default_factory=list)
    last_replanned_at: datetime | None = None
    behind_days: int = 0
