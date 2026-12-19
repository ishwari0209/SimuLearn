"""PDF text extraction via PyMuPDF with pure-Python pypdf fallback."""

from __future__ import annotations

import io

from app.study_plan.extractors.base import MAX_TEXT_CHARS, ExtractionResult


def extract_pdf(data: bytes) -> ExtractionResult:
    try:
        import fitz  # pymupdf

        doc = fitz.open(stream=io.BytesIO(data), filetype="pdf")
        pages: list[str] = [page.get_text("text") or "" for page in doc]
        extractor_name = "pymupdf"
    except Exception:
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(data))
        pages = [(page.extract_text() or "") for page in reader.pages]
        extractor_name = "pypdf"

    text = "\n\n".join(p for p in pages if p.strip())[:MAX_TEXT_CHARS]
    return ExtractionResult(text=text, pages=pages, page_count=len(pages), extractor=extractor_name)
