"""Deterministic fixtures for MockGeminiClient (offline dev, tests, CI)."""

from __future__ import annotations

import re


def _topic_from(prompt: str, default: str = "General Studies") -> str:
    m = re.search(r'Topic:\s*"?([^"\n]+)"?', prompt)
    return m.group(1).strip() if m else default


def mock_plan_outline(prompt: str) -> dict:
    topic = _topic_from(prompt)
    return {
        "topics": [
            {
                "title": f"{topic}: Foundations",
                "summary": f"Core concepts and terminology of {topic}.",
                "difficulty": "easy",
                "key_concepts": ["basics", "terminology", "mental model"],
                "prerequisites": [],
                "source_pages": [1],
            },
            {
                "title": f"{topic}: Core Principles",
                "summary": f"The main principles that drive {topic}.",
                "difficulty": "medium",
                "key_concepts": ["principle-1", "principle-2", "worked example"],
                "prerequisites": [f"{topic}: Foundations"],
                "source_pages": [2, 3],
            },
            {
                "title": f"{topic}: Applied Practice",
                "summary": f"Hands-on application and common pitfalls in {topic}.",
                "difficulty": "hard",
                "key_concepts": ["practice", "pitfalls", "best practices"],
                "prerequisites": [f"{topic}: Core Principles"],
                "source_pages": [4],
            },
        ]
    }


def mock_study_plan_draft(prompt: str) -> dict:
    topic = _topic_from(prompt)
    tasks = [
        {"type": "read", "title": "Read the core chapter", "est_minutes": 25},
        {"type": "watch", "title": "Watch the overview video", "est_minutes": 15},
        {"type": "practice", "title": "Solve practice exercises", "est_minutes": 30},
        {"type": "quiz", "title": "Topic checkpoint quiz", "est_minutes": 10},
    ]
    return {
        "topics": [
            {
                "title": f"{topic}: Foundations",
                "summary": f"Core concepts and terminology of {topic}.",
                "difficulty": "easy",
                "est_minutes": 80,
                "key_concepts": ["basics", "terminology", "mental model"],
                "prerequisites": [],
                "source_pages": [1],
                "tasks": tasks[:2],
            },
            {
                "title": f"{topic}: Core Principles",
                "summary": f"The main principles that drive {topic}.",
                "difficulty": "medium",
                "est_minutes": 90,
                "key_concepts": ["principle-1", "principle-2", "worked example"],
                "prerequisites": [f"{topic}: Foundations"],
                "source_pages": [2, 3],
                "tasks": tasks[2:],
            },
            {
                "title": f"{topic}: Applied Practice",
                "summary": f"Hands-on application and common pitfalls in {topic}.",
                "difficulty": "hard",
                "est_minutes": 70,
                "key_concepts": ["practice", "pitfalls", "best practices"],
                "prerequisites": [f"{topic}: Core Principles"],
                "source_pages": [4],
                "tasks": [
                    {"type": "practice", "title": "Build a small project", "est_minutes": 45},
                    {"type": "revise", "title": "Revise flashcards", "est_minutes": 15},
                ],
            },
        ]
    }


def mock_question_batch(prompt: str) -> dict:
    topic = _topic_from(prompt, "this topic")
    questions = []
    for i in range(1, 6):
        questions.append(
            {
                "type": "mcq",
                "prompt": f"Which statement about {topic} concept {i} is correct?",
                "options": [
                    "Option A is correct",
                    "Option B is correct",
                    "Option C is correct",
                    "Option D is correct",
                ],
                "correct_json": "0",
                "difficulty": "medium" if i % 2 else "easy",
                "concept": f"concept-{i}",
                "explanation": "Option A matches the definition in the source material.",
                "hint1": "Recall the definition.",
                "hint2": "It is the first option.",
                "pairs": [],
                "code": "",
            }
        )
    questions.append(
        {
            "type": "true_false",
            "prompt": f"{topic} is only useful for beginners.",
            "options": [],
            "correct_json": "false",
            "difficulty": "easy",
            "concept": "concept-6",
            "pairs": [],
            "code": "",
            "explanation": "The topic scales from basics to advanced use.",
            "hint1": "Think about who uses it.",
            "hint2": "Professionals use it daily.",
        }
    )
    return {"questions": questions}


def mock_short_answer_grade(prompt: str) -> dict:
    return {
        "score": 0.7,
        "correct": ["mentions the key idea"],
        "missing": ["a concrete example"],
    }


def mock_remedial_plan(prompt: str) -> dict:
    topic = _topic_from(prompt, "this topic")
    return {
        "tasks": [
            {"type": "read", "title": f"Re-read {topic} basics", "est_minutes": 15},
            {"type": "practice", "title": "Redo 3 missed questions", "est_minutes": 15},
            {"type": "quiz", "title": "Quick 3-question check", "est_minutes": 10},
        ]
    }


def mock_cheat_sheet(prompt: str) -> str:
    topic = _topic_from(prompt, "this topic")
    return (
        f"# {topic} — Cheat Sheet\n\n"
        "## Key ideas\n- Core concept 1\n- Core concept 2\n\n"
        "## Quick facts\n- Fact A\n- Fact B\n\n"
        "## Common mistakes\n- Mistake 1\n- Mistake 2\n"
    )


def mock_generic_text(prompt: str) -> str:
    return "Mock AI response."
