# Study Plan — Feature Documentation

End-to-end "Create Study Plan" feature: AI-generated personalized study plans,
editable schedule, assessment engine (quizzes, mastery, flashcards, notes),
gamification, and exports.

## Architecture

```
backend/app/study_plan/          frontend/src/features/study-plan/
  router.py        REST endpoints   index.jsx       public entry (routes + sidebar item)
  service.py       business logic   pages/          PlansList, CreatePlanWizard, PlanDetail, Quiz, Mistakes
  repository.py    Mongo access     components/     TopicCard, TaskItem, QuizQuestion, ScheduleView, …
  schemas.py       Pydantic I/O     hooks/          useStudyPlan, useQuiz, useJobPolling, useAutosave
  scheduling.py    day-by-day plan  api/            studyPlanApi.js (axios wrapper)
  mastery.py       mastery levels   integrations/   chatbotLink.js, videoLink.js (query-param adapters)
  gamification.py  XP/streak/badges i18n/           en/hi/mr strings under studyPlan.*
  spaced_repetition.py  SM-2 lite   flags.js        feature flags (P2 toggles)
  jobs.py          JobRunner iface  constants.js    shared constants
  export.py        PDF + ICS
  extractors/      pdf/docx/pptx    (OCR = phase-2 extension point)
  ai/              prompts, Gemini client + MockGeminiClient, planner,
                   question_gen, grader, validator, fixtures
```

**Design rule:** the LLM *proposes*, Python *decides*. All scoring, mastery,
XP, scheduling math, and validation are deterministic code. Gemini is only
used for content generation (plan outline, questions, cheat-sheet, short-answer
grading, explanations) via structured JSON output.

## Running locally (mock AI, no API key needed)

```bash
# Backend — requires MongoDB (docker compose or local mongod)
cd backend
python -m venv .venv && .venv\Scripts\activate      # or source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env        # defaults already use MockGeminiClient
uvicorn app.main:app --reload --port 8000

# Frontend
cd frontend
npm install
copy .env.example .env        # VITE_API_BASE_URL=http://localhost:8000/api/v1
npm run dev                   # http://localhost:5173
```

Auth: set `AUTH_DEV_BYPASS=true` (default) — every request acts as the dev
user `dev-user`. To use real Firebase tokens, set `FIREBASE_CREDENTIALS_PATH`
or `FIREBASE_PROJECT_ID` and `AUTH_DEV_BYPASS=false`.

To use real Gemini instead of the mock: set `STUDYPLAN_AI_PROVIDER=gemini` and
`GOOGLE_API_KEY` (or `GEMINI_API_KEY`). The mock produces deterministic plans
and questions so the whole UI is usable offline.

Optional: `docker compose up -d mongo` for a local MongoDB on :27017.

## API endpoints

All under `/api/v1`, Firebase-token authenticated (dev bypass available),
every query scoped to `user_id`. Errors use `{code, message, details}`.

| Method | Path | Purpose |
|---|---|---|
| POST | `/materials/upload` | Upload PDF/DOCX/PPTX (≤20 MB), extract text |
| GET | `/materials` | List user materials |
| POST | `/study-plans/generate` | Start generation job `{source, level, daily_minutes, …}` → `{job_id}` |
| GET | `/jobs/{job_id}` | Poll job `{status, stage, progress, plan_id?, error?}` |
| GET | `/study-plans` | List plans `?status=&q=&page=&page_size=` |
| POST | `/study-plans` | Create plan manually `{title, source, …}` |
| GET | `/study-plans/{id}` | Full plan + progress + schedule |
| PATCH | `/study-plans/{id}` | Rename / meta / archive |
| PUT | `/study-plans/{id}/topics` | Bulk edit/reorder `{topics, version}` (409 on conflict) |
| POST | `/study-plans/{id}/topics` | Add topic |
| DELETE | `/study-plans/{id}/topics/{tid}` | Remove topic |
| PATCH | `/study-plans/{id}/tasks/{task_id}` | Task status/actual_minutes |
| POST | `/study-plans/{id}/duplicate` | Duplicate plan |
| DELETE | `/study-plans/{id}` | Delete plan |
| GET | `/study-plans/{id}/progress` | Stats + mastery |
| GET/POST | `/study-plans/{id}/schedule` | Day-by-day schedule (`today` field included) |
| POST | `/study-plans/{id}/schedule/replan` | Redistribute remaining tasks |
| GET | `/study-plans/today-tasks` | Today's tasks across active plans (dashboard) |
| POST | `/study-plans/{id}/topics/{tid}/quiz` | Generate quiz `{mode, count, difficulty?}` → `{attempt_id}` |
| POST | `/study-plans/{id}/quiz` | Whole-plan / checkpoint / weak-spot quiz |
| GET | `/quizzes/{attempt_id}` | Attempt + questions (answers stripped) |
| POST | `/quizzes/{attempt_id}/answer` | Practice-mode instant feedback |
| POST | `/quizzes/{attempt_id}/submit` | Submit answers → score, feedback, mastery, XP |
| GET | `/study-plans/{id}/attempts` | Attempt history |
| GET | `/study-plans/{id}/attempts/{aid}/questions` | Questions + per-question feedback |
| POST | `/study-plans/{id}/topics/{tid}/flashcards` | Generate flashcards |
| POST | `/study-plans/{id}/topics/{tid}/notes` | Generate cheat-sheet markdown |
| GET | `/flashcards/due` | Due flashcards (SM-2) |
| POST | `/flashcards/{id}/review` | Review card `{quality: 0-5}` |
| GET | `/gamification/me` | XP, streak, badges |
| GET | `/study-plans/{id}/export.pdf` | Plan PDF |
| GET | `/study-plans/{id}/export.ics` | Calendar file |
| POST | `/study-plans/{id}/share` | Create share token |
| GET | `/study-plans/shared/{token}` | Public read-only plan |
| DELETE | `/study-plans/{id}/share` | Revoke share link |

