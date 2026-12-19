"""Document text extraction.

TODO(study-plan): scanned-PDF OCR (Tesseract) is phase 2 — implement
`extract_scanned_pdf` and register it in `extract_pdf` when needed.
"""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class ExtractionResult:
    text: str
    pages: list[str] = field(default_factory=list)  # per-page text
    page_count: int = 0
    extractor: str = ""


SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".pptx"}

MAX_TEXT_CHARS = 400_000  # guard against huge extractions


def extract_text(filename: str, data: bytes) -> ExtractionResult:
    ext = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext == ".pdf":
        from app.study_plan.extractors import pdf as pdf_extractor

        return pdf_extractor.extract_pdf(data)
    if ext == ".docx":
        from app.study_plan.extractors import docx as docx_extractor

        return docx_extractor.extract_docx(data)
    if ext == ".pptx":
        from app.study_plan.extractors import pptx as pptx_extractor

        return pptx_extractor.extract_pptx(data)
    raise ValueError(f"Unsupported file type: {ext or filename}")
