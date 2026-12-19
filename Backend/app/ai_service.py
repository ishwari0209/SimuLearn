"""AI Educational Assistant service with Gemini, OpenAI, and structured fallback tutor."""

from __future__ import annotations

import re
from typing import Sequence
import httpx

from .config import get_settings


def get_ai_mode() -> str:
    """Return active AI provider mode."""
    settings = get_settings()
    if settings.gemini_api_key:
        return "gemini"
    if settings.openai_api_key:
        return "openai"
    return "demo-tutor"


def detect_subject(text: str) -> str:
    """Infer an academic subject from the student's question."""
    lowered = text.lower()
    subject_keywords = [
        ("Mathematics", ("calculus", "derivative", "integral", "matrix", "algebra", "equation", "probability", "theorem", "geometry", "trigonometry")),
        ("Physics", ("newton", "force", "velocity", "acceleration", "quantum", "thermodynamics", "optics", "gravity", "circuit", "energy", "momentum")),
        ("Computer Science", ("algorithm", "big o", "binary", "recursion", "python", "javascript", "react", "database", "sql", "api", "sorting", "tree", "graph", "complexity")),
        ("Chemistry", ("molecule", "atom", "covalent", "ionic", "reaction", "mole", "ph", "acid", "electron", "periodic", "stoichiometry")),
        ("Biology", ("cell", "dna", "rna", "mitosis", "photosynthesis", "enzyme", "genetics", "evolution", "protein", "ecosystem")),
        ("History & Humanities", ("revolution", "renaissance", "treaty", "constitution", "empire", "literature", "philosophy", "economics")),
    ]
    for subject, words in subject_keywords:
        if any(word in lowered for word in words):
            return subject
    return "General Studies"


def generate_conversation_title(first_message: str) -> str:
    """Create a concise, readable conversation title from the first prompt."""
    cleaned = re.sub(r"\s+", " ", first_message).strip().rstrip("?!.")
    if len(cleaned) <= 52:
        return cleaned or "New Study Session"
    return cleaned[:49].rstrip() + "..."


def _build_system_prompt(user_profile: dict) -> str:
    name = user_profile.get("full_name", "Student")
    level = user_profile.get("grade_or_major", "Student")
    goal = user_profile.get("learning_goal", "Understand concepts clearly")
    style = user_profile.get("preferred_style", "Step-by-step explanations")
    return (
        "You are SimuLearn AI, a warm, encouraging, and rigorous academic tutor. "
        f"You are tutoring {name} (Level/Focus: {level}; Learning Goal: {goal}; Preferred Style: {style}).\n"
        "Guidelines:\n"
        "1. Structure every explanation clearly with short headings, numbered steps, or bullet points.\n"
        "2. Explain the 'why' before jumping into formulas or code, and include a concrete example.\n"
        "3. Use the prior conversation history to answer follow-up questions seamlessly.\n"
        "4. End with one quick 'Check Your Understanding' question or suggested next step.\n"
        "5. Keep explanations accurate, clear, and student-friendly."
    )


async def _call_gemini(system_prompt: str, history: Sequence[dict], api_key: str, model: str) -> str:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    contents = []
    for msg in history:
        role = "user" if msg["role"] == "user" else "model"
        contents.append({"role": role, "parts": [{"text": msg["content"]}]})

    payload = {
        "system_instruction": {"parts": [{"text": system_prompt}]},
        "contents": contents,
        "generationConfig": {
            "temperature": 0.6,
            "maxOutputTokens": 1400,
        },
    }
    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.post(
            url,
            headers={"x-goog-api-key": api_key},
            json=payload,
        )
        resp.raise_for_status()
        data = resp.json()

    candidates = data.get("candidates") or []
    if not candidates:
        raise ValueError("Gemini returned no candidates.")
    parts = candidates[0].get("content", {}).get("parts") or []
    text = "\n".join(part.get("text", "") for part in parts if part.get("text")).strip()
    if not text:
        raise ValueError("Gemini returned empty response text.")
    return text


async def _call_openai(system_prompt: str, history: Sequence[dict], api_key: str, model: str) -> str:
    url = "https://api.openai.com/v1/chat/completions"
    messages = [{"role": "system", "content": system_prompt}]
    for msg in history:
        messages.append({"role": msg["role"], "content": msg["content"]})

    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    payload = {"model": model, "messages": messages, "temperature": 0.6, "max_tokens": 1400}

    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.post(url, headers=headers, json=payload)
        resp.raise_for_status()
        data = resp.json()

    return data["choices"][0]["message"]["content"].strip()


