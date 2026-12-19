"""PPTX text extraction via python-pptx (slide = page)."""

from __future__ import annotations

import io

from app.study_plan.extractors.base import MAX_TEXT_CHARS, ExtractionResult


def extract_pptx(data: bytes) -> ExtractionResult:
    from pptx import Presentation

    prs = Presentation(io.BytesIO(data))
    pages: list[str] = []
    for slide in prs.slides:
        texts = []
        for shape in slide.shapes:
            if shape.has_text_frame:
                texts.append(shape.text_frame.text)
            if getattr(shape, "has_table", False):
                for row in shape.table.rows:
                    cells = [c.text.strip() for c in row.cells if c.text.strip()]
                    if cells:
                        texts.append(" | ".join(cells))
        pages.append("\n".join(t for t in texts if t.strip()))
    text = "\n\n".join(p for p in pages if p.strip())[:MAX_TEXT_CHARS]
    return ExtractionResult(text=text, pages=pages, page_count=len(pages), extractor="python-pptx")