Rate limits: 10 AI-generation calls/min/user (`/generate`, `/quiz`),
30/min on quiz answer/submit, 120/min elsewhere.

## Data model (MongoDB)

All feature collections prefixed `sp_`; the shared `materials` collection is
reused for uploads.

- `materials` — `{_id, user_id, filename, type, size, cloudinary_url, extracted_text_ref, page_count, created_at}`
- `sp_plans` — `{_id, user_id, title, source{type,topic,material_id,focus}, level, language, daily_minutes, study_days[], goal{type,target_date}, status, topics[{id,title,summary,difficulty,est_minutes,order,key_concepts[],prerequisites[],source_pages[],status,mastery,tasks[{id,type,title,est_minutes,status,actual_minutes,completed_at}]}], progress{percent,minutes_done,minutes_total}, version, created_at, updated_at, share_token?, last_studied_at}`
- `sp_plan_versions` — snapshots (last 10) `{plan_id, version, snapshot, created_at}`
- `sp_schedules` — `{plan_id, days[{date, task_ids[], minutes}], generated_at, last_replanned_at}`
- `sp_question_banks` — `{plan_id, topic_id, language, questions[]}` (cached)
- `sp_attempts` — `{_id, user_id, plan_id, topic_id?, mode, status, time_limit_s, answers[{question_id, answer, correct, confidence, hints_used, time_ms}], results[{question_id, correct, correct_answer, explanation, source_pages}], score, accuracy, xp_earned, started_at, submitted_at}`
- `sp_flashcards` — `{_id, user_id, plan_id, topic_id, front, back, ease, interval_days, repetitions, due_at, last_reviewed_at}`
- `sp_gamification` — `{user_id, xp, streak_days, last_active_date, freezes, badges[{id, earned_at}], concept_mastery{}}`
- `sp_jobs` — `{_id, user_id, type, status(queued|running|succeeded|failed), stage, progress, result_ref, error, created_at, updated_at}`

Indexes are created at startup on `user_id`, `plan_id`, `updated_at`, `due_at`.

## Environment variables

See `backend/.env.example`. Feature-specific (`STUDYPLAN_*`):

| Var | Default | Purpose |
|---|---|---|
| `STUDYPLAN_MOCK_AI` | `true` | `true` = deterministic offline mock (no key needed); `false` = real Gemini |
| `GOOGLE_API_KEY` | — | Required when `STUDYPLAN_MOCK_AI=false` |
| `GEMINI_MODEL` | `gemini-2.0-flash` | Gemini model name |
| `STUDYPLAN_MAX_UPLOAD_MB` | `20` | Upload size cap |
| `STUDYPLAN_AI_RATE_LIMIT` | `10/minute` | slowapi limit on AI endpoints |
| `AUTH_DEV_BYPASS` | `false` | Dev user stub — app refuses to start with `true` when `APP_ENV=production` |
| `CLOUDINARY_*` | — | Optional; local disk fallback if unset |

Tunable constants (not env vars) live in `app/study_plan/config.py`
(`AI_CHUNK_CHARS`, `MAX_TOPICS`, SM-2/mastery thresholds, XP values).

Frontend: `VITE_API_BASE_URL` (e.g. `http://localhost:8000/api/v1`).

## Frontend feature flags

`src/features/study-plan/flags.js` — `FLAGS = { conceptMap: false, planVersions: true, sourceGrounding: true, shareLinks: true, weakSpotQuiz: true }`. Import `isEnabled(flag)`; backend P2 toggles live in `app/study_plan/config.py`.