def _build_demo_tutor_response(history: Sequence[dict], user_profile: dict) -> str:
    """Contextual, structured educational fallback when no external LLM API key is configured."""
    latest = history[-1]["content"].strip()
    lowered = latest.lower()
    style = user_profile.get("preferred_style", "Step-by-step explanations")
    first_name = user_profile.get("full_name", "there").split()[0]

    previous_user_topics = [m["content"] for m in history[:-1] if m["role"] == "user"]
    prior_context = previous_user_topics[-1] if previous_user_topics else ""

    # Handle contextual follow-up requests smoothly
    is_followup = len(previous_user_topics) > 0 and any(
        cue in lowered
        for cue in ("simpler", "simple", "example", "quiz", "practice", "why", "elaborate", "more", "that", "it", "follow")
    )

    if is_followup and any(k in lowered for k in ("quiz", "practice", "test")):
        return (
            f"### Practice Check on Your Previous Question\n"
            f"Based on what we just explored (*\"{prior_context[:80]}\"*), try solving this quick check:\n\n"
            f"1. **Recall:** State the core rule or principle in one sentence without looking at notes.\n"
            f"2. **Apply:** Predict what happens if you double the primary input or reverse the condition.\n"
            f"3. **Explain:** Write down *why* that change occurs.\n\n"
            f"Reply with your attempt, {first_name}, and I will walk through your reasoning step by step!"
        )

    if is_followup and any(k in lowered for k in ("simpler", "simple", "eli5", "easier")):
        return (
            f"### Simpler Breakdown (Everyday Analogy)\n"
            f"Let's zoom out on **\"{prior_context[:70]}\"** using a concrete mental picture:\n\n"
            f"- **Think of the core rule** like following a recipe: inputs go in, a predictable transformation happens, and a clear outcome comes out.\n"
            f"- **Why it matters:** Once you recognize the pattern, you don't have to memorize edge cases—you can derive them.\n"
            f"- **Quick takeaway:** Focus on *what changes* and *what stays constant*.\n\n"
            f"Would you like a worked numeric or code example next?"
        )

    subject = detect_subject(latest if not prior_context else f"{prior_context} {latest}")

    if "derivative" in lowered or "calculus" in lowered:
        return (
            "### 1. Core Concept: What a Derivative Means\n"
            "A **derivative** measures the *instantaneous rate of change* of a function—visually, the slope of the tangent line at any point on its curve.\n\n"
            "### 2. Step-by-Step Power Rule Example\n"
            "Suppose `f(x) = 3x² + 5x - 2`:\n"
            "1. Bring the exponent down and multiply by the coefficient, then reduce the exponent by 1.\n"
            "2. For `3x²`: `3 * 2 * x^(2-1) = 6x`.\n"
            "3. For `5x`: `5 * 1 * x^(1-1) = 5`.\n"
            "4. Constants have zero rate of change (`-2 -> 0`).\n"
            "5. Combine: **`f'(x) = 6x + 5`**.\n\n"
            "### 3. Check Your Understanding\n"
            "What would the slope of `f(x)` be at `x = 2`? (Hint: plug `2` into `f'(x)`!)"
        )

    if "newton" in lowered or "force" in lowered or "momentum" in lowered:
        return (
            "### 1. Core Idea: Newton's Laws in Motion\n"
            "Forces describe interactions that change an object's velocity (acceleration), rather than velocity itself.\n\n"
            "### 2. Key Equation (`F = m · a`)\n"
            "- **1st Law (Inertia):** An object stays at constant velocity unless net external force is non-zero.\n"
            "- **2nd Law (`F_net = m · a`):** Acceleration is directly proportional to net force and inversely proportional to mass.\n"
            "- **3rd Law:** Forces always occur in equal and opposite pairs acting on *different* objects.\n\n"
            "### 3. Concrete Example\n"
            "Pushing a `10 kg` cart with a net force of `20 N` produces `a = 20 / 10 = 2 m/s²`.\n\n"
            "### 4. Check Your Understanding\n"
            "If you double the cart's mass to `20 kg` with the same `20 N` push, what happens to the acceleration?"
        )

    if any(k in lowered for k in ("algorithm", "big o", "recursion", "binary", "react", "python")):
        return (
            "### 1. Core Principle\n"
            f"Great {subject} question, {first_name}! Let's break down how to reason about this cleanly:\n\n"
            "### 2. Structured Mental Model\n"
            "- **Problem Decomposition:** Identify the input shape, base case (or invariant), and stopping condition.\n"
            "- **Efficiency / Complexity:** Track how work grows as input size `n` doubles (`O(1)` constant, `O(log n)` halving, `O(n)` linear, `O(n log n)` divide-and-conquer).\n"
            "- **Common Pitfall:** Watch off-by-one boundaries and hidden nested loops.\n\n"
            "### 3. Example Walkthrough\n"
            "In **Binary Search**, each comparison eliminates half of the remaining sorted range (`n -> n/2 -> n/4`), giving `O(log n)` time.\n\n"
            "### 4. Check Your Understanding\n"
            "Want to trace through a specific code snippet or ask a follow-up about time vs. space trade-offs?"
        )

    if any(k in lowered for k in ("photosynthesis", "cell", "dna", "mitosis")):
        return (
            "### 1. Core Biological Mechanism\n"
            "Living systems stay organized by converting energy and copying information accurately.\n\n"
            "### 2. Step-by-Step Overview\n"
            "- **Structure & Function:** Each cellular organelle or molecular base pair has a specialized role.\n"
            "- **Inputs & Outputs:** Track what enters the process (e.g., `CO₂ + H₂O + light`) and what leaves (`glucose + O₂`).\n"
            "- **Regulation:** Feedback loops keep rates balanced under changing conditions.\n\n"
            "### 3. Check Your Understanding\n"
            "Would you like a quick comparison table or a practice question on this topic?"
        )

    context_note = (
        f"\n*Building on our earlier discussion about \"{prior_context[:65]}\":*\n"
        if prior_context
        else ""
    )

    return (
        f"### Structured Study Breakdown ({subject})\n"
        f"{context_note}\n"
        f"Here is a clear way to approach **\"{latest[:100]}\"** tailored to your preference (*{style}*):\n\n"
        f"1. **Core Definition:** Start by identifying the fundamental principle behind this question and what problem it solves.\n"
        f"2. **Step-by-Step Mechanism:** Break the process into cause-and-effect stages—what happens first, what drives the transition, and what the result represents.\n"
        f"3. **Concrete Example:** Test the concept on a small, intuitive case before generalizing to harder problems.\n"
        f"4. **Common Mistake to Avoid:** Double-check assumptions, units, or boundary conditions.\n\n"
        f"### Check Your Understanding\n"
        f"Ask a follow-up like *\"Explain this simpler\"*, *\"Give me a practice quiz\"*, or share a specific problem you're solving!\n\n"
        f"> *Note: Running in SimuLearn Built-in Tutor Mode. Add `GEMINI_API_KEY` or `OPENAI_API_KEY` in `Backend/.env` to connect live generative AI models.*"
    )



