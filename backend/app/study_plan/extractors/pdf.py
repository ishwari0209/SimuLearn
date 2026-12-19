"""PDF text extraction via PyMuPDF.

TODO(study-plan): if a page yields no text it is likely scanned — phase 2
will route those pages through Tesseract OCR.
"""

from __future__ import annotations

import io

from app.study_plan.extractors.base import MAX_TEXT_CHARS, ExtractionResult


def extract_pdf(data: bytes) -> ExtractionResult:
    import fitz  # pymupdf

    doc = fitz.open(stream=io.BytesIO(data), filetype="pdf")
    pages: list[str] = []
    for page in doc:
        pages.append(page.get_text("text") or "")
    text = "\n\n".join(p for p in pages if p.strip())[:MAX_TEXT_CHARS]
    return ExtractionResult(text=text, pages=pages, page_count=len(pages), extractor="pymupdf")
