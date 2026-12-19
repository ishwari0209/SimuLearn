"""Plan export: .ics calendar file and a simple PDF summary (reportlab)."""

from __future__ import annotations

from datetime import date


def escape_ics(text: str) -> str:
    return (
        str(text).replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")
    )


def schedule_to_ics(plan: dict, schedule: dict | None) -> str:
    """One all-day VEVENT per scheduled study day."""
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//SimuLearn//StudyPlan//EN",
        "CALSCALE:GREGORIAN",
    ]
    for i, day in enumerate((schedule or {}).get("days", [])):
        d = date.fromisoformat(str(day["date"]))
        stamp = d.strftime("%Y%m%d")
        lines += [
            "BEGIN:VEVENT",
            f"UID:sp-{plan.get('id', 'plan')}-{i}@simulearn",
            f"DTSTAMP:{stamp}T000000Z",
            f"DTSTART;VALUE=DATE:{stamp}",
            f"SUMMARY:{escape_ics('Study: ' + plan.get('title', 'plan'))}",
            f"DESCRIPTION:{escape_ics(str(day.get('minutes_planned', 0)) + ' min planned')}",
            "END:VEVENT",
        ]
    lines.append("END:VCALENDAR")
    return "\r\n".join(lines) + "\r\n"


def plan_to_pdf(plan: dict) -> bytes:
    """Minimal branded PDF summary."""
    from io import BytesIO

    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

    buf = BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, title=plan.get("title", "Study Plan"))
    styles = getSampleStyleSheet()
    story = [
        Paragraph(str(plan.get("title", "Study Plan")), styles["Title"]),
        Spacer(1, 12),
    ]
    meta = (
        f"Level: {plan.get('level', '')} · Language: {plan.get('language', '')} · "
        f"Daily: {plan.get('daily_minutes', 0)} min · Progress: "
        f"{(plan.get('progress') or {}).get('percent', 0)}%"
    )
    story.append(Paragraph(meta, styles["Normal"]))
    story.append(Spacer(1, 12))
    for topic in plan.get("topics", []):
        story.append(
            Paragraph(
                f"<b>{topic.get('title', '')}</b> — {topic.get('est_minutes', 0)} min "
                f"({topic.get('difficulty', '')})",
                styles["Heading3"],
            )
        )
        story.append(Paragraph(topic.get("summary", ""), styles["Normal"]))
        for task in topic.get("tasks", []):
            mark = "☑" if task.get("status") == "done" else "☐"
            story.append(
                Paragraph(
                    f"{mark} {task.get('title', '')} ({task.get('est_minutes', 0)} min)",
                    styles["Normal"],
                )
            )
        story.append(Spacer(1, 8))
    doc.build(story)
    return buf.getvalue()
