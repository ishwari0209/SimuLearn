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

# Magic-byte signatures checked before trusting the file extension.
# DOCX and PPTX are both ZIP containers (OPC packages).
_ZIP_SIGS = (b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")
_MAGIC = {
    ".pdf": (b"%PDF",),
    ".docx": _ZIP_SIGS,
    ".pptx": _ZIP_SIGS,
}


def verify_magic(ext: str, head: bytes) -> bool:
    """Return True when the leading bytes match the expected container."""
    sigs = _MAGIC.get(ext.lower())
    if sigs is None:
        return False
    return any(head.startswith(sig) for sig in sigs)


def extract_text(filename: str, data: bytes) -> ExtractionResult:
    ext = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if not verify_magic(ext, data[:8]):
        raise ValueError(f"File content does not match extension '{ext or filename}'")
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