## Integration — how other features plug in

### Public exports

- **Backend:** `from app.study_plan import router` — already registered in
  `app/main.py`. Nothing else to import; all endpoints are namespaced.
- **Frontend:** `import { studyPlanRoutes, studyPlanNavItem } from
  "../features/study-plan"` — `studyPlanRoutes` is already spread into
  `src/app/routes.jsx`; `studyPlanNavItem` is already in the sidebar.

### Shared files changed (keep these diffs tiny when merging)

| File | Change |
|---|---|
| `backend/app/main.py` | +1 import, +1 `include_router` line, lifespan calls `ensure_indexes()` |
| `backend/app/core/auth.py` | +`_set_current_user` test hook (5 lines) |
| `backend/requirements.txt` | +feature deps (fastapi, motor, pymupdf, python-docx, python-pptx, httpx, pillow, reportlab, google-genai optional) |
| `frontend/src/app/routes.jsx` | +1 import, +1 spread `...studyPlanRoutes` |
| `frontend/src/layouts/DashboardLayout.jsx` | +1 import, +1 nav item (icon `BookOpenCheck`) |
| `frontend/src/i18n.js` | +2 lines merging `studyPlan.*` resources |
| `frontend/src/features/study-plan/i18n/index.js` | self-contained en/hi/mr strings |
| `frontend/src/main.jsx` | **scaffold file** — app entry (created because repo was empty) |

### Cross-feature links (query-param pre-fill only)

- **AI Chatbot** ← `integrations/chatbotLink.js` →
  `/dashboard/chatbot?topic=<t>&plan=<id>&lang=<l>` — the chatbot feature reads
  these params to pre-fill context. Change the path/params on their side freely;
  only this adapter needs updating.
- **Create Learning Video** ← `integrations/videoLink.js` →
  `/dashboard/create-video?topic=<t>&level=<l>&language=<l>`
- **My Materials** — the `materials` collection and
  `POST /api/v1/materials/upload` + `GET /api/v1/materials` are shared. Study
  Plan reads `material_id` from that collection; the materials UI can display
  the same docs.

### Events / hooks other features can use

- After a quiz submit, `xp` and `streak` update in `sp_gamification` — the
  dashboard "Learning Progress" page can read `GET /api/v1/gamification/me`.
- `POST /study-plans/{id}/tasks/{task_id}` accepts `actual_minutes` logged by
  the focus timer — Progress pages can aggregate it.
- Flashcards: `GET /flashcards/due` returns cards with `due_at` for any
  spaced-repetition UI.

## How to integrate (changes to shared files)

The feature is self-contained; merging requires only the small shared-file
diffs below. Copy-paste snippets assume the host app already has FastAPI +
React Router + Tailwind + i18next + Axios.

### Backend

1. **Dependencies** — add the pins in
   `backend/app/study_plan/requirements-study-plan.txt` to the host
   `requirements.txt` (or install alongside). `google-genai` is only needed
   for the real Gemini path.
2. **Router registration** — in `app/main.py`:

   ```python
   from app.study_plan import router as study_plan_router
   # ...
   app.include_router(study_plan_router, prefix="/api/v1")
   ```

   `ensure_indexes()` is called automatically by the study-plan service on
   first use; no lifespan hook is required.
3. **Env vars** — add to `.env` (placeholder values):

   ```
   STUDYPLAN_MOCK_AI=true
   GOOGLE_API_KEY=
   GEMINI_MODEL=gemini-2.0-flash
   STUDYPLAN_MAX_UPLOAD_MB=20
   STUDYPLAN_AI_RATE_LIMIT=10/minute
   AUTH_DEV_BYPASS=false
   ```

### Frontend

1. **Dependencies** — see `frontend/src/features/study-plan/DEPENDENCIES.md`
   for the exact `npm install` line (dnd-kit, recharts, react-markdown, sonner,
   lucide-react, react-i18next are the feature-specific ones).
2. **Routes** — in `src/app/routes.jsx`, spread the exported routes inside the
   authenticated layout:

   ```jsx
   import { studyPlanRoutes } from "../features/study-plan";
   // inside the dashboard route's children:
   ...studyPlanRoutes,
   ```

3. **Sidebar** — in `src/layouts/DashboardLayout.jsx`, add `studyPlanNavItem`
   to the nav items array and map its `icon` name (`BookOpenCheck`) to a
   `lucide-react` icon.
4. **i18n** — in `src/i18n.js` (or equivalent resource merge), add:

   ```js
   import { en as spEn, hi as spHi, mr as spMr } from
     "../features/study-plan/i18n";

   const resources = {
     en: { translation: { ...en, ...spEn } },
     hi: { translation: { ...hi, ...spHi } },
     mr: { translation: { ...mr, ...spMr } },
   };
   ```

   Each export is a `{ studyPlan: { ... } }` namespace object — spread it into
   the host `translation` resource per language. The feature ships complete
   `en`, `hi`, `mr` string sets — no host-side translations needed.