import logging

logger = logging.getLogger(__name__)


async def generate_tutor_reply(history: Sequence[dict], user_profile: dict) -> tuple[str, str]:
    """Generate an educational assistant response and return (content, provider_mode)."""
    settings = get_settings()
    system_prompt = _build_system_prompt(user_profile)

    if settings.gemini_api_key:
        try:
            text = await _call_gemini(
                system_prompt,
                history,
                settings.gemini_api_key,
                settings.gemini_model,
            )
            return text, f"gemini:{settings.gemini_model}"
        except httpx.HTTPStatusError as exc:
            logger.warning("Gemini API returned HTTP %s", exc.response.status_code)
        except Exception as exc:
            logger.warning("Gemini API failed (%s)", type(exc).__name__)

    if settings.openai_api_key:
        try:
            text = await _call_openai(
                system_prompt,
                history,
                settings.openai_api_key,
                settings.openai_model,
            )
            return text, f"openai:{settings.openai_model}"
        except httpx.HTTPStatusError as exc:
            logger.warning("OpenAI API returned HTTP %s", exc.response.status_code)
        except Exception as exc:
            logger.warning("OpenAI API failed (%s)", type(exc).__name__)

    logger.warning("All AI services failed. Using demo tutor.")
    return _build_demo_tutor_response(history, user_profile), "demo-tutor"
