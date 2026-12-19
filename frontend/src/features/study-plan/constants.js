// Shared constants for the study-plan feature (no magic strings in UI).

export const TASK_TYPES = ["read", "watch", "practice", "quiz", "revise"];

export const LEVELS = [
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
];

export const DAILY_MINUTES_OPTIONS = [30, 60, 120];

export const LANGUAGES = [
  { value: "en", label: "English" },
  { value: "hi", label: "हिन्दी" },
  { value: "mr", label: "मराठी" },
];

export const LEARNING_STYLES = ["visual", "reading", "practice"];

export const GOAL_TYPES = ["none", "exam", "finish_by"];

export const WEEK_DAYS = [
  { value: 0, label: "Mon" },
  { value: 1, label: "Tue" },
  { value: 2, label: "Wed" },
  { value: 3, label: "Thu" },
  { value: 4, label: "Fri" },
  { value: 5, label: "Sat" },
  { value: 6, label: "Sun" },
];

export const PLAN_STATUSES = ["active", "completed", "archived"];

export const MASTERY_LEVELS = ["not_started", "learning", "practicing", "mastered"];

export const CONFIDENCE_LEVELS = [
  { value: "guess", label: "Guess" },
  { value: "sure", label: "Sure" },
  { value: "very_sure", label: "Very sure" },
];

export const QUIZ_MODES = [
  { value: "practice", label: "Practice" },
  { value: "test", label: "Test" },
];

export const SM2_QUALITIES = [
  { value: 0, label: "Again" },
  { value: 3, label: "Hard" },
  { value: 4, label: "Good" },
  { value: 5, label: "Easy" },
];

export const MAX_UPLOAD_MB = 20;
export const ACCEPTED_FILE_TYPES = ".pdf,.docx,.pptx";

export const JOB_STAGES = [
  "reading_material",
  "analyzing",
  "ordering_path",
  "validating",
  "saving",
];

export const STAGE_LABELS = {
  queued: "Queued",
  reading_material: "Reading your material",
  analyzing: "Finding topics",
  ordering_path: "Ordering the learning path",
  validating: "Validating the plan",
  saving: "Writing your plan",
};
