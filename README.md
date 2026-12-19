# SimuLearn – AI-Powered Learning Platform

SimuLearn is an educational web application built with **React + Vite + Tailwind CSS** on the frontend and **Python + FastAPI + Pydantic + MongoDB (PyMongo) + Firebase Admin SDK** on the backend.

## Project Structure

```text
SimuLearn/
├── Backend/
│   ├── app/
│   │   ├── ai_service.py     # Gemini / OpenAI / built-in structured academic tutor
│   │   ├── auth.py           # Firebase Admin SDK verification + local dev HMAC fallback
│   │   ├── config.py         # Environment settings & MongoDB configuration
│   │   ├── database.py       # PyMongo client, database handle & index initialization
│   │   ├── main.py           # FastAPI endpoints
│   │   └── schemas.py        # Pydantic request/response models
│   ├── tests/
│   │   └── test_api.py       # FastAPI & MongoDB integration tests
│   ├── .env.example
│   └── requirements.txt
└── Frontend/
    ├── src/
    │   ├── assets/           # Built-in Lottie animations
    │   ├── components/       # Navbar, DashboardLayout, MarkdownRenderer, Route guards
    │   ├── context/          # AuthContext (Firebase Auth + Local Dev fallback)
    │   ├── lib/              # Axios API client & Firebase initialization
    │   ├── pages/            # Landing, Login, Signup, Dashboard Overview, AI Chatbot, Settings
    │   ├── App.jsx
    │   ├── index.css
    │   └── main.jsx
    ├── .env.example
    ├── package.json
    └── vite.config.js
```

## Quick Start

### 1. Backend Setup (`Backend/`)

1. Start MongoDB locally (or create a MongoDB Atlas cluster).
2. Copy `Backend/.env.example` to `Backend/.env` and configure `MONGODB_URI` and `MONGODB_DB_NAME`:
   ```env
   MONGODB_URI=mongodb://localhost:27017
   MONGODB_DB_NAME=simulearn
   ```
3. Start the FastAPI server (MongoDB collections and indexes are initialized automatically on startup):
   ```powershell
   cd Backend
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
   ```

Optional environment configuration (`Backend/.env`):
- `FIREBASE_CREDENTIALS_PATH` or `FIREBASE_PROJECT_ID`: Enable Firebase Admin SDK token verification.
- `GEMINI_API_KEY` or `OPENAI_API_KEY`: Connect live generative AI models. When omitted, SimuLearn uses its built-in structured academic tutor fallback.

Run backend tests:

```powershell
cd Backend
.\.venv\Scripts\python.exe -m pytest -v
```

### 2. Frontend Setup (`Frontend/`)

```powershell
cd Frontend
npm.cmd run dev
```

Optional environment configuration (`Frontend/.env`, copied from `Frontend/.env.example`):
- Add your `VITE_FIREBASE_*` keys to enable Firebase Email/Password and Google Popup Sign-In. When omitted, SimuLearn runs in **Local Dev Auth Mode** so you can register, log in, and test all dashboard and AI chatbot features immediately.

Build for production:

```powershell
cd Frontend
npm.cmd run build
```
