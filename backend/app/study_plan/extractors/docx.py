"""DOCX text extraction via python-docx."""

from __future__ import annotations

import io

from app.study_plan.extractors.base import MAX_TEXT_CHARS, ExtractionResult


def extract_docx(data: bytes) -> ExtractionResult:
    import docx

    document = docx.Document(io.BytesIO(data))
    paragraphs = [p.text for p in document.paragraphs if p.text.strip()]
    # include tables as simple row text
    for table in document.tables:
        for row in table.rows:
            cells = [c.text.strip() for c in row.cells if c.text.strip()]
            if cells:
                paragraphs.append(" | ".join(cells))
    text = "\n".join(paragraphs)[:MAX_TEXT_CHARS]
    pages = [text[i : i + 4000] for i in range(0, len(text), 4000)] or [""]
    return ExtractionResult(text=text, pages=pages, page_count=len(pages), extractor="python-docx")