### Host app contracts (what the feature expects to exist)

| Contract | Expected shape | Used by |
|---|---|---|
| `app.core.db.get_db` | async Mongo database handle | all backend modules |
| `app.core.auth.get_current_user` | FastAPI dependency returning a user object with `.id` | `router.py` (`CurrentUser`, `Db` aliases) |
| `src/lib/apiClient.js` | Axios instance exporting `apiClient` (with `setAuthTokenGetter`) | `api/studyPlanApi.js` |
| `src/lib/utils.js` | `cn()` classnames helper | all `components/ui/*` |
| `useAuth` / auth token | any Bearer token; dev bypass derives a stable user id | apiClient interceptor |
| React Router v6, Tailwind, i18next, `sonner` toasts | host-provided | pages/components |

If the host names differ, update the two import sites (`api/studyPlanApi.js`
for `apiClient`, `components/ui/*` for `cn`) and the `CurrentUser`/`Db`
dependency aliases at the top of `backend/app/study_plan/router.py`.

## Question types & assessment modes

Types: `mcq`, `multi_select`, `true_false`, `fill_blank`, `short_answer`
(Gemini-graded 0–1 with rubric feedback), `match`, `code_output`.
Modes: `practice` (instant feedback + hints), `test` (timed, end feedback),
`checkpoint`, `final`, `weak_spot` (only previously-wrong questions).
Confidence (guess/sure/very_sure) is captured per answer; hints reduce XP.

## Known limitations / phase 2

- Scanned-PDF OCR not implemented — `extractors/base.py` has the extension
  point (`OcrExtractor` TODO(study-plan)).
- `JobRunner` is `BackgroundTasks`-based; swap `jobs.py` for Celery/Redis
  without touching routes.
- Concept map UI is behind `FLAGS.conceptMap` (default off).
- Share links are token-based read-only; no expiry UI yet.
- Gemini provider is implemented but only exercised via mocks in tests.

## Tests

```bash
cd backend && pytest tests/study_plan -q      # 52 tests (scheduling, mastery,
                                             # SM-2, validators, extractors, authz)
cd frontend && npx vitest run                  # 13 tests (TaskItem, QuizQuestion, links)
cd backend && ruff check app tests             # lint
cd frontend && npx eslint src                  # lint
```

## Prior art / references

Consulted for design inspiration only — no code, prompts or assets were copied.

| Repo | License | What it influenced |
|---|---|---|
| [OpenTutor](https://github.com/zijinz456/OpenTutor) | MIT | Upload → notes/quizzes/flashcards pipeline shape; wrong-answer diagnostics; block-based adaptive workspace; 10+ LLM provider abstraction (inspired our `ai/client.py` mock/Gemini switch). Their FSRS scheduler is richer than our SM-2-lite — a future upgrade path. |
| [StudyOS](https://github.com/NilayS08/StudyOS) | MIT | Same stack family (React+Vite, FastAPI, Gemini). Influenced upload-size guardrails and difficulty-aware generation prompts. |
| [StudyAI](https://github.com/Dhy4n-117/StudyAI) | none — read only | PyMuPDF-based extraction pattern (informed our PDF extractor). |
| [LearnFlow](https://github.com/Potri2357/LearnFlow) | none — read only | Day-by-day roadmap layout; weak-topic adaptive quiz targeting; streak/mastery dashboard ideas. |
| [Open TutorAI CE](https://github.com/Open-TutorAi/open-tutor-ai-CE) | BSD-3 | i18n resource-merge approach; voice/avatar modes noted as future "Live Classroom" ideas, not implemented. |

### Comparison vs OpenTutor (primary reference)

| Feature | OpenTutor | Ours | Gap / decision |
|---|---|---|---|
| Document → study assets | upload → notes, quizzes, flashcards | same pipeline via extractors + AI schemas | parity |
| Spaced repetition | FSRS | SM-2 lite | FSRS is a recommended upgrade (better long-term scheduling); SM-2 kept for simplicity |
| Question types | quiz + diagnostics | 7 types (MCQ, T/F, short, fill-blank, match, order, numeric) | ours broader on question variety |
| Schedule/calendar | calendar + deadline handling | day-by-day schedule + replan + ICS export | ours lacks a visual calendar grid — recommended addition |
| LLM providers | 10+ | Gemini + deterministic mock | mock keeps us key-free for dev/CI; provider count is a scale concern, not a gap |
| Auth | self-hosted | Firebase verify + dev bypass | parity for our scope |
