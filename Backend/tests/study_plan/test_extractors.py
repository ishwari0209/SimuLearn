import pytest

from app.study_plan.extractors.base import ExtractionResult, extract_text


def test_extract_rejects_unsupported(tmp_path=None):
    with pytest.raises(ValueError):
        extract_text("notes.txt", b"hello")


def test_extract_pdf_text(tmp_path=None):
    fitz = pytest.importorskip("fitz")
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), "Hello SimuLearn PDF")
    data = doc.tobytes()
    result = extract_text("sample.pdf", data)
    assert isinstance(result, ExtractionResult)
    assert "Hello SimuLearn" in result.text
    assert result.page_count == 1


def test_extract_docx_text():
    docx = pytest.importorskip("docx")
    document = docx.Document()
    document.add_paragraph("First paragraph about photosynthesis")
    import io

    buf = io.BytesIO()
    document.save(buf)
    result = extract_text("notes.docx", buf.getvalue())
    assert "photosynthesis" in result.text


def test_extract_pptx_text():
    pytest.importorskip("pptx")
    from pptx import Presentation

    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[1])
    slide.shapes.title.text = "Slide One Title"
    import io

    buf = io.BytesIO()
    prs.save(buf)
    result = extract_text("deck.pptx", buf.getvalue())
    assert "Slide One Title" in result.text
    assert result.page_count >= 1
