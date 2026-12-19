"""Feature-local constants and tunables (no magic numbers elsewhere)."""

# --- Collections (sp_ prefix per project convention) ---
COL_PLANS = "sp_plans"
COL_VERSIONS = "sp_plan_versions"
COL_SCHEDULES = "sp_schedules"
COL_QUESTION_BANKS = "sp_question_banks"
COL_ATTEMPTS = "sp_attempts"
COL_FLASHCARDS = "sp_flashcards"
COL_GAMIFICATION = "sp_gamification"
COL_JOBS = "sp_jobs"
COL_MATERIAL_TEXTS = "sp_material_texts"
COL_NOTES = "sp_notes"
COL_MATERIALS = "materials"  # shared collection (My Materials feature)

# --- Plan generation ---
MAX_TOPICS = 12
MIN_TOPIC_MINUTES = 15
MAX_TOPIC_MINUTES = 600
MIN_TASK_MINUTES = 5
MAX_TASK_MINUTES = 240
TASKS_PER_TOPIC = (2, 5)
MAX_UPLOAD_BYTES_FALLBACK = 20 * 1024 * 1024
DEFAULT_PLAN_WEEKS = 4  # used for time-budget check when no deadline
SCHEDULE_SLACK = 1.15  # allow plan to exceed budget by 15%
MAX_VERSIONS_KEPT = 10

# --- Mastery thresholds (computed in mastery.py) ---
MASTERY_MIN_ATTEMPTS = 1
MASTERY_PRACTICING_SCORE = 0.6
MASTERY_MASTERED_SCORE = 0.85
MASTERY_WINDOW = 3  # last N attempts

# --- Gamification ---
XP_PER_TASK = 10
XP_PER_QUESTION = 5
XP_PER_MASTERY = 50
STREAK_GRACE_FREEZES_START = 2
BADGE_FIRST_PLAN = "first_plan"
BADGE_STREAK_7 = "streak_7"
BADGE_QUIZ_MASTER = "quiz_master"
BADGE_COMEBACK = "comeback"

# --- Spaced repetition (SM-2 lite) ---
SM2_EASE_START = 2.5
SM2_EASE_MIN = 1.3
SM2_QUALITY_AGAIN = 2
SM2_QUALITY_HARD = 3
SM2_QUALITY_GOOD = 4
SM2_QUALITY_EASY = 5
SM2_INTERVALS = {0: 1, 1: 6}  # days for first Good / Easy

# --- Assessments ---
QUIZ_MIN_QUESTIONS = 5
QUIZ_MAX_QUESTIONS = 10
CHECKPOINT_EVERY_TOPICS = 3
WEAK_SPOT_MIN_ATTEMPTS = 1
CONFIDENCE_PENALTY = {"guess": 0.9, "sure": 1.0, "very_sure": 1.0}
HINT_PENALTY_EACH = 0.05  # score weight reduction per hint used
TEST_MODES = {"test"}

# --- AI ---
AI_MAX_RETRIES = 1  # one automatic retry on invalid structured output
AI_TIMEOUT_SECONDS = 60
AI_CHUNK_CHARS = 12000  # map-reduce threshold for long documents
QUESTION_GEN_TEMPERATURE = 0.7
PLAN_GEN_TEMPERATURE = 0.4
